package com.promoscanner.controller;

import com.promoscanner.service.EanMappingService;
import com.promoscanner.service.MinioStorageService;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.io.ByteArrayOutputStream;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class BackofficeEansAndManualControllerTest {

    private Authentication auth(String role) {
        return authUser("admin", role);
    }

    private Authentication authUser(String username, String role) {
        return new UsernamePasswordAuthenticationToken(username, null, List.of(new SimpleGrantedAuthority(role)));
    }

    @Test
    void criarEanDetectsConflictWhenEanBelongsToDifferentArticle() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForList(contains("FROM artigos_ean WHERE ean = ?"), eq(String.class), any(Object[].class)))
                .thenReturn(List.of("999888"));

        var ctrl = new BackofficeEansController(jdbc);
        ResponseEntity<?> resp = ctrl.criar(Map.of(
                "codigoArtigo", "111222",
                "ean", "5601312994701",
                "insignia", "Continente Madeira"
        ), auth("ROLE_OPERATOR"));

        assertEquals(HttpStatus.CONFLICT, resp.getStatusCode());
    }

    @Test
    @SuppressWarnings("unchecked")
    void criarEanPropagatesMainlandContinenteWithoutTouchingContinenteMadeira() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        EanMappingService eanSvc = mock(EanMappingService.class);
        when(jdbc.queryForList(contains("FROM artigos_ean WHERE ean = ?"), eq(String.class), any(Object[].class)))
                .thenReturn(List.of());
        when(jdbc.queryForList(contains("SELECT id FROM artigos_ean"), eq(Long.class), any(), any(), any()))
                .thenReturn(List.of());
        when(jdbc.queryForObject(contains("INSERT INTO artigos_ean"), eq(Long.class), any(), any(), any()))
                .thenReturn(101L, 102L, 103L);

        var ctrl = new BackofficeEansController(jdbc, mock(MinioStorageService.class), eanSvc);
        ResponseEntity<?> resp = ctrl.criar(Map.of(
                "codigoArtigo", "705591",
                "ean", "5601312307624",
                "insignia", "Continente",
                "propagarContinente", true
        ), auth("ROLE_ADMIN"));

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        Map<String, Object> body = (Map<String, Object>) resp.getBody();
        assertEquals(2, body.get("propagados"));
        verify(jdbc, never()).queryForObject(contains("INSERT INTO artigos_ean"), eq(Long.class),
                eq("705591"), eq("5601312307624"), eq("Continente Madeira"));
        verify(eanSvc, times(1)).reloadCache();
    }

    @Test
    @SuppressWarnings("unchecked")
    void criarEanForContinenteMadeiraNeverPropagatesToMainland() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForList(contains("FROM artigos_ean WHERE ean = ?"), eq(String.class), any(Object[].class)))
                .thenReturn(List.of());
        when(jdbc.queryForList(contains("SELECT id FROM artigos_ean"), eq(Long.class), any(), any(), any()))
                .thenReturn(List.of());
        when(jdbc.queryForObject(contains("INSERT INTO artigos_ean"), eq(Long.class), any(), any(), any()))
                .thenReturn(205L);

        var ctrl = new BackofficeEansController(jdbc);
        ResponseEntity<?> resp = ctrl.criar(Map.of(
                "codigoArtigo", "857269",
                "ean", "5601312994701",
                "insignia", "Continente Madeira",
                "propagarContinente", true
        ), auth("ROLE_OPERATOR"));

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        Map<String, Object> body = (Map<String, Object>) resp.getBody();
        assertEquals(0, body.get("propagados"));
        assertEquals("Continente Madeira", body.get("insignia"));
    }

    @Test
    void recolhaManualToggleUpdatesMadeiraIndependentlyAndValidatesColumn() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.update(contains("SET cnt_madeira = ?"), eq(true), eq("admin"), eq(12L))).thenReturn(1);

        var ctrl = new BackofficeRecolhaManualController(jdbc);
        ResponseEntity<?> ok = ctrl.toggleInsignia(12L, Map.of("campo", "cntMadeira", "valor", true), auth("ROLE_OPERATOR"));
        assertEquals(HttpStatus.OK, ok.getStatusCode());

        ResponseEntity<?> bad = ctrl.toggleInsignia(12L, Map.of("campo", "drop_table", "valor", true), auth("ROLE_OPERATOR"));
        assertEquals(HttpStatus.BAD_REQUEST, bad.getStatusCode());
    }

    @Test
    void recolhaManualImportsWorkbookWithSeparateCntAndCntMadeiraColumns() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        byte[] xlsx;
        try (Workbook wb = new XSSFWorkbook(); ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            Sheet s = wb.createSheet("Recolha Manual");
            Row h = s.createRow(0);
            String[] cols = {"Codigo do  Artigo", "Descricao Artigo", "MERC", "CNT", "LIDL", "ALDI", "AUCHAN", "ITM", "CNT MADEIRA"};
            for (int i = 0; i < cols.length; i++) h.createCell(i).setCellValue(cols[i]);
            Row r1 = s.createRow(1);
            r1.createCell(0).setCellValue("803996");
            r1.createCell(1).setCellValue("QUEIJO AMANTEIGADO");
            r1.createCell(2).setCellValue("X");
            r1.createCell(3).setCellValue("X");
            r1.createCell(8).setCellValue("");
            wb.write(baos);
            xlsx = baos.toByteArray();
        }

        var ctrl = new BackofficeRecolhaManualController(jdbc);
        int[] stats = ctrl.importWorkbookBytes(xlsx, "tester", false);
        assertEquals(1, stats[0]);
        assertEquals(1, stats[1]);
        verify(jdbc).update(contains("INSERT INTO recolha_manual"),
                eq("803996"), eq("QUEIJO AMANTEIGADO"),
                eq(true), eq(false), eq(true), eq(false), eq(false), eq(false), eq(false), eq("tester"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void publicacaoSemanaRestrictsExecutarToAdminAndIsolatesMadeiraManualInjection() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        EanMappingService eanSvc = mock(EanMappingService.class);

        var ctrl = new BackofficePublicacaoSemanaController(jdbc, eanSvc);

        // Operator cannot execute publication (403)
        ResponseEntity<?> forbiddenResp = ctrl.executarPublicacaoDev(
                Map.of("semanaBase", "202652", "semanaDestino", "202701"),
                auth("ROLE_OPERATOR"));
        assertEquals(HttpStatus.FORBIDDEN, forbiddenResp.getStatusCode());

        // Admin executes publication in DEV
        when(jdbc.queryForObject(contains("SELECT COUNT(*) FROM cabaz_semanal WHERE semana = ?"), eq(Long.class), eq("202701")))
                .thenReturn(2021L);
        when(jdbc.queryForObject(contains("SELECT COUNT(*) FROM artigos_concorrencia"), eq(Long.class)))
                .thenReturn(6300L);
        when(jdbc.queryForObject(contains("SELECT COUNT(*) FROM artigos_ean"), eq(Long.class)))
                .thenReturn(15387L);
        when(jdbc.queryForList(contains("FROM mapeamentos_manuais"))).thenReturn(List.of());
        when(jdbc.queryForList(contains("FROM recolha_manual rm"), eq("202701"))).thenReturn(List.of(
                Map.of(
                        "codigo_artigo", "803996",
                        "descricao", "QUEIJO AMANTEIGADO",
                        "cnt", false,
                        "cnt_madeira", true,
                        "mercadona", false,
                        "lidl", false,
                        "aldi", false,
                        "auchan", false,
                        "intermarche", false
                )
        ));
        when(jdbc.update(contains("INSERT INTO artigos_concorrencia (insignia, codigo_artigo, descricao_artigo_concorrente)"),
                eq("Continente Madeira"), eq("803996"), eq("QUEIJO AMANTEIGADO"))).thenReturn(1);
        when(jdbc.queryForObject(contains("INSERT INTO app_rollout_audit"), eq(Long.class), any(Object[].class)))
                .thenReturn(77L);

        ResponseEntity<?> okResp = ctrl.executarPublicacaoDev(
                Map.of("semanaBase", "202652", "semanaDestino", "202701"),
                auth("ROLE_ADMIN"));
        assertEquals(HttpStatus.OK, okResp.getStatusCode());
        Map<String, Object> body = (Map<String, Object>) okResp.getBody();
        assertEquals("published_dev", body.get("status"));
        assertEquals(1, body.get("manuaisInjetados"));
        verify(jdbc, never()).update(
                contains("INSERT INTO artigos_concorrencia (insignia, codigo_artigo, descricao_artigo_concorrente)"),
                eq("Continente"), eq("803996"), any());
        verify(eanSvc, times(1)).reloadCache();
    }

    @Test
    void rollbackPublicacaoDevRestoresBackupTablesWithValidSqlSpacing() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        EanMappingService eanSvc = mock(EanMappingService.class);
        String tag = "202701_20261222130000";
        when(jdbc.queryForList(contains("FROM app_rollout_audit WHERE id = ?"), eq(9L)))
                .thenReturn(List.of(Map.of(
                        "id", 9L,
                        "semana_destino", "202701",
                        "backup_tag", tag,
                        "estado", "PUBLICADO"
                )));
        when(jdbc.queryForList(contains("to_regclass"), eq(String.class), any()))
                .thenReturn(List.of("public.tbl"));

        var ctrl = new BackofficePublicacaoSemanaController(jdbc, eanSvc);
        ResponseEntity<?> resp = ctrl.rollbackPublicacaoDev(9L, auth("ROLE_ADMIN"));
        assertEquals(HttpStatus.OK, resp.getStatusCode());
        verify(jdbc).execute(contains("FROM cabaz_semanal_bkp_" + tag + " ON CONFLICT"));
        verify(jdbc).execute(contains("FROM artigos_concorrencia_bkp_" + tag + " ON CONFLICT"));
        verify(jdbc).execute(contains("FROM artigos_ean_bkp_" + tag + " ON CONFLICT"));
        verify(eanSvc, times(1)).reloadCache();
    }

    @Test
    void clonarAndPublicarOnlyAllowDevAdminAndAndreAccounts() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        EanMappingService eanSvc = mock(EanMappingService.class);
        var ctrl = new BackofficePublicacaoSemanaController(jdbc, eanSvc);

        // Contas cliente / outras (mesmo com ROLE_ADMIN ou ROLE_OPERATOR) recebem 403 Forbidden
        assertEquals(HttpStatus.FORBIDDEN,
                ctrl.clonarCabaz(Map.of("semanaOrigem", "202652", "semanaDestino", "202701"),
                        authUser("florbela.monteiro.baptista", "ROLE_ADMIN")).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN,
                ctrl.preview("202652", "202701",
                        authUser("cliente", "ROLE_OPERATOR")).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN,
                ctrl.executarPublicacaoDev(Map.of("semanaBase", "202652", "semanaDestino", "202701"),
                        authUser("rosa.mendes", "ROLE_ADMIN")).getStatusCode());

        // dev, admin e andre.fernandes têm acesso autorizado
        assertTrue(BackofficePublicacaoSemanaController.isRolloutAuthorizedUser(authUser("dev", "ROLE_ADMIN")));
        assertTrue(BackofficePublicacaoSemanaController.isRolloutAuthorizedUser(authUser("admin", "ROLE_ADMIN")));
        assertTrue(BackofficePublicacaoSemanaController.isRolloutAuthorizedUser(authUser("andre.fernandes", "ROLE_ADMIN")));
        assertTrue(BackofficePublicacaoSemanaController.isRolloutAuthorizedUser(authUser("andre", "ROLE_ADMIN")));
        assertFalse(BackofficePublicacaoSemanaController.isRolloutAuthorizedUser(authUser("joao.antunes", "ROLE_ADMIN")));
    }
}
