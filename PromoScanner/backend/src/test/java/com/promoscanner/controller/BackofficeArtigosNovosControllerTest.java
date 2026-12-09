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
}
