package com.promoscanner.controller;

import com.promoscanner.dto.DriveEntryDTO;
import com.promoscanner.dto.DriveListResponseDTO;
import com.promoscanner.service.MinioStorageService;
import com.promoscanner.service.PowerBiService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class RelatorioPowerBiControllerTest {

    private MinioStorageService storageService;
    private PowerBiService powerBiService;
    private RelatorioPowerBiController controller;

    @BeforeEach
    void setUp() {
        storageService = mock(MinioStorageService.class);
        powerBiService = mock(PowerBiService.class);
        controller = new RelatorioPowerBiController(storageService, powerBiService, "powerbi", "secret123");
    }

    private Authentication auth(String user, String role) {
        return new UsernamePasswordAuthenticationToken(
                user, null, List.of(new SimpleGrantedAuthority(role)));
    }

    private String basicAuth(String user, String pass) {
        String encoded = Base64.getEncoder().encodeToString((user + ":" + pass).getBytes(StandardCharsets.UTF_8));
        return "Basic " + encoded;
    }

    private byte[] fakeXlsx(String... sheetNames) throws Exception {
        StringBuilder sb = new StringBuilder();
        sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>");
        sb.append("<workbook><sheets>");
        int i = 1;
        for (String name : sheetNames) {
            String escaped = name.replace("\"", "&quot;");
            sb.append("<sheet name=\"").append(escaped).append("\" sheetId=\"").append(i++).append("\"/>");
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

    @Test
    void feedReturns503WhenPasswordNotConfigured() {
        var unconfigured = new RelatorioPowerBiController(storageService, powerBiService, "powerbi", "");
        ResponseEntity<?> resp = unconfigured.downloadPowerBiFeed(basicAuth("powerbi", ""));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, resp.getStatusCode());
    }

    @Test
    void feedRejectsInvalidBasicAuth() {
        ResponseEntity<?> resp = controller.downloadPowerBiFeed(basicAuth("powerbi", "wrong"));
        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode());
        assertNotNull(resp.getHeaders().getFirst("WWW-Authenticate"));
    }

    @Test
    void feedStreamsPublishedWorkbookWithValidBasicAuth() throws Exception {
        byte[] content = fakeXlsx("LISTA DETALHADA LEVANTAMENTOS", "PVP POR ARTIGO PROMO=\"_\"");
        when(storageService.statObjectOrNull(RelatorioPowerBiController.PUBLISHED_KEY))
                .thenReturn(new DriveEntryDTO("RELATORIO_ATUAL.xlsx", RelatorioPowerBiController.PUBLISHED_KEY, "file", content.length, "2026-12-08T00:00:00Z"));
        when(storageService.downloadObject(RelatorioPowerBiController.PUBLISHED_KEY))
                .thenReturn(new MinioStorageService.DownloadedObject(new ByteArrayInputStream(content), "RELATORIO_ATUAL.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", content.length));

        ResponseEntity<?> resp = controller.downloadPowerBiFeed(basicAuth("powerbi", "secret123"));
        assertEquals(HttpStatus.OK, resp.getStatusCode());
        assertNotNull(resp.getBody());
    }

    @Test
    void publicarRejectsNonAdmin() {
        ResponseEntity<?> resp = controller.publicar(
                Map.of("sourceKey", "Relatorios-Oficiais/w48.xlsx"),
                auth("user1", "ROLE_USER"));
        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode());
    }

    @Test
    void publicarRejectsXlsxMissingRequiredSheets() throws Exception {
        byte[] invalid = fakeXlsx("Folha1");
        when(storageService.statObjectOrNull("Relatorios-Oficiais/bad.xlsx"))
                .thenReturn(new DriveEntryDTO("bad.xlsx", "Relatorios-Oficiais/bad.xlsx", "file", invalid.length, "2026-12-08T00:00:00Z"));
        when(storageService.downloadObject("Relatorios-Oficiais/bad.xlsx"))
                .thenReturn(new MinioStorageService.DownloadedObject(new ByteArrayInputStream(invalid), "bad.xlsx", "application/octet-stream", invalid.length));

        ResponseEntity<?> resp = controller.publicar(
                Map.of("sourceKey", "Relatorios-Oficiais/bad.xlsx", "semana", "202648"),
                auth("admin", "ROLE_ADMIN"));
        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
        verify(storageService, never()).copyObject(anyString(), anyString());
    }

    @Test
    void publicarCopiesToPublishedAndHistoryAndTriggersRefresh() throws Exception {
        byte[] valid = fakeXlsx("LISTA DETALHADA LEVANTAMENTOS", "LISTA HISTORICO", "PVP POR ARTIGO PROMO=\"_\"");
        String src = "Relatorios-Oficiais/w48.xlsx";
        when(storageService.statObjectOrNull(src))
                .thenReturn(new DriveEntryDTO("w48.xlsx", src, "file", valid.length, "2026-12-08T00:00:00Z"));
        when(storageService.downloadObject(src))
                .thenReturn(new MinioStorageService.DownloadedObject(new ByteArrayInputStream(valid), "w48.xlsx", "application/octet-stream", valid.length));
        when(powerBiService.triggerRefresh()).thenReturn(Map.of("status", "SKIPPED_NOT_CONFIGURED"));

        ResponseEntity<?> resp = controller.publicar(
                Map.of("sourceKey", src, "semana", "202648"),
                auth("admin", "ROLE_ADMIN"));

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        verify(storageService).copyObject(src, RelatorioPowerBiController.PUBLISHED_KEY);
        verify(storageService).copyObject(eq(src), argThat(k -> k.startsWith(RelatorioPowerBiController.HISTORY_PREFIX + "202648_")));
        verify(powerBiService).triggerRefresh();
    }

    @Test
    void reporRejectsInvalidPrefixAndRestoresValidHistoryKey() throws Exception {
        ResponseEntity<?> bad = controller.repor(
                Map.of("historyKey", "Cabazes/outro.xlsx"),
                auth("admin", "ROLE_ADMIN"));
        assertEquals(HttpStatus.BAD_REQUEST, bad.getStatusCode());

        String histKey = RelatorioPowerBiController.HISTORY_PREFIX + "202648_20261207_230000.xlsx";
        when(storageService.statObjectOrNull(histKey))
                .thenReturn(new DriveEntryDTO("202648_20261207_230000.xlsx", histKey, "file", 100L, "2026-12-08T00:00:00Z"));
        when(powerBiService.triggerRefresh()).thenReturn(Map.of("status", "SKIPPED_NOT_CONFIGURED"));

        ResponseEntity<?> ok = controller.repor(Map.of("historyKey", histKey), auth("admin", "ROLE_ADMIN"));
        assertEquals(HttpStatus.OK, ok.getStatusCode());
        verify(storageService).copyObject(histKey, RelatorioPowerBiController.PUBLISHED_KEY);
        verify(powerBiService).triggerRefresh();
    }

    @Test
    void estadoAndVersoesReturnExpectedPayloads() throws Exception {
        when(storageService.statObjectOrNull(RelatorioPowerBiController.PUBLISHED_KEY))
                .thenReturn(new DriveEntryDTO("RELATORIO_ATUAL.xlsx", RelatorioPowerBiController.PUBLISHED_KEY, "file", 1234L, "2026-12-08T00:00:00Z"));
        when(powerBiService.getLatestRefreshStatus()).thenReturn(Map.of("status", "NOT_CONFIGURED"));
        when(storageService.listObjects(RelatorioPowerBiController.HISTORY_PREFIX))
                .thenReturn(new DriveListResponseDTO("promoscanner-drive", RelatorioPowerBiController.HISTORY_PREFIX, List.of(), List.of()));

        ResponseEntity<?> estado = controller.estado();
        assertEquals(HttpStatus.OK, estado.getStatusCode());

        ResponseEntity<?> versoes = controller.versoes();
        assertEquals(HttpStatus.OK, versoes.getStatusCode());
    }
}
