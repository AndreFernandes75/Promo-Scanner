package com.promoscanner.controller;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class BackofficeTabelasControllerTest {

    private Authentication adminAuth() {
        return new UsernamePasswordAuthenticationToken(
                "admin", null, List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));
    }

    @Test
    void listCabazReturnsPurePingoDoceArticlesWithoutCompetitorAggregation() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForList(contains("FROM cabaz_semanal cs"), eq("202651"))).thenReturn(List.of(
                Map.of(
                        "id", 1L,
                        "semana", "202651",
                        "codigoArtigo", "906315",
                        "descricaoArtigo", "FEIJAO ENCARNADO PD 500G"
                )
        ));

        var ctrl = new BackofficeTabelasController(jdbc);
        List<Map<String, Object>> rows = ctrl.listCabaz("202651");
        assertEquals(1, rows.size());
        assertEquals("FEIJAO ENCARNADO PD 500G", rows.get(0).get("descricaoArtigo"));
        assertFalse(rows.get(0).containsKey("descricaoArtigoConcorrente"));
        verify(jdbc, never()).queryForList(contains("ac_agg"), any(Object[].class));
    }

    @Test
    void listRecolhasSelectsBothPdAndCompetitorDescriptionsGuardingArticleCodeMatch() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForList(
                argThat(sql -> sql != null
                        && sql.contains("descricaoArtigoConcorrente")
                        && sql.contains("TRIM(COALESCE(cs.codigo_artigo, '')) = TRIM(COALESCE(r.codigo_artigo, ''))")
                        && sql.contains("cs_sem")),
                any(Object[].class))).thenReturn(List.of(
                Map.of(
                        "id", 81758L,
                        "codigoArtigo", "852769",
                        "descricaoArtigo", "BOLACHA COOKIES&CREAM PINGO DOCE 5X44G",
                        "descricaoArtigoConcorrente", "BOL SANDWICH RECH CREME AUCHAN 5X44G"
                )
        ));

        var ctrl = new BackofficeTabelasController(jdbc);
        List<Map<String, Object>> rows = ctrl.listRecolhas("202652", null, null);
        assertEquals(1, rows.size());
        assertEquals("BOLACHA COOKIES&CREAM PINGO DOCE 5X44G", rows.get(0).get("descricaoArtigo"));
        assertEquals("BOL SANDWICH RECH CREME AUCHAN 5X44G", rows.get(0).get("descricaoArtigoConcorrente"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void updateConcorrenciaAttachesPdDescriptionFromCabazSemanal() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForList(contains("FROM cabaz_semanal"), eq("906315"))).thenReturn(List.of(
                Map.of(
                        "descricaoArtigo", "FEIJAO ENCARNADO PD 500G",
                        "quantidadeLiquidaPd", "0.5",
                        "umvPd", "KG"
                )
        ));

        var ctrl = new BackofficeTabelasController(jdbc);
        ResponseEntity<?> resp = ctrl.updateConcorrencia(201L, Map.of(
                "insignia", "Continente",
                "codigoArtigo", "906315",
                "descricaoArtigoConcorrente", "FEIJAO ENCARNADO CNT 1KG",
                "quantidadeLiquida", "1",
                "quantidadeLiquidaPd", "0.5",
                "fatorConversao", 0.5,
                "pesoVariavelPermitido", false
        ), adminAuth());

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        Map<String, Object> body = (Map<String, Object>) resp.getBody();
        assertEquals("FEIJAO ENCARNADO PD 500G", body.get("descricaoArtigo"));
        assertEquals("KG", body.get("umvPd"));
    }

    @Test
    void listConcorrenciaSupportsLargeDatasetAbove7000Rows() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForList(argThat(sql -> sql != null && sql.contains("LIMIT 25000")))).thenReturn(List.of(
                Map.of("id", 1L, "codigoArtigo", "852769", "insignia", "Auchan")
        ));

        var ctrl = new BackofficeTabelasController(jdbc);
        List<Map<String, Object>> rows = ctrl.listConcorrencia(null);
        assertEquals(1, rows.size());
        verify(jdbc).queryForList(argThat(sql -> sql != null && sql.contains("LIMIT 25000")));
    }

    @Test
    @SuppressWarnings("unchecked")
    void createRecolhaInsertsNewRecordAndEnrichesDescriptions() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForList(contains("FROM users WHERE"), eq(Long.class), eq("claudia"))).thenReturn(List.of(10L));
        when(jdbc.queryForList(contains("FROM lojas_insignias"), eq(Long.class), eq("Auchan"), eq("Alverca"))).thenReturn(List.of(5L));
        when(jdbc.queryForList(contains("SELECT id FROM cabaz_semanal"), eq(Long.class), eq("202652"), eq("852769"))).thenReturn(List.of(999L));
        when(jdbc.queryForList(contains("SELECT id FROM cabaz_recolha"), eq(Long.class), eq(10L), eq(5L), eq("202652"), eq("852769"), eq(999L))).thenReturn(List.of());
        when(jdbc.queryForObject(contains("INSERT INTO cabaz_recolha"), eq(Long.class), any(Object[].class))).thenReturn(90001L);
        when(jdbc.queryForList(contains("COALESCE(descricao_artigo, '')"), eq("852769"))).thenReturn(List.of(
                Map.of("descricaoArtigo", "BOLACHA COOKIES&CREAM PINGO DOCE 5X44G", "quantidadeLiquidaPd", "0.22", "umvPd", "UN")
        ));
        when(jdbc.queryForList(contains("SELECT descricao_artigo_concorrente"), eq(String.class), eq("852769"), eq("Auchan")))
                .thenReturn(List.of("BOL SANDWICH RECH CREME AUCHAN 5X44G"));

        var ctrl = new BackofficeTabelasController(jdbc);
        ResponseEntity<?> resp = ctrl.createRecolha(Map.of(
                "semana", "202652",
                "username", "claudia",
                "insignia", "Auchan",
                "loja", "Alverca",
                "codigoArtigo", "852769",
                "precoRegular", 1.09,
                "precoConvertido", 1.09
        ), adminAuth());

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        Map<String, Object> body = (Map<String, Object>) resp.getBody();
        assertEquals(90001L, body.get("id"));
        assertEquals("BOLACHA COOKIES&CREAM PINGO DOCE 5X44G", body.get("descricaoArtigo"));
        assertEquals("BOL SANDWICH RECH CREME AUCHAN 5X44G", body.get("descricaoArtigoConcorrente"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void createConcorrenciaSupportsSimultaneousRelationsOrReplacementChoice() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForList(contains("FROM artigos_ean"), eq(String.class), any(), any(), any())).thenReturn(List.of());
        when(jdbc.queryForList(contains("SELECT id FROM artigos_concorrencia"), eq(Long.class), any(), any(), any(), any(), any()))
                .thenReturn(List.of());
        when(jdbc.queryForObject(contains("INSERT INTO artigos_concorrencia"), eq(Long.class), any(Object[].class)))
                .thenReturn(5001L, 5002L);

        var ctrl = new BackofficeTabelasController(jdbc);

        // 1) manterRelacoesAnteriores = true -> NÃO apaga relação existente (ex.: Páturages + PorSi em Intermarché)
        ResponseEntity<?> keepResp = ctrl.createConcorrencia(Map.of(
                "insignia", "Intermarché",
                "codigoArtigo", "1000900",
                "descricaoArtigoConcorrente", "QJ MISTURA CURADO PORSI 190G",
                "ean", "5604260319800",
                "quantidadeLiquida", "190",
                "quantidadeLiquidaPd", "190",
                "fatorConversao", 1.0,
                "manterRelacoesAnteriores", true
        ), adminAuth());
        assertEquals(HttpStatus.OK, keepResp.getStatusCode());
        verify(jdbc, never()).update(contains("DELETE FROM artigos_concorrencia"), any(), any());
        verify(jdbc, times(1)).update(contains("INSERT INTO artigos_ean"), eq("1000900"), eq("5604260319800"), eq("Intermarché"));

        // 2) manterRelacoesAnteriores = false -> apaga relações anteriores desse artigo/insígnia antes de inserir
        ResponseEntity<?> replaceResp = ctrl.createConcorrencia(Map.of(
                "insignia", "Intermarché",
                "codigoArtigo", "1000900",
                "descricaoArtigoConcorrente", "QUEIJO DE MISTURA 190G PÁTURAGES",
                "ean", "5604260343249",
                "fatorConversao", 1.0,
                "manterRelacoesAnteriores", false
        ), adminAuth());
        assertEquals(HttpStatus.OK, replaceResp.getStatusCode());
        verify(jdbc, times(1)).update(contains("DELETE FROM artigos_concorrencia"), eq("Intermarché"), eq("1000900"));
        Map<String, Object> body = (Map<String, Object>) replaceResp.getBody();
        assertEquals(false, body.get("manterRelacoesAnteriores"));
    }
}
