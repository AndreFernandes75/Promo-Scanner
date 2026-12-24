package com.promoscanner.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.promoscanner.dto.DriveEntryDTO;
import com.promoscanner.dto.DriveListResponseDTO;
import com.promoscanner.service.MinioStorageService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class BackofficeCompilacaoControllerTest {

    private Authentication authUser() {
        return new UsernamePasswordAuthenticationToken(
                "operador1", null, List.of(new SimpleGrantedAuthority("ROLE_VIEWER")));
    }

    @Test
    void commercialRoundingHalfUpMatchesExcel() {
        assertEquals(5.93, BackofficeCompilacaoController.roundHalfUp2(5.925), 1e-6);
        assertEquals(2.35, BackofficeCompilacaoController.roundHalfUp2(2.345), 1e-6);
        assertEquals("202650", BackofficeCompilacaoController.previousSemana("202651"));
        assertEquals("202644", BackofficeCompilacaoController.stepBackSemana("202651", 7));
        assertEquals("RELATORIO_semana50_2026_mudança.xlsx",
                BackofficeCompilacaoController.officialRelatorioFilename("202650"));
        assertEquals("Relatorios-Oficiais/historico/RELATORIO_semana50_2026_mudança.xlsx",
                BackofficeCompilacaoController.officialRelatorioObjectKey("202650"));
    }

    @Test
    void matchesClientFilenameByWeekVariants() {
        assertTrue(BackofficeCompilacaoController.matchesSemanaFilename(
                "W50 2026 Dados Shopping_envio_V.xlsx", "202650"));
        assertTrue(BackofficeCompilacaoController.matchesSemanaFilename(
                "202651_recolhas_pd.xlsx", "202651"));
        assertFalse(BackofficeCompilacaoController.matchesSemanaFilename(
                "W50 2026 Dados Shopping_envio_V.xlsx", "202651"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void runAnalysisMapsClientFileDetectsDeviationsOutliersAndRounding() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        MinioStorageService storage = mock(MinioStorageService.class);
        var ctrl = new BackofficeCompilacaoController(jdbc, storage, new ObjectMapper(), "/app/compilar_portal.py");

        // Row 1: Mercadona 976492 with 3 decimals 5.925 -> rounded 5.93, normal price vs W50 5.93
        Map<String, Object> r1 = new HashMap<>();
        r1.put("id", 101L);
        r1.put("semana", "202651");
        r1.put("codigo_artigo", "976492");
        r1.put("descricao_artigo", "DESC CABAZ");
        r1.put("umv", "UN");
        r1.put("tipo_marca", "PROPRIA");
        r1.put("insignia", "Mercadona");
        r1.put("loja", "Ovar");
        r1.put("shopper", "claudia");
        r1.put("preco_regular", 4.74);
        r1.put("preco_convertido", 5.925);

        // Row 2: Large deviation vs previous week (+100%)
        Map<String, Object> r2 = new HashMap<>();
        r2.put("id", 102L);
        r2.put("semana", "202651");
        r2.put("codigo_artigo", "852769");
        r2.put("descricao_artigo", "BOLACHA");
        r2.put("insignia", "Auchan");
        r2.put("loja", "Alverca");
        r2.put("shopper", "claudia");
        r2.put("preco_regular", 2.40);
        r2.put("fator_conversao", 1.0);

        // Row 3: PD Index outlier (PD price 3.00 vs competitor 1.20 -> index 250%)
        Map<String, Object> r3 = new HashMap<>();
        r3.put("id", 103L);
        r3.put("semana", "202651");
        r3.put("codigo_artigo", "250119");
        r3.put("descricao_artigo", "PORCO");
        r3.put("insignia", "Lidl");
        r3.put("loja", "Alverca");
        r3.put("shopper", "rosa");
        r3.put("preco_regular", 1.20);
        r3.put("fator_conversao", 1.0);

        var ref = new BackofficeCompilacaoController.RefCacheEntry(
                "Relatorios-Oficiais/historico/RELATORIO_semana50_2026_mudança.xlsx",
                "sig1",
                Map.of(
                        "976492|MERCADONA|OVAR", new BackofficeCompilacaoController.RefPrice(4.74, 5.93),
                        "852769|AUCHAN|ALVERCA", new BackofficeCompilacaoController.RefPrice(1.20, 1.20)
                ),
                Map.of(),
                System.currentTimeMillis()
        );

        var client = new BackofficeCompilacaoController.ClientCacheEntry(
                "Recolhas Preço Pingo Doce/W51_envio_I.xlsx",
                "sig2",
                Map.of(
                        "976492", Map.of(
                                "diretor", "DIR TESTE",
                                "gestor", "GESTOR TESTE",
                                "umv", "KG",
                                "tipoMarca", "PROPRIA",
                                "cat", "CAT PD",
                                "descArtigo", "DESC OFICIAL PD",
                                "pdPrat", 5.99,
                                "pdPromo", 5.99
                        ),
                        "250119", Map.of(
                                "diretor", "NUNO ANTUNES",
                                "gestor", "ANA BERNARDINO",
                                "umv", "KG",
                                "tipoMarca", "Perecível",
                                "cat", "PORCO FRESCO",
                                "descArtigo", "PORCO BIFANAS/ASSAR",
                                "pdPrat", 3.00,
                                "pdPromo", 3.00
                        ),
                        "761664", Map.of(
                                "diretor", "MARTA MONIZ PEREIRA",
                                "gestor", "JOANA LOPES SANTOS",
                                "umv", "UN",
                                "tipoMarca", "Perecível",
                                "cat", "PADARIA",
                                "descArtigo", "CROISSANT BRIOCHE 85 G *",
                                "pdPrat", 0.01,
                                "pdPromo", 0.01
                        )
                ),
                901,
                System.currentTimeMillis()
        );

        Map<String, Object> out = ctrl.runAnalysisInternal("202651", List.of(r1, r2, r3), ref, client);
        Map<String, Object> resumo = (Map<String, Object>) out.get("resumo");
        assertEquals(3, resumo.get("aprovadas"));
        assertEquals(901, resumo.get("recolhasEquipaExterna"));
        assertEquals(904, resumo.get("totalFinalLista"));
        assertEquals(1, resumo.get("arredondamentosCorrigidos"));
        assertEquals(1, resumo.get("desvios35Pct"));
        assertEquals(1, resumo.get("outliersIndicePd"));
        assertEquals(1, resumo.get("precosPdInvalidos"));

        List<Map<String, Object>> alertas = (List<Map<String, Object>>) out.get("alertas");
        assertTrue(alertas.stream().anyMatch(a ->
                "PRECO_PD_INVALIDO".equals(a.get("tipoErro")) && "761664".equals(a.get("codArtigo"))));

        List<Map<String, Object>> aprovadas = (List<Map<String, Object>>) out.get("_aprovadas");
        assertEquals(5.93, (Double) aprovadas.get(0).get("pvpConv"), 1e-6);
        assertEquals("DIR TESTE", aprovadas.get(0).get("diretor"));
        assertEquals("GESTOR TESTE", aprovadas.get(0).get("gestor"));
        assertEquals("KG", aprovadas.get(0).get("umv"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void listarFicheirosClientePicksNewestMatchingWeekVersion() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        MinioStorageService storage = mock(MinioStorageService.class);
        DriveListResponseDTO list = new DriveListResponseDTO();
        list.setFiles(List.of(
                new DriveEntryDTO("W50 2026 Dados Shopping_envio_II.xlsx",
                        "Recolhas Preço Pingo Doce/W50 2026 Dados Shopping_envio_II.xlsx",
                        "file", 1000L, "2026-12-15T10:00:00Z"),
                new DriveEntryDTO("W50 2026 Dados Shopping_envio_V.xlsx",
                        "Recolhas Preço Pingo Doce/W50 2026 Dados Shopping_envio_V.xlsx",
                        "file", 1200L, "2026-12-15T16:30:00Z")
        ));
        when(storage.listObjects("Recolhas Preço Pingo Doce/")).thenReturn(list);

        var ctrl = new BackofficeCompilacaoController(jdbc, storage, new ObjectMapper(), "/app/compilar_portal.py");
        ResponseEntity<?> resp = ctrl.listarFicheirosCliente("202650", authUser());
        assertEquals(HttpStatus.OK, resp.getStatusCode());
        Map<String, Object> body = (Map<String, Object>) resp.getBody();
        assertEquals("Recolhas Preço Pingo Doce/W50 2026 Dados Shopping_envio_V.xlsx", body.get("recommendedKey"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void runAnalysisVerifiesPesoVariavelUnidadesFatorTabelaAndMultiWeekHistory() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        MinioStorageService storage = mock(MinioStorageService.class);
        var ctrl = new BackofficeCompilacaoController(jdbc, storage, new ObjectMapper(), "/app/compilar_portal.py");

        // 1) Peso Variável ativado pela shopper sem relação na tabela artigos_concorrencia
        Map<String, Object> rPv = new HashMap<>();
        rPv.put("id", 201L);
        rPv.put("semana", "202651");
        rPv.put("codigo_artigo", "664642");
        rPv.put("descricao_artigo", "QUEIJO FATIADO 300G");
        rPv.put("umv", "UN");
        rPv.put("tipo_marca", "Própria");
        rPv.put("insignia", "Auchan");
        rPv.put("loja", "Alverca");
        rPv.put("shopper", "claudia");
        rPv.put("peso_variavel", true);
        rPv.put("conteudo_liquido", "250");
        rPv.put("pack", "UN");
        rPv.put("preco_regular", 5.30);
        rPv.put("preco_convertido", 6.36);

        // 2) Fator aplicado (1.3125 via rácio 0.42/0.32) diverge do fator da tabela artigos_concorrencia (1.1667)
        Map<String, Object> rDiv = new HashMap<>();
        rDiv.put("id", 202L);
        rDiv.put("semana", "202651");
        rDiv.put("codigo_artigo", "468364");
        rDiv.put("descricao_artigo", "RISSÓIS DE CARNE 10UN");
        rDiv.put("umv", "UN");
        rDiv.put("tipo_marca", "PROPRIA");
        rDiv.put("insignia", "Mercadona");
        rDiv.put("loja", "Alverca");
        rDiv.put("shopper", "claudia");
        rDiv.put("peso_variavel", false);
        rDiv.put("peso_variavel_permitido", false);
        rDiv.put("ac_id", 55L);
        rDiv.put("ac_qtd_conc", "0.32");
        rDiv.put("ac_qtd_pd", "0.42");
        rDiv.put("fator_conversao", 1.1667);
        rDiv.put("conteudo_liquido", "0.32");
        rDiv.put("preco_regular", 2.40);
        rDiv.put("preco_convertido", 3.15);

        // 3) Fator de conversão errado auto-corrigido: PVP Prateleira (1.50 €) igual ao histórico (1.50 €), mas fator 2.0 dobrava para 3.00 €
        Map<String, Object> rBadConv = new HashMap<>();
        rBadConv.put("id", 203L);
        rBadConv.put("semana", "202651");
        rBadConv.put("codigo_artigo", "893466");
        rBadConv.put("descricao_artigo", "IOGURTE GREGO");
        rBadConv.put("desc_conc", "IOGURTE GREGO MILBONA 1KG");
        rBadConv.put("umv", "UN");
        rBadConv.put("tipo_marca", "Própria");
        rBadConv.put("insignia", "Lidl");
        rBadConv.put("loja", "Rio de Mouro");
        rBadConv.put("shopper", "rosa");
        rBadConv.put("ac_id", 88L);
        rBadConv.put("ac_qtd_conc", "0.5");
        rBadConv.put("ac_qtd_pd", "1.0");
        rBadConv.put("fator_conversao", 2.0);
        rBadConv.put("preco_regular", 1.50);
        rBadConv.put("preco_convertido", 3.00);

        // 4) Peso Variável sem qualquer referência anterior nem ficheiro PD (refCompPrice == null, pdPrat == null)
        Map<String, Object> rNoRef = new HashMap<>();
        rNoRef.put("id", 204L);
        rNoRef.put("semana", "202651");
        rNoRef.put("codigo_artigo", "999999");
        rNoRef.put("descricao_artigo", "ARTIGO NOVO PV SEM HIST");
        rNoRef.put("umv", "KG");
        rNoRef.put("tipo_marca", "Perecível");
        rNoRef.put("insignia", "Continente Madeira");
        rNoRef.put("loja", "Funchal");
        rNoRef.put("shopper", "madeira");
        rNoRef.put("peso_variavel", true);
        rNoRef.put("conteudo_liquido", "500");
        rNoRef.put("preco_regular", 2.50);
        rNoRef.put("preco_convertido", 5.00);

        // 5) Caso 2 de fator errado: mesmo PVP Prateleira recolhido (1.99 €), histórico validava 3.98 € (fator 2.0), mas tabela tem fator 1.0
        Map<String, Object> rSameShelfWrongFactor = new HashMap<>();
        rSameShelfWrongFactor.put("id", 205L);
        rSameShelfWrongFactor.put("semana", "202651");
        rSameShelfWrongFactor.put("codigo_artigo", "913444");
        rSameShelfWrongFactor.put("descricao_artigo", "BLOCO WC BREF PACK 4");
        rSameShelfWrongFactor.put("desc_conc", "BLOCO WC BREF PACK 2");
        rSameShelfWrongFactor.put("umv", "UN");
        rSameShelfWrongFactor.put("tipo_marca", "Fornecedor");
        rSameShelfWrongFactor.put("insignia", "Lidl");
        rSameShelfWrongFactor.put("loja", "Alverca");
        rSameShelfWrongFactor.put("shopper", "claudia");
        rSameShelfWrongFactor.put("ac_id", 99L);
        rSameShelfWrongFactor.put("fator_conversao", 1.0);
        rSameShelfWrongFactor.put("preco_regular", 1.99);
        rSameShelfWrongFactor.put("preco_convertido", 1.99);

        var ref = new BackofficeCompilacaoController.RefCacheEntry(
                "Relatorios-Oficiais/historico/RELATORIO_semana50_2026_mudança.xlsx",
                "sig-hist",
                Map.of(),
                Map.of(
                        "664642|AUCHAN", new BackofficeCompilacaoController.RefPrice(5.30, 6.36),
                        "468364|MERCADONA", new BackofficeCompilacaoController.RefPrice(2.40, 3.15),
                        "893466|LIDL", new BackofficeCompilacaoController.RefPrice(1.50, 1.50),
                        "913444|LIDL", new BackofficeCompilacaoController.RefPrice(1.99, 3.98)
                ),
                Map.of(
                        "664642|UN|PROPRIA|AUCHAN", List.of(6.30, 6.30, 6.36, 6.36),
                        "468364|UN|PROPRIA|MERCADONA", List.of(2.80, 2.80, 3.15, 3.15),
                        "893466|UN|PROPRIA|LIDL", List.of(1.49, 1.49, 1.51, 1.51),
                        "913444|UN|FORNECEDOR|LIDL", List.of(3.98, 3.98, 3.98, 3.98)
                ),
                Map.of(),
                System.currentTimeMillis()
        );

        assertEquals("CONTINENTE MADEIRA", BackofficeCompilacaoController.canonInsignia("Continente Madeira"));
        assertEquals("CONTINENTE", BackofficeCompilacaoController.canonInsignia("Cnt Bom Dia"));

        Map<String, Object> out = ctrl.runAnalysisInternal(
                "202651", List.of(rPv, rDiv, rBadConv, rNoRef, rSameShelfWrongFactor), ref, null);
        Map<String, Object> resumo = (Map<String, Object>) out.get("resumo");
        assertEquals(2, resumo.get("pesoVariavelShopper"));
        assertEquals(3, resumo.get("revisoesConversaoPv"));
        assertEquals(2, resumo.get("fatoresErradosAutoCorrigidos"));
        assertEquals(0, resumo.get("desvios35Pct"));
        assertEquals(4, resumo.get("comHistoricoMultiSemana"));
        assertEquals(List.of("W44", "W45", "W46", "W47", "W48", "W49", "W50"), out.get("historicoSemanasLabels"));

        List<Map<String, Object>> alertas = (List<Map<String, Object>>) out.get("alertas");
        Map<String, Object> alPv = alertas.stream()
                .filter(a -> "664642".equals(a.get("codArtigo")))
                .findFirst().orElseThrow();
        assertEquals("REVISAO_CONVERSAO_PV", alPv.get("tipoErro"));
        assertEquals(true, alPv.get("pesoVariavel"));
        assertNull(alPv.get("fatorTabela"));
        assertEquals(1.2, (Double) alPv.get("fator"), 1e-4);
        assertEquals("PESO_VARIAVEL", alPv.get("origemConversao"));
        assertTrue(alPv.get("historicoResumo").toString().contains("W50: 6.36€"));

        Map<String, Object> alDiv = alertas.stream()
                .filter(a -> "468364".equals(a.get("codArtigo")))
                .findFirst().orElseThrow();
        assertEquals("REVISAO_CONVERSAO_PV", alDiv.get("tipoErro"));
        assertEquals(1.1667, (Double) alDiv.get("fatorTabela"), 1e-4);
        assertEquals(1.3125, (Double) alDiv.get("fator"), 1e-4);
        assertEquals(1.3125, (Double) alDiv.get("racioUnidadesTabela"), 1e-4);
        assertEquals("RACIO_QTD_APP", alDiv.get("origemConversao"));

        // Verifica que 893466 foi sinalizado como FATOR_CONVERSAO_ERRADO e auto-corrigido para 1.50 € no compilado e na BD
        Map<String, Object> alBadConv = alertas.stream()
                .filter(a -> "893466".equals(a.get("codArtigo")))
                .findFirst().orElseThrow();
        assertEquals("FATOR_CONVERSAO_ERRADO", alBadConv.get("tipoErro"));
        assertEquals(true, alBadConv.get("autoCorrigido"));
        assertEquals(2.0, (Double) alBadConv.get("fatorErrado"), 1e-4);
        assertEquals(3.00, (Double) alBadConv.get("pvpConvertidoOriginal"), 1e-4);
        assertEquals(1.50, (Double) alBadConv.get("pvpConvertido"), 1e-4);
        assertEquals(1.0, (Double) alBadConv.get("fator"), 1e-4);
        assertEquals("IOGURTE GREGO MILBONA 1KG", alBadConv.get("descricaoArtigoConcorrente"));
        assertTrue(alBadConv.get("diagnostico").toString().contains("Fator de conversão errado"));

        // Verifica Caso 2 (913444): auto-corrigido de 1.99 € (fator 1.0) para 3.98 € (fator 2.0)
        Map<String, Object> alSameShelf = alertas.stream()
                .filter(a -> "913444".equals(a.get("codArtigo")))
                .findFirst().orElseThrow();
        assertEquals("FATOR_CONVERSAO_ERRADO", alSameShelf.get("tipoErro"));
        assertEquals(3.98, (Double) alSameShelf.get("pvpConvertido"), 1e-4);
        assertEquals(2.0, (Double) alSameShelf.get("fator"), 1e-4);

        List<Map<String, Object>> aprovadas = (List<Map<String, Object>>) out.get("_aprovadas");
        Map<String, Object> ap893466 = aprovadas.stream()
                .filter(a -> "893466".equals(a.get("codArtigo")))
                .findFirst().orElseThrow();
        assertEquals(1.50, (Double) ap893466.get("pvpConv"), 1e-4);
        assertEquals(1.0, (Double) ap893466.get("fator"), 1e-4);
        assertEquals("AUTO_HIST_CORRIGIDO", ap893466.get("origemConversao"));

        Map<String, Object> ap913444 = aprovadas.stream()
                .filter(a -> "913444".equals(a.get("codArtigo")))
                .findFirst().orElseThrow();
        assertEquals(3.98, (Double) ap913444.get("pvpConv"), 1e-4);

        // Confirma que a BD cabaz_recolha também recebeu o UPDATE automático para ambos os registos
        verify(jdbc, times(2)).update(
                contains("UPDATE cabaz_recolha SET preco_convertido"),
                any(), any(), anyLong());
    }

    @Test
    @SuppressWarnings("unchecked")
    void runAnalysisFlagsArticleMissingFromClientPvpSheet() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        MinioStorageService storage = mock(MinioStorageService.class);
        var ctrl = new BackofficeCompilacaoController(jdbc, storage, new ObjectMapper(), "/app/compilar_portal.py");

        Map<String, Object> rMissing = new HashMap<>();
        rMissing.put("id", 301L);
        rMissing.put("semana", "202651");
        rMissing.put("codigo_artigo", "762934");
        rMissing.put("descricao_artigo", "ARTIGO RETIRADO PELA CLIENTE");
        rMissing.put("umv", "UN");
        rMissing.put("tipo_marca", "Própria");
        rMissing.put("insignia", "Continente");
        rMissing.put("loja", "Ovar");
        rMissing.put("shopper", "florbela");
        rMissing.put("preco_regular", 2.99);
        rMissing.put("preco_convertido", 2.99);

        var client = new BackofficeCompilacaoController.ClientCacheEntry(
                "Recolhas Preço Pingo Doce/W51 2026 Dados Shopping.xlsx",
                "sig-w51",
                Map.of("544184", Map.of("descArtigo", "FRANGO", "pdPrat", 5.99, "pdPromo", 5.99)),
                873,
                System.currentTimeMillis()
        );

        Map<String, Object> out = ctrl.runAnalysisInternal("202651", List.of(rMissing), null, client);
        List<Map<String, Object>> alertas = (List<Map<String, Object>>) out.get("alertas");
        assertEquals(1, alertas.size());
        assertEquals("FORA_FICHEIRO_CLIENTE", alertas.get(0).get("tipoErro"));
        assertEquals("762934", alertas.get(0).get("codArtigo"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void runAnalysisAcceptsRecurringPostPromoPriceMatchingRecent4WeekHistory() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        MinioStorageService storage = mock(MinioStorageService.class);
        var ctrl = new BackofficeCompilacaoController(jdbc, storage, new ObjectMapper(), "/app/compilar_portal.py");

        // Caso real Nuggets Capitão Iglo (837010): W48=5.99, W49=2.99, W50=5.99, W51=2.99 -> W52 recolhido 5.99 €
        Map<String, Object> rNuggets = new HashMap<>();
        rNuggets.put("id", 401L);
        rNuggets.put("semana", "202652");
        rNuggets.put("codigo_artigo", "837010");
        rNuggets.put("descricao_artigo", "NUGGETS DE FRANGO CAPITÃO IGLO");
        rNuggets.put("umv", "UN");
        rNuggets.put("tipo_marca", "FORNECEDOR");
        rNuggets.put("insignia", "Intermarché");
        rNuggets.put("loja", "Alfena");
        rNuggets.put("shopper", "rosa");
        rNuggets.put("preco_regular", 5.99);
        rNuggets.put("preco_convertido", 5.99);

        // Caso real etiqueta trocada Bolachas (852769): W48=1.09, W49=1.09, W51=1.09 -> W52 recolhido 2.39 € (deve continuar CRITICO)
        Map<String, Object> rBolachaErrada = new HashMap<>();
        rBolachaErrada.put("id", 81758L);
        rBolachaErrada.put("semana", "202652");
        rBolachaErrada.put("codigo_artigo", "852769");
        rBolachaErrada.put("descricao_artigo", "BOLACHA COOKIES&CREAM PINGO DOCE 5X44G");
        rBolachaErrada.put("umv", "UN");
        rBolachaErrada.put("tipo_marca", "PROPRIA");
        rBolachaErrada.put("insignia", "Auchan");
        rBolachaErrada.put("loja", "Alverca");
        rBolachaErrada.put("shopper", "claudia");
        rBolachaErrada.put("fator_conversao", 1.0);
        rBolachaErrada.put("preco_regular", 2.39);
        rBolachaErrada.put("preco_convertido", 2.39);

        var ref = new BackofficeCompilacaoController.RefCacheEntry(
                "Relatorios-Oficiais/historico/RELATORIO_semana51_2026_mudança.xlsx",
                "sig-w51",
                Map.of(),
                Map.of(
                        "837010|INTERMARCHE", new BackofficeCompilacaoController.RefPrice(2.99, 2.99),
                        "852769|AUCHAN", new BackofficeCompilacaoController.RefPrice(1.09, 1.09)
                ),
                Map.of(
                        "837010|UN|FORNECEDOR|INTERMARCHE", List.of(5.99, 2.99, 5.99, 2.99),
                        "852769|UN|PROPRIA|AUCHAN", Arrays.asList(1.09, 1.09, null, 1.09)
                ),
                Map.of(),
                System.currentTimeMillis()
        );

        Map<String, Object> out = ctrl.runAnalysisInternal("202652", List.of(rNuggets, rBolachaErrada), ref, null);
        Map<String, Object> resumo = (Map<String, Object>) out.get("resumo");
        assertEquals(2, resumo.get("aprovadas"));
        assertEquals(1, resumo.get("desvios35Pct"));

        List<Map<String, Object>> alertas = (List<Map<String, Object>>) out.get("alertas");
        assertEquals(1, alertas.size());
        assertEquals("852769", alertas.get(0).get("codArtigo"));
        assertEquals("DESVIO_35_PCT", alertas.get(0).get("tipoErro"));
        assertFalse(alertas.stream().anyMatch(a -> "837010".equals(a.get("codArtigo"))));
    }

    @Test
    @SuppressWarnings("unchecked")
    void officialRelatorioHistoryDoesNotResurrectRejectedDbWeekAndValidarPersistsState() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        MinioStorageService storage = mock(MinioStorageService.class);
        var ctrl = new BackofficeCompilacaoController(jdbc, storage, new ObjectMapper(), "/app/compilar_portal.py");

        // Simula DB de histórico com W49=21.20 € rejeitado/excluído do relatório oficial W49
        when(jdbc.queryForList(contains("WITH cs_hist AS"), any(Object[].class))).thenReturn(List.of(
                Map.of(
                        "semana", "202649",
                        "codigo_artigo", "985000",
                        "umv", "R01",
                        "tipo_marca", "PROPRIA",
                        "insignia", "Intermarché",
                        "min_pvp_conv", 21.20,
                        "min_pvp_prat", 2.65
                )
        ));

        // Simula que o alerta #502 foi validado manualmente pelo utilizador
        when(jdbc.queryForList(contains("FROM cabaz_recolha_audit WHERE semana = ?"), eq("202652"))).thenReturn(List.of(
                Map.of(
                        "recolha_id", 502L,
                        "acao", "VALIDAR",
                        "editado_por", "florbela",
                        "editado_em_fmt", "2026-12-23 15:30"
                )
        ));

        Map<String, Object> r985000 = new HashMap<>();
        r985000.put("id", 501L);
        r985000.put("semana", "202652");
        r985000.put("codigo_artigo", "985000");
        r985000.put("descricao_artigo", "IOG LÍQ PINGO DOCE SABOR MORANGO 170G");
        r985000.put("umv", "R01");
        r985000.put("tipo_marca", "PROPRIA");
        r985000.put("insignia", "Intermarché");
        r985000.put("loja", "Alfena");
        r985000.put("shopper", "rosa");
        r985000.put("ac_id", 77L);
        r985000.put("fator_conversao", 8.0);
        r985000.put("preco_regular", 2.65);
        r985000.put("preco_convertido", 21.20);

        Map<String, Object> rDesvioValidado = new HashMap<>();
        rDesvioValidado.put("id", 502L);
        rDesvioValidado.put("semana", "202652");
        rDesvioValidado.put("codigo_artigo", "112233");
        rDesvioValidado.put("descricao_artigo", "ARTIGO COM SUBIDA REAL VALIDADA");
        rDesvioValidado.put("umv", "UN");
        rDesvioValidado.put("tipo_marca", "FORNECEDOR");
        rDesvioValidado.put("insignia", "Auchan");
        rDesvioValidado.put("loja", "Alverca");
        rDesvioValidado.put("shopper", "claudia");
        rDesvioValidado.put("preco_regular", 2.99);
        rDesvioValidado.put("preco_convertido", 2.99);

        var ref = new BackofficeCompilacaoController.RefCacheEntry(
                "Relatorios-Oficiais/historico/RELATORIO_semana51_2026_mudança.xlsx",
                "sig-w51",
                Map.of(),
                Map.of(
                        "985000|INTERMARCHE", new BackofficeCompilacaoController.RefPrice(2.65, 2.82),
                        "112233|AUCHAN", new BackofficeCompilacaoController.RefPrice(1.80, 1.80)
                ),
                Map.of(
                        "985000|R01|PROPRIA|INTERMARCHE", Arrays.asList(null, null, 2.82, 2.82),
                        "112233|UN|FORNECEDOR|AUCHAN", List.of(1.80, 1.80, 1.80, 1.80)
                ),
                Map.of(),
                System.currentTimeMillis()
        );

        Map<String, Object> out = ctrl.runAnalysisInternal("202652", List.of(r985000, rDesvioValidado), ref, null);
        Map<String, Object> resumo = (Map<String, Object>) out.get("resumo");
        assertEquals(0, resumo.get("desvios35Pct"), "Desvio validado deixa de contar como pendente");
        assertEquals(1, resumo.get("validados"));
        assertEquals(1, resumo.get("totalAlertas"));

        List<Map<String, Object>> alertas = (List<Map<String, Object>>) out.get("alertas");
        Map<String, Object> al985 = alertas.stream().filter(a -> "985000".equals(a.get("codArtigo"))).findFirst().orElseThrow();
        List<Double> hist985 = (List<Double>) al985.get("historicoPrecos");
        assertEquals(7, hist985.size());
        assertNull(hist985.get(4), "W49 (índice 4 em W45..W51) não deve ressuscitar 21.20 € da BD quando o RELATORIO oficial existe");
        assertEquals(2.82, hist985.get(5), 1e-4);
        assertEquals(2.82, hist985.get(6), 1e-4);
        assertEquals(false, al985.get("validado"));

        Map<String, Object> al502 = alertas.stream().filter(a -> "112233".equals(a.get("codArtigo"))).findFirst().orElseThrow();
        assertEquals(true, al502.get("validado"));
        assertEquals("florbela", al502.get("validadoPor"));

        // Verifica endpoint validarAlerta
        ResponseEntity<?> valResp = ctrl.validarAlerta(502L, "202652", true, authUser());
        assertEquals(HttpStatus.OK, valResp.getStatusCode());
    }

    @Test
    @SuppressWarnings("unchecked")
    void runAnalysisEvaluatesPromoPriceAnd7WeekParafarmaciaHistory() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        MinioStorageService storage = mock(MinioStorageService.class);
        var ctrl = new BackofficeCompilacaoController(jdbc, storage, new ObjectMapper(), "/app/compilar_portal.py");

        // Caso real 676355 (PARGO MULATO F03, Continente Ovar): Prat=8.99 €, Promo=5.99 €, W48..W50=6.99 €, W51=5.99 €
        Map<String, Object> rPargoPromo = new HashMap<>();
        rPargoPromo.put("id", 80978L);
        rPargoPromo.put("semana", "202652");
        rPargoPromo.put("codigo_artigo", "676355");
        rPargoPromo.put("descricao_artigo", "PARGO MULATO F03");
        rPargoPromo.put("umv", "KG");
        rPargoPromo.put("tipo_marca", "PERECIVEL");
        rPargoPromo.put("insignia", "Continente");
        rPargoPromo.put("loja", "Ovar");
        rPargoPromo.put("shopper", "florbela");
        rPargoPromo.put("preco_regular", 8.99);
        rPargoPromo.put("preco_promocao", 5.99);
        rPargoPromo.put("preco_convertido", 8.99);
        rPargoPromo.put("preco_promo_convertido", 5.99);
        rPargoPromo.put("tem_promocao", true);

        // Caso Parafarmácia (rotação de 6 em 6 semanas: recolhido apenas na W46, índice 1 da janela W45..W51)
        Map<String, Object> rParafarmacia = new HashMap<>();
        rParafarmacia.put("id", 80999L);
        rParafarmacia.put("semana", "202652");
        rParafarmacia.put("codigo_artigo", "774411");
        rParafarmacia.put("descricao_artigo", "CREME HIDRATANTE PARAFARMÁCIA 200ML");
        rParafarmacia.put("umv", "UN");
        rParafarmacia.put("tipo_marca", "FORNECEDOR");
        rParafarmacia.put("insignia", "Continente");
        rParafarmacia.put("loja", "Loures");
        rParafarmacia.put("shopper", "claudia");
        rParafarmacia.put("preco_regular", 12.99);
        rParafarmacia.put("preco_convertido", 12.99);

        var ref = new BackofficeCompilacaoController.RefCacheEntry(
                "Relatorios-Oficiais/historico/RELATORIO_semana51_2026_mudança.xlsx (+6 sem.)",
                "sig-7sem",
                Map.of(
                        "676355|CONTINENTE|OVAR", new BackofficeCompilacaoController.RefPrice(5.99, 5.99),
                        "774411|CONTINENTE|LOURES", new BackofficeCompilacaoController.RefPrice(12.99, 12.99)
                ),
                Map.of(),
                Map.of(
                        "676355|KG|PERECIVEL|CONTINENTE", Arrays.asList(null, null, null, 6.99, 6.99, 6.99, 5.99),
                        "774411|UN|FORNECEDOR|CONTINENTE", Arrays.asList(null, 12.99, null, null, null, null, null)
                ),
                Map.of(),
                System.currentTimeMillis()
        );

        Map<String, Object> out = ctrl.runAnalysisInternal("202652", List.of(rPargoPromo, rParafarmacia), ref, null);
        assertEquals(List.of("W45", "W46", "W47", "W48", "W49", "W50", "W51"), out.get("historicoSemanasLabels"));
        Map<String, Object> resumo = (Map<String, Object>) out.get("resumo");
        assertEquals(0, resumo.get("desvios35Pct"), "PVP Promo 5.99 € igual a W51 5.99 € não deve gerar falso desvio");
        assertEquals(2, resumo.get("comHistoricoMultiSemana"));
    }
}
