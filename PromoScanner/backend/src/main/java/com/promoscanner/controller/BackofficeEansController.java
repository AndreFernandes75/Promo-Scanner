package com.promoscanner.controller;

import com.promoscanner.dto.DriveEntryDTO;
import com.promoscanner.dto.DriveListResponseDTO;
import com.promoscanner.service.EanMappingService;
import com.promoscanner.service.MinioStorageService;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * Gestão da tabela artigos_ean no Portal de Backoffice (/api/backoffice/artigos-ean),
 * com isolamento estrito de Continente Madeira e integração MinIO ("EAN Cabaz Total/").
 * Não altera nenhuma rota existente da App móvel.
 */
@RestController
@RequestMapping("/api/backoffice/artigos-ean")
@CrossOrigin(origins = "*")
public class BackofficeEansController {

    public static final String MINIO_PREFIX = "EAN Cabaz Total/";
    private static final String XLSX_MIME =
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static final DateTimeFormatter TS_FMT =
            DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss").withZone(ZoneOffset.UTC);

    private final JdbcTemplate jdbc;
    private final MinioStorageService storageService;
    private final EanMappingService eanMappingService;

    @Autowired
    public BackofficeEansController(
            JdbcTemplate jdbc,
            MinioStorageService storageService,
            EanMappingService eanMappingService) {
        this.jdbc = jdbc;
        this.storageService = storageService;
        this.eanMappingService = eanMappingService;
    }

    BackofficeEansController(JdbcTemplate jdbc) {
        this(jdbc, null, null);
    }

    @GetMapping
    public List<Map<String, Object>> listar(
            @RequestParam(value = "insignia", required = false) String insignia) {
        String filter = insignia == null ? "" : insignia.trim();
        boolean filterSpecific = !filter.isEmpty() && !"ALL".equalsIgnoreCase(filter);
        boolean filterConcorrentes = "CONCORRENTES".equalsIgnoreCase(filter);

        String whereClause = "";
        List<Object> params = new ArrayList<>();
        if (filterConcorrentes) {
            whereClause = " WHERE LOWER(TRIM(COALESCE(e.insignia, ''))) <> 'geral' ";
        } else if (filterSpecific) {
            whereClause = " WHERE LOWER(TRIM(COALESCE(e.insignia, ''))) = LOWER(?) ";
            params.add(filter);
        }

        String sql = """
                WITH max_sem AS (
                    SELECT MAX(semana) AS sem FROM cabaz_semanal WHERE semana IS NOT NULL AND TRIM(semana) <> ''
                ),
                cs_latest AS (
                    SELECT DISTINCT ON (codigo_artigo)
                           codigo_artigo,
                           descricao_artigo,
                           semana
                    FROM cabaz_semanal
                    WHERE codigo_artigo IS NOT NULL AND TRIM(codigo_artigo) <> ''
                    ORDER BY codigo_artigo, semana DESC, id DESC
                ),
                cs_active AS (
                    SELECT DISTINCT codigo_artigo
                    FROM cabaz_semanal cs
                    JOIN max_sem ms ON cs.semana = ms.sem
                    WHERE cs.codigo_artigo IS NOT NULL
                )
                SELECT e.id,
                       e.codigo_artigo AS "codigoArtigo",
                       e.ean,
                       COALESCE(e.insignia, 'Geral') AS "insignia",
                       COALESCE(cs_latest.descricao_artigo, '') AS "descricaoArtigo",
                       COALESCE(ac.descricao_artigo_concorrente, '') AS "descricaoArtigoConcorrente",
                       (cs_active.codigo_artigo IS NOT NULL) AS "noCabazAtual"
                FROM artigos_ean e
                LEFT JOIN cs_latest ON cs_latest.codigo_artigo = e.codigo_artigo
                LEFT JOIN cs_active ON cs_active.codigo_artigo = e.codigo_artigo
                LEFT JOIN LATERAL (
                    SELECT ac0.descricao_artigo_concorrente
                    FROM artigos_concorrencia ac0
                    WHERE ac0.codigo_artigo = e.codigo_artigo
                      AND LOWER(TRIM(COALESCE(e.insignia, ''))) <> 'geral'
                      AND LOWER(TRIM(ac0.insignia)) = LOWER(TRIM(e.insignia))
                    ORDER BY ac0.id DESC
                    LIMIT 1
                ) ac ON TRUE
                """ + whereClause + " ORDER BY e.codigo_artigo ASC, e.insignia ASC, e.ean ASC LIMIT 25000";

        return params.isEmpty() ? jdbc.queryForList(sql) : jdbc.queryForList(sql, params.toArray());
    }

    @GetMapping("/minio-files")
    public ResponseEntity<?> listarFicheirosMinio() {
        if (storageService == null) {
            return ResponseEntity.ok(List.of());
        }
        try {
            DriveListResponseDTO list = storageService.listObjects(MINIO_PREFIX);
            List<DriveEntryDTO> files = list == null || list.getFiles() == null
                    ? List.of()
                    : list.getFiles().stream()
                    .filter(f -> f.getName() != null && f.getName().toLowerCase(Locale.ROOT).endsWith(".xlsx"))
                    .toList();
            return ResponseEntity.ok(files);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao listar pasta EAN Cabaz Total/: " + e.getMessage()));
        }
    }

    @PostMapping
    @Transactional
    public ResponseEntity<?> criar(@RequestBody Map<String, Object> body, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        String codigo = normalizeArticleCode(body.get("codigoArtigo"));
        String ean = normalizeEan(body.get("ean"));
        String insignia = normalizeInsigniaLabel(body.get("insignia"));

        if (codigo.isEmpty() || ean.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "Código de artigo e EAN são obrigatórios."));
        }

        String conflictCode = findConflictingArticle(ean, codigo, insignia, null);
        if (conflictCode != null) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "O EAN " + ean + " já está associado ao artigo " + conflictCode + " (" + insignia + ")."));
        }

        Long id = upsertEanRow(codigo, ean, insignia);
        int propagados = 0;
        if (bool(body.get("propagarContinente")) && BackofficeTabelasController.isMainlandContinente(insignia)) {
            for (String sib : BackofficeTabelasController.MAINLAND_CONTINENTE_INSIGNIAS) {
                if (!sib.equalsIgnoreCase(insignia)) {
                    if (findConflictingArticle(ean, codigo, sib, null) == null) {
                        upsertEanRow(codigo, ean, sib);
                        propagados++;
                    }
                }
            }
        }

        refreshEanCache();
        Map<String, Object> out = buildEnrichedResponse(id, codigo, ean, insignia);
        out.put("propagados", propagados);
        return ResponseEntity.ok(out);
    }

    @PutMapping("/{id}")
    @Transactional
    public ResponseEntity<?> atualizar(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        String codigo = normalizeArticleCode(body.get("codigoArtigo"));
        String ean = normalizeEan(body.get("ean"));
        String insignia = normalizeInsigniaLabel(body.get("insignia"));

        if (codigo.isEmpty() || ean.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "Código de artigo e EAN são obrigatórios."));
        }

        String conflictCode = findConflictingArticle(ean, codigo, insignia, id);
        if (conflictCode != null) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "O EAN " + ean + " já está associado ao artigo " + conflictCode + " (" + insignia + ")."));
        }

        jdbc.update(
                "UPDATE artigos_ean SET codigo_artigo = ?, ean = ?, insignia = ? WHERE id = ?",
                codigo, ean, insignia, id);

        int propagados = 0;
        if (bool(body.get("propagarContinente")) && BackofficeTabelasController.isMainlandContinente(insignia)) {
            for (String sib : BackofficeTabelasController.MAINLAND_CONTINENTE_INSIGNIAS) {
                if (!sib.equalsIgnoreCase(insignia)) {
                    if (findConflictingArticle(ean, codigo, sib, null) == null) {
                        upsertEanRow(codigo, ean, sib);
                        propagados++;
                    }
                }
            }
        }

        refreshEanCache();
        Map<String, Object> out = buildEnrichedResponse(id, codigo, ean, insignia);
        out.put("propagados", propagados);
        return ResponseEntity.ok(out);
    }

    @DeleteMapping("/{id}")
    @Transactional
    public ResponseEntity<?> eliminar(@PathVariable Long id, Authentication auth) {
        if (!isAdmin(auth)) return forbidden();
        jdbc.update("DELETE FROM artigos_ean WHERE id = ?", id);
        refreshEanCache();
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/importar-minio")
    @Transactional
    public ResponseEntity<?> importarMinio(
            @RequestBody(required = false) Map<String, Object> body,
            Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        if (storageService == null) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Serviço MinIO indisponível"));
        }
        try {
            String key = body != null && body.get("key") != null ? body.get("key").toString().trim() : "";
            if (key.isEmpty()) {
                key = findLatestXlsx(MINIO_PREFIX);
            }
            if (key == null || key.isEmpty()) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("error", "Nenhum ficheiro .xlsx encontrado em " + MINIO_PREFIX));
            }

            byte[] bytes = storageService.readObjectBytes(key);
            DataFormatter fmt = new DataFormatter();
            int lidos = 0;
            int inseridos = 0;
            int jaExistiam = 0;
            int conflitos = 0;

            try (Workbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
                Sheet sheet = wb.getSheetAt(0);
                int colCodigo = 0;
                int colEan = 2;
                Row header = sheet.getRow(0);
                if (header != null) {
                    for (int c = 0; c < header.getLastCellNum(); c++) {
                        String h = fmt.formatCellValue(header.getCell(c)).trim().toLowerCase(Locale.ROOT);
                        if (h.contains("cod") || h.contains("artigo") && !h.contains("descri")) {
                            if (c == 0 || colCodigo == 0) colCodigo = c;
                        } else if (h.contains("ean") || h.contains("upc") || h.contains("barra")) {
                            colEan = c;
                        }
                    }
                }

                for (int r = 1; r <= sheet.getLastRowNum(); r++) {
                    Row row = sheet.getRow(r);
                    if (row == null) continue;
                    String cod = normalizeArticleCode(fmt.formatCellValue(row.getCell(colCodigo)));
                    String ean = normalizeEan(fmt.formatCellValue(row.getCell(colEan)));
                    if (cod.isEmpty() || ean.isEmpty()) continue;
                    lidos++;

                    String conflict = findConflictingArticle(ean, cod, "Geral", null);
                    if (conflict != null) {
                        conflitos++;
                        continue;
                    }
                    int count = jdbc.update(
                            """
                            INSERT INTO artigos_ean (codigo_artigo, ean, insignia)
                            VALUES (?, ?, 'Geral')
                            ON CONFLICT (codigo_artigo, ean, insignia) DO NOTHING
                            """,
                            cod, ean);
                    if (count > 0) inseridos++;
                    else jaExistiam++;
                }
            }

            refreshEanCache();
            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("status", "imported");
            resp.put("sourceKey", key);
            resp.put("lidos", lidos);
            resp.put("inseridos", inseridos);
            resp.put("jaExistiam", jaExistiam);
            resp.put("conflitos", conflitos);
            return ResponseEntity.ok(resp);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao importar EANs do MinIO: " + e.getMessage()));
        }
    }

    @PostMapping("/exportar-minio")
    public ResponseEntity<?> exportarMinio(Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        if (storageService == null) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Serviço MinIO indisponível"));
        }
        try {
            List<Map<String, Object>> rows = jdbc.queryForList("""
                    WITH cs_latest AS (
                        SELECT DISTINCT ON (codigo_artigo)
                               codigo_artigo,
                               descricao_artigo
                        FROM cabaz_semanal
                        WHERE codigo_artigo IS NOT NULL AND TRIM(codigo_artigo) <> ''
                        ORDER BY codigo_artigo, semana DESC, id DESC
                    )
                    SELECT e.codigo_artigo,
                           COALESCE(cs_latest.descricao_artigo, '') AS descricao_artigo,
                           e.ean
                    FROM artigos_ean e
                    LEFT JOIN cs_latest ON cs_latest.codigo_artigo = e.codigo_artigo
                    WHERE LOWER(TRIM(COALESCE(e.insignia, 'Geral'))) = 'geral'
                    ORDER BY e.codigo_artigo ASC, e.ean ASC
                    """);

            byte[] xlsxBytes;
            try (Workbook wb = new XSSFWorkbook();
                 ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
                Sheet sheet = wb.createSheet("Sheet1");
                Row h = sheet.createRow(0);
                h.createCell(0).setCellValue("Cod. Artigo");
                h.createCell(1).setCellValue("Descrição do Artigo");
                h.createCell(2).setCellValue("EAN");

                int idx = 1;
                for (Map<String, Object> r : rows) {
                    Row row = sheet.createRow(idx++);
                    row.createCell(0).setCellValue(strVal(r.get("codigo_artigo")));
                    row.createCell(1).setCellValue(strVal(r.get("descricao_artigo")));
                    row.createCell(2).setCellValue(strVal(r.get("ean")));
                }
                wb.write(baos);
                xlsxBytes = baos.toByteArray();
            }

            String ts = TS_FMT.format(Instant.now());
            String outKey = MINIO_PREFIX + ts + "_EANs_cabaz total.xlsx";
            storageService.uploadBytes(outKey, xlsxBytes, XLSX_MIME);

            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("status", "exported");
            resp.put("key", outKey);
            resp.put("totalExportados", rows.size());
            return ResponseEntity.ok(resp);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao guardar EANs no MinIO: " + e.getMessage()));
        }
    }

    private Long upsertEanRow(String codigo, String ean, String insignia) {
        List<Long> existing = jdbc.queryForList(
                "SELECT id FROM artigos_ean WHERE codigo_artigo = ? AND ean = ? AND LOWER(TRIM(insignia)) = LOWER(?) LIMIT 1",
                Long.class, codigo, ean, insignia);
        if (!existing.isEmpty()) {
            return existing.get(0);
        }
        return jdbc.queryForObject(
                "INSERT INTO artigos_ean (codigo_artigo, ean, insignia) VALUES (?, ?, ?) RETURNING id",
                Long.class, codigo, ean, insignia);
    }

    private String findConflictingArticle(String ean, String codigo, String insignia, Long excludeId) {
        boolean isGeral = "geral".equalsIgnoreCase(insignia);
        String sql;
        List<Object> args = new ArrayList<>();
        args.add(ean);
        args.add(codigo);
        if (isGeral) {
            sql = "SELECT codigo_artigo FROM artigos_ean WHERE ean = ? AND codigo_artigo <> ?";
        } else {
            sql = "SELECT codigo_artigo FROM artigos_ean WHERE ean = ? AND codigo_artigo <> ? AND (LOWER(TRIM(insignia)) = LOWER(?) OR LOWER(TRIM(insignia)) = 'geral')";
            args.add(insignia);
        }
        if (excludeId != null) {
            sql += " AND id <> ?";
            args.add(excludeId);
        }
        sql += " LIMIT 1";
        List<String> rows = jdbc.queryForList(sql, String.class, args.toArray());
        return rows.isEmpty() ? null : rows.get(0);
    }

    private Map<String, Object> buildEnrichedResponse(Long id, String codigo, String ean, String insignia) {
        String descPd = "";
        boolean noCabaz = false;
        try {
            List<Map<String, Object>> pd = jdbc.queryForList(
                    """
                    SELECT descricao_artigo,
                           (semana = (SELECT MAX(semana) FROM cabaz_semanal WHERE semana IS NOT NULL AND TRIM(semana) <> '')) AS no_cabaz
                    FROM cabaz_semanal
                    WHERE codigo_artigo = ?
                    ORDER BY semana DESC, id DESC
                    LIMIT 1
                    """,
                    codigo);
            if (!pd.isEmpty()) {
                descPd = strVal(pd.get(0).get("descricao_artigo"));
                noCabaz = Boolean.TRUE.equals(pd.get(0).get("no_cabaz"));
            }
        } catch (Exception ignored) {
        }

        String descConc = "";
        if (!"geral".equalsIgnoreCase(insignia)) {
            try {
                List<String> ac = jdbc.queryForList(
                        "SELECT descricao_artigo_concorrente FROM artigos_concorrencia WHERE codigo_artigo = ? AND LOWER(TRIM(insignia)) = LOWER(?) LIMIT 1",
                        String.class, codigo, insignia);
                if (!ac.isEmpty() && ac.get(0) != null) {
                    descConc = ac.get(0);
                }
            } catch (Exception ignored) {
            }
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", id);
        out.put("codigoArtigo", codigo);
        out.put("ean", ean);
        out.put("insignia", insignia);
        out.put("descricaoArtigo", descPd);
        out.put("descricaoArtigoConcorrente", descConc);
        out.put("noCabazAtual", noCabaz);
        return out;
    }

    private String findLatestXlsx(String prefix) throws Exception {
        DriveListResponseDTO list = storageService.listObjects(prefix);
        if (list == null || list.getFiles() == null) return null;
        for (DriveEntryDTO f : list.getFiles()) {
            if (f.getName() != null && f.getName().toLowerCase(Locale.ROOT).endsWith(".xlsx")) {
                return f.getKey();
            }
        }
        return null;
    }

    private void refreshEanCache() {
        if (eanMappingService != null) {
            try {
                eanMappingService.reloadCache();
            } catch (Exception ignored) {
            }
        }
    }

    static String normalizeArticleCode(Object raw) {
        if (raw == null) return "";
        String s = raw.toString().trim().replaceAll("\\.0+$", "");
        if (s.matches("^0+\\d+$")) {
            s = s.replaceFirst("^0+(?!$)", "");
        }
        return s.trim();
    }

    static String normalizeEan(Object raw) {
        if (raw == null) return "";
        String s = raw.toString().trim().replaceAll("\\.0+$", "");
        return s.replaceAll("[^0-9]", "");
    }

    static String normalizeInsigniaLabel(Object raw) {
        if (raw == null || raw.toString().isBlank()) return "Geral";
        String s = raw.toString().trim();
        String u = s.toUpperCase(Locale.ROOT);
        if (u.equals("GERAL") || u.equals("PINGO DOCE") || u.equals("PD")) return "Geral";
        if (u.contains("MADEIRA")) return "Continente Madeira";
        if (u.equals("CONTINENTE")) return "Continente";
        if (u.equals("CNT BOM DIA")) return "Cnt Bom Dia";
        if (u.equals("CNT MODELO")) return "Cnt Modelo";
        if (u.equals("MERCADONA")) return "Mercadona";
        if (u.equals("AUCHAN")) return "Auchan";
        if (u.startsWith("INTERMARCH")) return "Intermarché";
        if (u.equals("LIDL")) return "Lidl";
        if (u.equals("ALDI")) return "Aldi";
        return s;
    }

    private static String strVal(Object o) {
        return o == null ? "" : o.toString().trim();
    }

    private static boolean bool(Object o) {
        if (o instanceof Boolean b) return b;
        return o != null && "true".equalsIgnoreCase(o.toString().trim());
    }

    private ResponseEntity<?> forbidden() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Sem permissão"));
    }

    static boolean canWrite(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) return false;
        for (GrantedAuthority ga : auth.getAuthorities()) {
            String r = ga.getAuthority();
            if ("ROLE_ADMIN".equalsIgnoreCase(r) || "ADMIN".equalsIgnoreCase(r)
                    || "ROLE_OPERATOR".equalsIgnoreCase(r) || "OPERATOR".equalsIgnoreCase(r)) {
                return true;
            }
        }
        return false;
    }

    static boolean isAdmin(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) return false;
        for (GrantedAuthority ga : auth.getAuthorities()) {
            String r = ga.getAuthority();
            if ("ROLE_ADMIN".equalsIgnoreCase(r) || "ADMIN".equalsIgnoreCase(r)) {
                return true;
            }
        }
        return false;
    }
}
