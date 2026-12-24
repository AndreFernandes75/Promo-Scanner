package com.promoscanner.controller;

import com.promoscanner.dto.DriveEntryDTO;
import com.promoscanner.dto.DriveListResponseDTO;
import com.promoscanner.service.MinioStorageService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class RelatorioWebConversaoTest {

    private static Map<String, Object> rec(String ins, Double promo, Double convPromo, Double prat, Double conv,
                                           boolean promoConc, String desc) {
        Map<String, Object> l = new HashMap<>();
        l.put("chave", "Perecível893466UN");
        l.put("insignia", ins);
        l.put("pvpPromo", promo);
        l.put("pvpConvPromo", convPromo);
        l.put("pvpPrateleira", prat);
        l.put("pvpConvertido", conv);
        l.put("promoConc", promoConc);
        l.put("promoPd", false);
        l.put("descConcorrente", desc);
        return l;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> run(List<Map<String, Object>> levs) {
        Map<String, Object> a = new HashMap<>();
        a.put("chave", "Perecível893466UN");
        RelatorioWebController.enriquecerComLista(List.of(a), levs);
        return a;
    }

    @SuppressWarnings("unchecked")
    @Test
    void caso893466_minimoNaoConvertidoNaoSinaliza() {
        // Lidl Alverca: 2,39 -> 1,91 (convertido); LIDL Rio de Mouro: 1,51 promo, sem conversão
        Map<String, Object> a = run(List.of(
                rec("LIDL", 2.39, 1.91, 2.39, 1.91, false, "ALHO 500G"),
                rec("LIDL", 1.51, 1.51, 1.91, 1.91, true, "ALHO UN")));
        assertFalse(((Map<String, Boolean>) a.get("convertido")).get("LIDL"));
        assertTrue(((Map<String, Boolean>) a.get("promos")).get("LIDL"));
        assertEquals("ALHO UN", ((Map<String, String>) a.get("descs")).get("LIDL"));
    }

    @SuppressWarnings("unchecked")
    @Test
    void minimoConvertidoSinaliza() {
        Map<String, Object> a = run(List.of(
                rec("LIDL", 2.39, 1.91, 2.39, 1.91, false, null),
                rec("LIDL", 2.10, 2.10, 2.10, 2.10, true, null)));
        assertTrue(((Map<String, Boolean>) a.get("convertido")).get("LIDL"));
        assertFalse(((Map<String, Boolean>) a.get("promos")).get("LIDL"));
    }

    @SuppressWarnings("unchecked")
    @Test
    void empateInformacaoComplementar() {
        Map<String, Object> a = run(List.of(
                rec("MCD", 4.80, 1.92, 4.80, 1.92, false, "ALHO KG"),
                rec("MCD", 1.92, 1.92, 1.92, 1.92, true, "")));
        assertTrue(((Map<String, Boolean>) a.get("convertido")).get("MCD"));
        assertTrue(((Map<String, Boolean>) a.get("promos")).get("MCD"));
        assertEquals("ALHO KG", ((Map<String, String>) a.get("descs")).get("MCD"));
    }

    @SuppressWarnings("unchecked")
    @Test
    void semRecolhasFicaFalso() {
        Map<String, Object> a = run(List.of());
        assertFalse(((Map<String, Boolean>) a.get("convertido")).get("CNT"));
        assertEquals("", ((Map<String, String>) a.get("descs")).get("CNT"));
    }

    @Test
    void resolveEffectiveSemana_corrigeSemanaDesatualizadaNaFolhaPvp() {
        // Caso real W51: célula Semana na folha PVP ficou com '202650' do template anterior,
        // mas o ficheiro publicado é SEMANA_51.xlsx / RELATORIO_semana51_2026_mudança.xlsx
        assertEquals(
                "202651",
                RelatorioWebController.resolveEffectiveSemana(
                        "SEMANA_51.xlsx",
                        "Relatorios-Oficiais/web/SEMANA_51.xlsx",
                        "202650",
                        "202651"
                )
        );
        assertEquals(
                "202651",
                RelatorioWebController.resolveEffectiveSemana(
                        "RELATORIO_semana51_2026_mudança.xlsx",
                        "Relatorios-Oficiais/historico/RELATORIO_semana51_2026_mudança.xlsx",
                        "202650",
                        ""
                )
        );
        // Transição de ano (ex.: SEMANA_01 criada sobre template 202652)
        assertEquals(
                "202701",
                RelatorioWebController.resolveEffectiveSemana(
                        "SEMANA_01.xlsx",
                        "Relatorios-Oficiais/web/SEMANA_01.xlsx",
                        "202652",
                        ""
                )
        );
        // Fallback quando o ficheiro é genérico (ex.: dados.xlsx)
        assertEquals(
                "202650",
                RelatorioWebController.resolveEffectiveSemana(
                        "dados.xlsx",
                        "Relatorios-Oficiais/publicado/dados.xlsx",
                        "202650.0",
                        "202650"
                )
        );
    }

    private static byte[] minimalWorkbookZip(String... sheetNames) throws Exception {
        StringBuilder sb = new StringBuilder();
        sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>")
          .append("<workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheets>");
        int id = 1;
        for (String name : sheetNames) {
            String escaped = name.replace("\"", "&quot;");
            sb.append("<sheet name=\"").append(escaped).append("\" sheetId=\"").append(id++).append("\"/>");
        }
        sb.append("</sheets></workbook>");
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(baos)) {
            zos.putNextEntry(new ZipEntry("xl/workbook.xml"));
            zos.write(sb.toString().getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
        return baos.toByteArray();
    }

    private static DriveEntryDTO mockEntry(String key, String name) {
        DriveEntryDTO e = mock(DriveEntryDTO.class);
        when(e.getKey()).thenReturn(key);
        when(e.getName()).thenReturn(name);
        when(e.getLastModified()).thenReturn("2026-12-21T18:00:00Z");
        return e;
    }

    @Test
    void isClientSsoAuth_distingueTokenSsoDeUtilizadorBackoffice() {
        Authentication sso = new UsernamePasswordAuthenticationToken(
                "cliente_pd", null, List.of(new SimpleGrantedAuthority("ROLE_REPORT_VIEWER")));
        Authentication admin = new UsernamePasswordAuthenticationToken(
                "admin", null, List.of(new SimpleGrantedAuthority("ROLE_ADMIN"), new SimpleGrantedAuthority("ROLE_REPORT_VIEWER")));
        Authentication viewer = new UsernamePasswordAuthenticationToken(
                "operador", null, List.of(new SimpleGrantedAuthority("ROLE_VIEWER")));

        assertTrue(RelatorioWebController.isClientSsoAuth(sso));
        assertFalse(RelatorioWebController.isClientSsoAuth(admin));
        assertFalse(RelatorioWebController.isClientSsoAuth(viewer));
        assertFalse(RelatorioWebController.isClientSsoAuth(null));
    }

    @Test
    @SuppressWarnings("unchecked")
    void publicarBoEPublicarCliente_separamPrefixosEBloqueiamSso() throws Exception {
        MinioStorageService storage = mock(MinioStorageService.class, RETURNS_DEEP_STUBS);
        RelatorioWebController ctrl = new RelatorioWebController(storage, "https://relatorios.levelsourcelda.com");

        Authentication sso = new UsernamePasswordAuthenticationToken(
                "cliente_pd", null, List.of(new SimpleGrantedAuthority("ROLE_REPORT_VIEWER")));
        Authentication admin = new UsernamePasswordAuthenticationToken(
                "admin", null, List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));

        assertEquals(HttpStatus.FORBIDDEN, ctrl.publicarWeb(Map.of("sourceKey", "Relatorios-Oficiais/historico/RELATORIO_semana51_2026_mudança.xlsx"), sso).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN, ctrl.publicarCliente(Map.of("sourceKey", "Relatorios-Oficiais/historico/RELATORIO_semana51_2026_mudança.xlsx"), sso).getStatusCode());

        String srcKey = "Relatorios-Oficiais/historico/RELATORIO_semana51_2026_mudança.xlsx";
        DriveEntryDTO stat = mockEntry(srcKey, "RELATORIO_semana51_2026_mudança.xlsx");
        when(storage.statObjectOrNull(srcKey)).thenReturn(stat);
        byte[] validZip = minimalWorkbookZip("PVP POR ARTIGO PROMO=\"_\"", "LISTA DETALHADA LEVANTAMENTOS");
        when(storage.downloadObject(srcKey).stream())
                .thenAnswer(inv -> new ByteArrayInputStream(validZip));

        ResponseEntity<?> rBo = ctrl.publicarWeb(Map.of("sourceKey", srcKey, "semana", "51"), admin);
        assertEquals(HttpStatus.OK, rBo.getStatusCode());
        Map<String, Object> bodyBo = (Map<String, Object>) rBo.getBody();
        assertEquals("published_bo", bodyBo.get("status"));
        assertEquals("Relatorios-Oficiais/web/SEMANA_51.xlsx", bodyBo.get("webKey"));
        verify(storage).copyObject(srcKey, "Relatorios-Oficiais/web/SEMANA_51.xlsx");
        verify(storage, never()).copyObject(srcKey, "Relatorios-Oficiais/cliente/SEMANA_51.xlsx");

        ResponseEntity<?> rCli = ctrl.publicarCliente(Map.of("sourceKey", srcKey, "semana", "202651"), admin);
        assertEquals(HttpStatus.OK, rCli.getStatusCode());
        Map<String, Object> bodyCli = (Map<String, Object>) rCli.getBody();
        assertEquals("published_cliente", bodyCli.get("status"));
        assertEquals("Relatorios-Oficiais/cliente/SEMANA_51.xlsx", bodyCli.get("clienteKey"));
        assertEquals("https://relatorios.levelsourcelda.com", bodyCli.get("portalBaseUrl"));
        verify(storage).copyObject(srcKey, "Relatorios-Oficiais/cliente/SEMANA_51.xlsx");
    }

    @Test
    @SuppressWarnings("unchecked")
    void getSemanasEGetDados_isolamPortalClienteEIgnoramArtefactos3Abas() throws Exception {
        MinioStorageService storage = mock(MinioStorageService.class);
        RelatorioWebController ctrl = new RelatorioWebController(storage, "https://relatorios.levelsourcelda.com");

        List<DriveEntryDTO> webFiles = List.of(
                mockEntry("Relatorios-Oficiais/web/SEMANA_51.xlsx", "SEMANA_51.xlsx")
        );
        List<DriveEntryDTO> cliFiles = List.of(
                mockEntry("Relatorios-Oficiais/cliente/SEMANA_50.xlsx", "SEMANA_50.xlsx")
        );
        List<DriveEntryDTO> histFiles = List.of(
                mockEntry("Relatorios-Oficiais/historico/202652_20261221_173114.xlsx", "202652_20261221_173114.xlsx"),
                mockEntry("Relatorios-Oficiais/historico/RELATORIO_202653_3abas.xlsx", "RELATORIO_202653_3abas.xlsx"),
                mockEntry("Relatorios-Oficiais/historico/RELATORIO_semana49_2026_mudança.xlsx", "RELATORIO_semana49_2026_mudança.xlsx")
        );

        DriveListResponseDTO webList = mock(DriveListResponseDTO.class);
        when(webList.getFiles()).thenReturn(webFiles);
        DriveListResponseDTO cliList = mock(DriveListResponseDTO.class);
        when(cliList.getFiles()).thenReturn(cliFiles);
        DriveListResponseDTO histList = mock(DriveListResponseDTO.class);
        when(histList.getFiles()).thenReturn(histFiles);

        when(storage.listObjects("Relatorios-Oficiais/web/")).thenReturn(webList);
        when(storage.listObjects("Relatorios-Oficiais/cliente/")).thenReturn(cliList);
        when(storage.listObjects(RelatorioPowerBiController.HISTORY_PREFIX)).thenReturn(histList);

        Authentication sso = new UsernamePasswordAuthenticationToken(
                "cliente_pd", null, List.of(new SimpleGrantedAuthority("ROLE_REPORT_VIEWER")));
        Authentication admin = new UsernamePasswordAuthenticationToken(
                "admin", null, List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));

        // SSO vê apenas a semana 50 publicada em cliente/ (não vê W51 publicada apenas em BO nem W49 do histórico)
        ResponseEntity<?> rSso = ctrl.getSemanas(null, sso);
        List<Map<String, Object>> ssoItems = (List<Map<String, Object>>) ((Map<String, Object>) rSso.getBody()).get("items");
        assertEquals(1, ssoItems.size());
        assertEquals(50, ssoItems.get(0).get("semanaNum"));
        assertEquals("Relatorios-Oficiais/cliente/SEMANA_50.xlsx", ssoItems.get(0).get("key"));

        // SSO bloqueado (403) se tentar abrir ficheiro de web/ ou historico/
        assertEquals(HttpStatus.FORBIDDEN,
                ctrl.getDados(false, "Relatorios-Oficiais/web/SEMANA_51.xlsx", null, sso).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN,
                ctrl.getDados(false, "Relatorios-Oficiais/historico/RELATORIO_semana51_2026_mudança.xlsx", null, sso).getStatusCode());

        // Admin vê W49 (histórico), W50 (cliente) e W51 (web), ignorando os ficheiros 3-abas gerados
        ResponseEntity<?> rAdmin = ctrl.getSemanas(null, admin);
        List<Map<String, Object>> adminItems = (List<Map<String, Object>>) ((Map<String, Object>) rAdmin.getBody()).get("items");
        assertEquals(3, adminItems.size());
        assertEquals(List.of(49, 50, 51), adminItems.stream().map(i -> (Integer) i.get("semanaNum")).toList());
    }
}
