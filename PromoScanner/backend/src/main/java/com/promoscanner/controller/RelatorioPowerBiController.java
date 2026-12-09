package com.promoscanner.controller;

import com.promoscanner.dto.DriveEntryDTO;
import com.promoscanner.dto.DriveListResponseDTO;
import com.promoscanner.service.MinioStorageService;
import com.promoscanner.service.PowerBiService;
import com.promoscanner.service.RelatorioTresAbasService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.*;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

import javax.xml.parsers.DocumentBuilderFactory;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Endpoints de publicação do relatório semanal para o Power BI:
 * - GET  /powerbi/dados.xlsx       (feed HTTPS protegido por HTTP Basic Auth)
 * - POST /api/relatorio/publicar   (valida .xlsx, publica no MinIO, guarda histórico e dispara refresh Power BI)
 * - GET  /api/relatorio/estado     (estado do ficheiro publicado e último refresh Power BI)
 * - GET  /api/relatorio/versoes    (histórico de relatórios publicados)
 * - POST /api/relatorio/repor      (repõe uma versão anterior do histórico e dispara refresh)
 */
@RestController
@CrossOrigin(origins = "*")
public class RelatorioPowerBiController {

    public static final String PUBLISHED_KEY = "Relatorios-Oficiais/publicado/RELATORIO_ATUAL.xlsx";
    public static final String HISTORY_PREFIX = "Relatorios-Oficiais/historico/";

    private static final List<String> REQUIRED_SHEETS = List.of(
            "LISTA DETALHADA LEVANTAMENTOS",
            "PVP POR ARTIGO PROMO=\"_\""
    );
    private static final DateTimeFormatter TS_FMT =
            DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss").withZone(ZoneOffset.UTC);

    private final MinioStorageService storageService;
    private final PowerBiService powerBiService;
    private final RelatorioTresAbasService tresAbasService;
    private final String feedUsername;
    private final String feedPassword;

    public RelatorioPowerBiController(
            MinioStorageService storageService,
            PowerBiService powerBiService,
            String feedUsername,
            String feedPassword) {
        this(storageService, powerBiService, null, feedUsername, feedPassword);
    }

    @Autowired
    public RelatorioPowerBiController(
            MinioStorageService storageService,
            PowerBiService powerBiService,
            @Autowired(required = false) RelatorioTresAbasService tresAbasService,
            @Value("${app.powerbi.feed-username:powerbi}") String feedUsername,
            @Value("${app.powerbi.feed-password:}") String feedPassword) {
        this.storageService = storageService;
        this.powerBiService = powerBiService;
        this.tresAbasService = tresAbasService;
        this.feedUsername = feedUsername == null ? "" : feedUsername;
        this.feedPassword = feedPassword == null ? "" : feedPassword;
    }

    @GetMapping("/powerbi/dados.xlsx")
    public ResponseEntity<?> downloadPowerBiFeed(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authHeader) {
        if (feedPassword.isBlank()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Power BI feed password not configured"));
        }
        if (!isValidBasicAuth(authHeader)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .header(HttpHeaders.WWW_AUTHENTICATE, "Basic realm=\"PowerBI\"")
                    .body(Map.of("error", "Credenciais inválidas"));
        }

        try {
            DriveEntryDTO stat = storageService.statObjectOrNull(PUBLISHED_KEY);
            if (stat == null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("error", "Ainda não existe relatório publicado"));
            }
            InputStream stream = storageService.downloadObject(PUBLISHED_KEY).stream();
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"RELATORIO_ATUAL.xlsx\"")
                    .header(HttpHeaders.CACHE_CONTROL, "no-store")
                    .contentType(MediaType.parseMediaType(
                            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                    .body(new InputStreamResource(stream));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao transferir relatório publicado: " + e.getMessage()));
        }
    }

    @PostMapping("/api/relatorio/publicar")
    public ResponseEntity<?> publicar(@RequestBody(required = false) Map<String, String> body,
                                      Authentication auth) {
        if (!isAdmin(auth)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Apenas administradores podem publicar o relatório"));
        }
        String sourceKey = body == null ? null : body.get("sourceKey");
        if (sourceKey == null || sourceKey.isBlank() || !sourceKey.toLowerCase(Locale.ROOT).endsWith(".xlsx")) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "sourceKey inválido (deve ser um ficheiro .xlsx)"));
        }

        try {
            DriveEntryDTO stat = storageService.statObjectOrNull(sourceKey);
            if (stat == null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("error", "Ficheiro de origem não encontrado: " + sourceKey));
            }

            Set<String> foundSheets = readSheetNames(sourceKey);
            List<String> missingSheets = new ArrayList<>();
            for (String req : REQUIRED_SHEETS) {
                if (!foundSheets.contains(req)) {
                    missingSheets.add(req);
                }
            }
            if (!missingSheets.isEmpty()) {
                return ResponseEntity.badRequest()
                        .body(Map.of(
                                "error", "O ficheiro .xlsx não contém os separadores obrigatórios",
                                "missingSheets", missingSheets
                        ));
            }

            String semana = sanitizeSemana(body.get("semana"));
            String generatedKey = tresAbasService != null
                    ? tresAbasService.buildIfNeeded(sourceKey, semana, foundSheets)
                    : null;
            String effectiveKey = generatedKey != null ? generatedKey : sourceKey;
            String historyKey = HISTORY_PREFIX + semana + "_" + TS_FMT.format(Instant.now()) + ".xlsx";

            storageService.copyObject(effectiveKey, PUBLISHED_KEY);
            storageService.copyObject(effectiveKey, historyKey);
            Map<String, Object> refresh = powerBiService.triggerRefresh();

            Map<String, Object> response = new LinkedHashMap<>();
            response.put("status", "published");
            response.put("sourceKey", sourceKey);
            if (generatedKey != null) {
                response.put("generated3AbasKey", generatedKey);
            }
            response.put("publishedKey", PUBLISHED_KEY);
            response.put("historyKey", historyKey);
            response.put("publishedBy", auth != null ? auth.getName() : "unknown");
            response.put("publishedAt", Instant.now().toString());
            response.put("powerBi", refresh);
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao publicar relatório: " + e.getMessage()));
        }
    }

    @GetMapping("/api/relatorio/estado")
    public ResponseEntity<?> estado() {
        try {
            Map<String, Object> response = new LinkedHashMap<>();
            response.put("publishedKey", PUBLISHED_KEY);
            response.put("published", storageService.statObjectOrNull(PUBLISHED_KEY));
            response.put("powerBi", powerBiService.getLatestRefreshStatus());
            return ResponseEntity.ok(response);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao consultar estado do relatório: " + e.getMessage()));
        }
    }

    @GetMapping("/api/relatorio/versoes")
    public ResponseEntity<?> versoes() {
        try {
            DriveListResponseDTO list = storageService.listObjects(HISTORY_PREFIX);
            List<DriveEntryDTO> items = list != null && list.getFiles() != null ? list.getFiles() : List.of();
            return ResponseEntity.ok(Map.of("prefix", HISTORY_PREFIX, "items", items));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao listar versões: " + e.getMessage()));
        }
    }

    @PostMapping("/api/relatorio/repor")
    public ResponseEntity<?> repor(@RequestBody(required = false) Map<String, String> body,
                                   Authentication auth) {
        if (!isAdmin(auth)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Apenas administradores podem repor versões"));
        }
        String historyKey = body == null ? null : body.get("historyKey");
        if (historyKey == null || !historyKey.startsWith(HISTORY_PREFIX)
                || !historyKey.toLowerCase(Locale.ROOT).endsWith(".xlsx")) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "historyKey inválido"));
        }

        try {
            if (storageService.statObjectOrNull(historyKey) == null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("error", "Versão não encontrada: " + historyKey));
            }
            storageService.copyObject(historyKey, PUBLISHED_KEY);
            Map<String, Object> refresh = powerBiService.triggerRefresh();

            Map<String, Object> response = new LinkedHashMap<>();
            response.put("status", "restored");
            response.put("historyKey", historyKey);
            response.put("publishedKey", PUBLISHED_KEY);
            response.put("restoredBy", auth != null ? auth.getName() : "unknown");
            response.put("restoredAt", Instant.now().toString());
            response.put("powerBi", refresh);
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao repor versão: " + e.getMessage()));
        }
    }

    private Set<String> readSheetNames(String key) throws Exception {
        Set<String> foundSheets = new HashSet<>();
        try (InputStream raw = storageService.downloadObject(key).stream();
             ZipInputStream zis = new ZipInputStream(raw)) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if ("xl/workbook.xml".equals(entry.getName())) {
                    DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
                    dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
                    dbf.setFeature("http://xml.org/sax/features/external-general-entities", false);
                    dbf.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
                    Document doc = dbf.newDocumentBuilder().parse(zis);
                    NodeList nodes = doc.getElementsByTagName("sheet");
                    for (int i = 0; i < nodes.getLength(); i++) {
                        Element el = (Element) nodes.item(i);
                        String name = el.getAttribute("name");
                        if (name != null && !name.isBlank()) {
                            foundSheets.add(name);
                        }
                    }
                    break;
                }
            }
        }
        return foundSheets;
    }

    private boolean isValidBasicAuth(String authHeader) {
        if (authHeader == null || !authHeader.startsWith("Basic ")) {
            return false;
        }
        try {
            byte[] decoded = Base64.getDecoder().decode(authHeader.substring(6).trim());
            String pair = new String(decoded, StandardCharsets.UTF_8);
            int idx = pair.indexOf(':');
            if (idx < 0) {
                return false;
            }
            String user = pair.substring(0, idx);
            String pass = pair.substring(idx + 1);
            boolean userOk = MessageDigest.isEqual(
                    user.getBytes(StandardCharsets.UTF_8),
                    feedUsername.getBytes(StandardCharsets.UTF_8));
            boolean passOk = MessageDigest.isEqual(
                    pass.getBytes(StandardCharsets.UTF_8),
                    feedPassword.getBytes(StandardCharsets.UTF_8));
            return userOk && passOk;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private String sanitizeSemana(String semana) {
        if (semana == null || semana.isBlank()) {
            return "sem";
        }
        String clean = semana.replaceAll("[^A-Za-z0-9_-]", "");
        return clean.isBlank() ? "sem" : clean;
    }

    private boolean isAdmin(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) {
            return false;
        }
        for (GrantedAuthority ga : auth.getAuthorities()) {
            String role = ga.getAuthority();
            if ("ROLE_ADMIN".equalsIgnoreCase(role) || "ADMIN".equalsIgnoreCase(role)) {
                return true;
            }
        }
        return false;
    }
}
