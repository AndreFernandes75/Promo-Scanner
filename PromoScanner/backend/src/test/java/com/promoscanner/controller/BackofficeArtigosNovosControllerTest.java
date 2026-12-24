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

class BackofficeArtigosNovosControllerTest {

    private Authentication auth(String role) {
        return new UsernamePasswordAuthenticationToken("cliente", null, List.of(new SimpleGrantedAuthority(role)));
    }

    @Test
    void computesNextWeekIncludingYearRollover() {
        assertEquals("202651", BackofficeArtigosNovosController.computeProximaSemana("202650"));
        assertEquals("202701", BackofficeArtigosNovosController.computeProximaSemana("202652"));
    }

    @Test
    void aprovarRejectsViewerRole() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        var ctrl = new BackofficeArtigosNovosController(jdbc);
        ResponseEntity<?> resp = ctrl.aprovar(Map.of("ids", List.of(1L)), auth("ROLE_VIEWER"));
        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode());
    }

    @Test
    void aprovarValidatesAndInsertsIntoNextWeekCabaz() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForList(contains("MAX(semana)"), eq(String.class))).thenReturn(List.of("202650"));
        when(jdbc.queryForList(contains("FROM artigos_criados_app"), eq(10L))).thenReturn(List.of(
                Map.of(
                        "id", 10L,
                        "codigo_artigo", "999001",
                        "descricao_artigo", "ARTIGO NOVO TESTE",
                        "umv", "UN",
                        "tipo_marca", "FORNECEDOR",
                        "ean", "5601234567890"
                )
        ));
        when(jdbc.update(contains("UPDATE artigos_criados_app"), eq("999001"), eq(10L))).thenReturn(1);
        when(jdbc.update(contains("INSERT INTO cabaz_semanal"), any(Object[].class))).thenReturn(1);

        var ctrl = new BackofficeArtigosNovosController(jdbc);
        ResponseEntity<?> resp = ctrl.aprovar(Map.of("ids", List.of(10)), auth("ROLE_ADMIN"));

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        @SuppressWarnings("unchecked")
        Map<String, Object> body = (Map<String, Object>) resp.getBody();
        assertEquals("202651", body.get("semanaDestino"));
        assertEquals(1, body.get("aprovados"));
        assertEquals(1, body.get("adicionadosCabaz"));
    }

    private JdbcTemplate jdbcMapeamento(boolean validado) {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForList(contains("MAX(semana)"), eq(String.class))).thenReturn(List.of("202651"));
        Map<String, Object> art = new java.util.HashMap<>();
        art.put("id", 7L);
        art.put("ean", "4056489000001");
        art.put("descricao_artigo", "LEITE MEIO GORDO MARCA X");
        art.put("insignia", "Lidl");
        art.put("umv", "UN");
        art.put("validado", validado);
        when(jdbc.queryForList(contains("FROM artigos_criados_app WHERE id"), eq(7L))).thenReturn(List.of(art));
        return jdbc;
    }

    @Test
    void canMapAllowsAllPortalRolesOnly() {
        assertTrue(BackofficeArtigosNovosController.canMap(auth("ROLE_VIEWER")));
        assertTrue(BackofficeArtigosNovosController.canMap(auth("operator")));
        assertTrue(BackofficeArtigosNovosController.canMap(auth("ROLE_ADMIN")));
        assertFalse(BackofficeArtigosNovosController.canMap(auth("ROLE_SHOPPER")));
        assertFalse(BackofficeArtigosNovosController.canMap(null));
    }

    @Test
    void mapearExigeConfirmacao() {
        var ctrl = new BackofficeArtigosNovosController(jdbcMapeamento(false));
        ResponseEntity<?> resp = ctrl.mapear(7L, Map.of("codigoArtigo", "893466"), auth("ROLE_VIEWER"));
        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
    }

    @Test
    void mapearRejeitaArtigoForaDoCabazAtual() {
        JdbcTemplate jdbc = jdbcMapeamento(false);
        when(jdbc.queryForList(contains("FROM cabaz_semanal WHERE semana"), eq(String.class), eq("202651"), eq("111")))
                .thenReturn(List.of());
        var ctrl = new BackofficeArtigosNovosController(jdbc);
        ResponseEntity<?> resp = ctrl.mapear(7L, Map.of("codigoArtigo", "111", "confirmacao", true), auth("ROLE_VIEWER"));
        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
        verify(jdbc, never()).update(contains("INSERT INTO mapeamentos_manuais"), any(Object[].class));
    }

    @Test
    void mapearRejeitaArtigoJaAprovado() {
        var ctrl = new BackofficeArtigosNovosController(jdbcMapeamento(true));
        ResponseEntity<?> resp = ctrl.mapear(7L, Map.of("codigoArtigo", "893466", "confirmacao", true), auth("ROLE_ADMIN"));
        assertEquals(HttpStatus.CONFLICT, resp.getStatusCode());
    }

    @Test
    void mapearRejeitaEanJaRelacionadoComOutroArtigo() {
        JdbcTemplate jdbc = jdbcMapeamento(false);
        when(jdbc.queryForList(contains("FROM cabaz_semanal WHERE semana"), eq(String.class), eq("202651"), eq("893466")))
                .thenReturn(List.of("LEITE MG PD"));
        when(jdbc.queryForList(contains("FROM artigos_ean"), eq(String.class), eq("4056489000001"), eq("Lidl"), eq("893466")))
                .thenReturn(List.of("555555"));
        var ctrl = new BackofficeArtigosNovosController(jdbc);
        ResponseEntity<?> resp = ctrl.mapear(7L, Map.of("codigoArtigo", "893466", "confirmacao", true), auth("ROLE_ADMIN"));
        assertEquals(HttpStatus.CONFLICT, resp.getStatusCode());
    }

    @Test
    void mapearGravaMapeamentoPendenteParaSemanaSeguinteSemTocarNaSemanaAtual() {
        JdbcTemplate jdbc = jdbcMapeamento(false);
        when(jdbc.queryForList(contains("FROM cabaz_semanal WHERE semana"), eq(String.class), eq("202651"), eq("893466")))
                .thenReturn(List.of("LEITE MG PD"));
        var ctrl = new BackofficeArtigosNovosController(jdbc);
        ResponseEntity<?> resp = ctrl.mapear(7L, Map.of("codigoArtigo", "893466", "confirmacao", true), auth("ROLE_VIEWER"));

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        @SuppressWarnings("unchecked")
        Map<String, Object> body = (Map<String, Object>) resp.getBody();
        assertEquals("202652", body.get("semanaDestino"));
        assertEquals("893466", body.get("codigoArtigo"));
        verify(jdbc).update(contains("INSERT INTO mapeamentos_manuais"), any(Object[].class));
        verify(jdbc).update(contains("UPDATE artigos_criados_app"), eq("893466"), eq(7L));
        verify(jdbc, never()).update(contains("INSERT INTO artigos_ean"), any(Object[].class));
        verify(jdbc, never()).update(contains("INSERT INTO artigos_concorrencia"), any(Object[].class));
        verify(jdbc, never()).update(contains("INSERT INTO cabaz_semanal"), any(Object[].class));
    }
}
