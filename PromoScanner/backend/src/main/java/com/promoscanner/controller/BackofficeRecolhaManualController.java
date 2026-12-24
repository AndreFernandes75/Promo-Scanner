package com.promoscanner.controller;

import com.promoscanner.dto.DriveEntryDTO;
import com.promoscanner.dto.DriveListResponseDTO;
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
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Gestão da matriz Recolha Manual (/api/backoffice/recolha-manual) com coluna isolada
 * para Continente Madeira (cnt_madeira) separada de Continente continental (cnt),
 * seed automático inicial e import/export direto com a pasta MinIO "Recolha Manual/".
 */
@RestController
@RequestMapping("/api/backoffice/recolha-manual")
@CrossOrigin(origins = "*")
public class BackofficeRecolhaManualController {

    public static final String MINIO_PREFIX = "Recolha Manual/";
    private static final String XLSX_MIME =
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static final DateTimeFormatter TS_FMT =
            DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss").withZone(ZoneOffset.UTC);

    public static final String DDL_RECOLHA_MANUAL = """
            CREATE TABLE IF NOT EXISTS recolha_manual (
                id BIGSERIAL PRIMARY KEY,
                codigo_artigo VARCHAR(50) NOT NULL UNIQUE,
                descricao_fallback TEXT,
                cnt BOOLEAN NOT NULL DEFAULT FALSE,
                cnt_madeira BOOLEAN NOT NULL DEFAULT FALSE,
                mercadona BOOLEAN NOT NULL DEFAULT FALSE,
                lidl BOOLEAN NOT NULL DEFAULT FALSE,
                aldi BOOLEAN NOT NULL DEFAULT FALSE,
                auchan BOOLEAN NOT NULL DEFAULT FALSE,
                intermarche BOOLEAN NOT NULL DEFAULT FALSE,
                observacoes TEXT,
                updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                updated_by VARCHAR(150)
            )
            """;

    private final JdbcTemplate jdbc;
    private final MinioStorageService storageService;
    private final AtomicBoolean initialSeedChecked = new AtomicBoolean(false);

    @Autowired
    public BackofficeRecolhaManualController(JdbcTemplate jdbc, MinioStorageService storageService) {
        this.jdbc = jdbc;
        this.storageService = storageService;
    }

    BackofficeRecolhaManualController(JdbcTemplate jdbc) {
        this(jdbc, null);
    }

    public void ensureTableAndSeedIfEmpty() {
        jdbc.execute(DDL_RECOLHA_MANUAL);
        if (storageService != null && initialSeedChecked.compareAndSet(false, true)) {
            try {
                Long existing = jdbc.queryForObject("SELECT COUNT(*) FROM recolha_manual", Long.class);
                if (existing != null && existing == 0L) {
                    String latest = findLatestXlsx(MINIO_PREFIX);
                    if (latest != null) {
                        importWorkbookBytes(storageService.readObjectBytes(latest), "system-seed", false);
                    }
                }
            } catch (Exception ignored) {
            }
        }
    }

    @GetMapping
    public List<Map<String, Object>> listar() {
        ensureTableAndSeedIfEmpty();
        return jdbc.queryForList("""
                WITH max_sem AS (
                    SELECT MAX(semana) AS sem FROM cabaz_semanal WHERE semana IS NOT NULL AND TRIM(semana) <> ''
                ),
                cs_latest AS (
                    SELECT DISTINCT ON (codigo_artigo)
                           codigo_artigo,
                           descricao_artigo,
                           umv,
                           descricao_area,
                           descricao_categoria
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
                SELECT rm.id,
                       rm.codigo_artigo AS "codigoArtigo",
                       COALESCE(NULLIF(TRIM(cs_latest.descricao_artigo), ''), COALESCE(rm.descricao_fallback, '')) AS "descricaoArtigo",
                       COALESCE(cs_latest.umv, '') AS "umv",
                       COALESCE(cs_latest.descricao_area, '') AS "descricaoArea",
                       COALESCE(cs_latest.descricao_categoria, '') AS "descricaoCategoria",
                       (cs_active.codigo_artigo IS NOT NULL) AS "noCabazAtual",
                       rm.cnt AS "cnt",
                       rm.cnt_madeira AS "cntMadeira",
                       rm.mercadona AS "mercadona",
                       rm.lidl AS "lidl",
                       rm.aldi AS "aldi",
                       rm.auchan AS "auchan",
                       rm.intermarche AS "intermarche",
                       COALESCE(rm.observacoes, '') AS "observacoes",
                       rm.updated_at AS "updatedAt",
                       COALESCE(rm.updated_by, '') AS "updatedBy"
                FROM recolha_manual rm
                LEFT JOIN cs_latest ON cs_latest.codigo_artigo = rm.codigo_artigo
                LEFT JOIN cs_active ON cs_active.codigo_artigo = rm.codigo_artigo
                ORDER BY rm.codigo_artigo ASC
                """);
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
                    .body(Map.of("error", "Erro ao listar pasta Recolha Manual/: " + e.getMessage()));
        }
    }

    @PostMapping
    @Transactional
    public ResponseEntity<?> criar(@RequestBody Map<String, Object> body, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        jdbc.execute(DDL_RECOLHA_MANUAL);
        String codigo = BackofficeEansController.normalizeArticleCode(body.get("codigoArtigo"));
        if (codigo.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Indique o código do artigo."));
        }
        String user = auth.getName() != null ? auth.getName() : "backoffice";
        String descFallback = strVal(body.get("descricaoArtigo"));
        Long id = jdbc.queryForObject(
                """
                INSERT INTO recolha_manual (
                    codigo_artigo, descricao_fallback, cnt, cnt_madeira, mercadona, lidl, aldi, auchan, intermarche, observacoes, updated_at, updated_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)
                ON CONFLICT (codigo_artigo) DO UPDATE SET
                    descricao_fallback = COALESCE(NULLIF(EXCLUDED.descricao_fallback, ''), recolha_manual.descricao_fallback),
                    cnt = EXCLUDED.cnt,
                    cnt_madeira = EXCLUDED.cnt_madeira,
                    mercadona = EXCLUDED.mercadona,
                    lidl = EXCLUDED.lidl,
                    aldi = EXCLUDED.aldi,
                    auchan = EXCLUDED.auchan,
                    intermarche = EXCLUDED.intermarche,
                    observacoes = EXCLUDED.observacoes,
                    updated_at = NOW(),
                    updated_by = EXCLUDED.updated_by
                RETURNING id
                """,
                Long.class,
                codigo,
                descFallback,
                bool(body.get("cnt")),
                bool(body.get("cntMadeira")),
                bool(body.get("mercadona")),
                bool(body.get("lidl")),
                bool(body.get("aldi")),
                bool(body.get("auchan")),
                bool(body.get("intermarche")),
                strVal(body.get("observacoes")),
                user);
        return ResponseEntity.ok(fetchSingleEnriched(id, codigo));
    }

    @PutMapping("/{id}")
    @Transactional
    public ResponseEntity<?> atualizar(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        jdbc.execute(DDL_RECOLHA_MANUAL);
        String codigo = BackofficeEansController.normalizeArticleCode(body.get("codigoArtigo"));
        if (codigo.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Indique o código do artigo."));
        }
        String user = auth.getName() != null ? auth.getName() : "backoffice";
        jdbc.update(
                """
                UPDATE recolha_manual
                SET codigo_artigo = ?,
                    cnt = ?,
                    cnt_madeira = ?,
                    mercadona = ?,
                    lidl = ?,
                    aldi = ?,
                    auchan = ?,
                    intermarche = ?,
                    observacoes = ?,
                    updated_at = NOW(),
                    updated_by = ?
                WHERE id = ?
                """,
                codigo,
                bool(body.get("cnt")),
                bool(body.get("cntMadeira")),
                bool(body.get("mercadona")),
                bool(body.get("lidl")),
                bool(body.get("aldi")),
                bool(body.get("auchan")),
                bool(body.get("intermarche")),
                strVal(body.get("observacoes")),
                user,
                id);
        return ResponseEntity.ok(fetchSingleEnriched(id, codigo));
    }

    @PatchMapping("/{id}/toggle")
    @Transactional
    public ResponseEntity<?> toggleInsignia(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        jdbc.execute(DDL_RECOLHA_MANUAL);
        String campo = body == null ? "" : strVal(body.get("campo"));
        String sqlCol = switch (campo) {
            case "cnt" -> "cnt";
            case "cntMadeira", "cnt_madeira" -> "cnt_madeira";
            case "mercadona" -> "mercadona";
            case "lidl" -> "lidl";
            case "aldi" -> "aldi";
            case "auchan" -> "auchan";
            case "intermarche" -> "intermarche";
            default -> null;
        };
        if (sqlCol == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Campo inválido: " + campo));
        }
        boolean valor = bool(body.get("valor"));
        String user = auth.getName() != null ? auth.getName() : "backoffice";
        int updated = jdbc.update(
                "UPDATE recolha_manual SET " + sqlCol + " = ?, updated_at = NOW(), updated_by = ? WHERE id = ?",
                valor, user, id);
        if (updated == 0) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Registo não encontrado"));
        }
        return ResponseEntity.ok(Map.of("id", id, "campo", campo, "valor", valor, "updatedBy", user));
    }

    @DeleteMapping("/{id}")
    @Transactional
    public ResponseEntity<?> eliminar(@PathVariable Long id, Authentication auth) {
        if (!BackofficeEansController.isAdmin(auth)) return forbidden();
        jdbc.execute(DDL_RECOLHA_MANUAL);
        jdbc.update("DELETE FROM recolha_manual WHERE id = ?", id);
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
            jdbc.execute(DDL_RECOLHA_MANUAL);
            String key = body != null && body.get("key") != null ? body.get("key").toString().trim() : "";
            boolean replaceAll = body != null && bool(body.get("substituirTudo"));
            if (key.isEmpty()) {
                key = findLatestXlsx(MINIO_PREFIX);
            }
            if (key == null || key.isEmpty()) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("error", "Nenhum ficheiro .xlsx encontrado em " + MINIO_PREFIX));
            }
            byte[] bytes = storageService.readObjectBytes(key);
            String user = auth.getName() != null ? auth.getName() : "backoffice";
            int[] stats = importWorkbookBytes(bytes, user, replaceAll);

            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("status", "imported");
            resp.put("sourceKey", key);
            resp.put("lidos", stats[0]);
            resp.put("importados", stats[1]);
            return ResponseEntity.ok(resp);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao importar Recolha Manual do MinIO: " + e.getMessage()));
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
            List<Map<String, Object>> rows = listar();
            byte[] xlsxBytes;
            try (Workbook wb = new XSSFWorkbook();
                 ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
                Sheet sheet = wb.createSheet("Recolha Manual");
                Row h = sheet.createRow(0);
                String[] headers = {
                        "Codigo do  Artigo", "Descricao Artigo",
                        "MERC", "CNT", "LIDL", "ALDI", "AUCHAN", "ITM", "CNT MADEIRA"
                };
                for (int c = 0; c < headers.length; c++) {
                    h.createCell(c).setCellValue(headers[c]);
                }

                int idx = 1;
                for (Map<String, Object> r : rows) {
                    Row row = sheet.createRow(idx++);
                    row.createCell(0).setCellValue(strVal(r.get("codigoArtigo")));
                    row.createCell(1).setCellValue(strVal(r.get("descricaoArtigo")));
                    row.createCell(2).setCellValue(bool(r.get("mercadona")) ? "X" : "");
                    row.createCell(3).setCellValue(bool(r.get("cnt")) ? "X" : "");
                    row.createCell(4).setCellValue(bool(r.get("lidl")) ? "X" : "");
                    row.createCell(5).setCellValue(bool(r.get("aldi")) ? "X" : "");
                    row.createCell(6).setCellValue(bool(r.get("auchan")) ? "X" : "");
                    row.createCell(7).setCellValue(bool(r.get("intermarche")) ? "X" : "");
                    row.createCell(8).setCellValue(bool(r.get("cntMadeira")) ? "X" : "");
                }
                wb.write(baos);
                xlsxBytes = baos.toByteArray();
            }

            String ts = TS_FMT.format(Instant.now());
            String outKey = MINIO_PREFIX + ts + "_Recolha Manual_Insígnias.xlsx";
            storageService.uploadBytes(outKey, xlsxBytes, XLSX_MIME);

            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("status", "exported");
            resp.put("key", outKey);
            resp.put("totalExportados", rows.size());
            return ResponseEntity.ok(resp);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao guardar Recolha Manual no MinIO: " + e.getMessage()));
        }
    }

    int[] importWorkbookBytes(byte[] bytes, String username, boolean replaceAll) throws Exception {
        DataFormatter fmt = new DataFormatter();
        if (replaceAll) {
            jdbc.update("DELETE FROM recolha_manual");
        }
        int lidos = 0;
        int importados = 0;
        try (Workbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            Sheet sheet = wb.getSheetAt(0);
            int colCod = 0;
            int colDesc = 1;
            int colMerc = 2;
            int colCnt = 3;
            int colLidl = 4;
            int colAldi = 5;
            int colAuchan = 6;
            int colItm = 7;
            int colCntMad = -1;

            Row header = sheet.getRow(0);
            if (header != null) {
                for (int c = 0; c < header.getLastCellNum(); c++) {
                    String h = fmt.formatCellValue(header.getCell(c)).trim().toUpperCase(Locale.ROOT);
                    if (h.contains("COD")) colCod = c;
                    else if (h.contains("DESCRI")) colDesc = c;
                    else if (h.contains("MADEIRA")) colCntMad = c;
                    else if (h.equals("CNT") || h.equals("CONTINENTE")) colCnt = c;
                    else if (h.startsWith("MERC")) colMerc = c;
                    else if (h.equals("LIDL")) colLidl = c;
                    else if (h.equals("ALDI")) colAldi = c;
                    else if (h.equals("AUCHAN")) colAuchan = c;
                    else if (h.equals("ITM") || h.startsWith("INTERMARCH")) colItm = c;
                }
            }

            for (int r = 1; r <= sheet.getLastRowNum(); r++) {
                Row row = sheet.getRow(r);
                if (row == null) continue;
                String cod = BackofficeEansController.normalizeArticleCode(fmt.formatCellValue(row.getCell(colCod)));
                if (cod.isEmpty()) continue;
                lidos++;
                String desc = fmt.formatCellValue(row.getCell(colDesc)).trim();
                boolean merc = isMarkedX(fmt.formatCellValue(row.getCell(colMerc)));
                boolean cnt = isMarkedX(fmt.formatCellValue(row.getCell(colCnt)));
                boolean lidl = isMarkedX(fmt.formatCellValue(row.getCell(colLidl)));
                boolean aldi = isMarkedX(fmt.formatCellValue(row.getCell(colAldi)));
                boolean auchan = isMarkedX(fmt.formatCellValue(row.getCell(colAuchan)));
                boolean itm = isMarkedX(fmt.formatCellValue(row.getCell(colItm)));
                boolean cntMad = colCntMad >= 0 && isMarkedX(fmt.formatCellValue(row.getCell(colCntMad)));

                if (colCntMad >= 0) {
                    jdbc.update(
                            """
                            INSERT INTO recolha_manual (
                                codigo_artigo, descricao_fallback, cnt, cnt_madeira, mercadona, lidl, aldi, auchan, intermarche, updated_at, updated_by
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)
                            ON CONFLICT (codigo_artigo) DO UPDATE SET
                                descricao_fallback = COALESCE(NULLIF(EXCLUDED.descricao_fallback, ''), recolha_manual.descricao_fallback),
                                cnt = EXCLUDED.cnt,
                                cnt_madeira = EXCLUDED.cnt_madeira,
                                mercadona = EXCLUDED.mercadona,
                                lidl = EXCLUDED.lidl,
                                aldi = EXCLUDED.aldi,
                                auchan = EXCLUDED.auchan,
                                intermarche = EXCLUDED.intermarche,
                                updated_at = NOW(),
                                updated_by = EXCLUDED.updated_by
                            """,
                            cod, desc, cnt, cntMad, merc, lidl, aldi, auchan, itm, username);
                } else {
                    jdbc.update(
                            """
                            INSERT INTO recolha_manual (
                                codigo_artigo, descricao_fallback, cnt, cnt_madeira, mercadona, lidl, aldi, auchan, intermarche, updated_at, updated_by
                            ) VALUES (?, ?, ?, FALSE, ?, ?, ?, ?, ?, NOW(), ?)
                            ON CONFLICT (codigo_artigo) DO UPDATE SET
                                descricao_fallback = COALESCE(NULLIF(EXCLUDED.descricao_fallback, ''), recolha_manual.descricao_fallback),
                                cnt = EXCLUDED.cnt,
                                mercadona = EXCLUDED.mercadona,
                                lidl = EXCLUDED.lidl,
                                aldi = EXCLUDED.aldi,
                                auchan = EXCLUDED.auchan,
                                intermarche = EXCLUDED.intermarche,
                                updated_at = NOW(),
                                updated_by = EXCLUDED.updated_by
                            """,
                            cod, desc, cnt, merc, lidl, aldi, auchan, itm, username);
                }
                importados++;
            }
        }
        return new int[]{lidos, importados};
    }

    static boolean isMarkedX(String raw) {
        if (raw == null) return false;
        String s = raw.trim().toUpperCase(Locale.ROOT);
        return s.equals("X") || s.equals("1") || s.equals("SIM") || s.equals("S") || s.equals("TRUE");
    }

    private Map<String, Object> fetchSingleEnriched(Long id, String codigo) {
        List<Map<String, Object>> all = listar();
        for (Map<String, Object> r : all) {
            if (Objects.equals(String.valueOf(r.get("id")), String.valueOf(id))
                    || codigo.equals(r.get("codigoArtigo"))) {
                return r;
            }
        }
        return Map.of("id", id, "codigoArtigo", codigo);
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

    private static boolean canWrite(Authentication auth) {
        return BackofficeEansController.canWrite(auth);
    }
}
