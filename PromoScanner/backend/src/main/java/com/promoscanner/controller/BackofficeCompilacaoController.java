package com.promoscanner.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.promoscanner.dto.DriveEntryDTO;
import com.promoscanner.dto.DriveListResponseDTO;
import com.promoscanner.service.MinioStorageService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.Normalizer;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Compilação semanal, controlo de erros, mapeamento com ficheiro Pingo Doce
 * (pasta "Recolhas Preço Pingo Doce/") e geração de XLSX no Portal de Backoffice.
 */
@RestController
@RequestMapping("/api/backoffice/compilar")
@CrossOrigin(origins = "*")
public class BackofficeCompilacaoController {

    public static final String CLIENT_FOLDER = "Recolhas Preço Pingo Doce/";
    private static final String CLIENT_FOLDER_ALT = "Recolha Precos Pingo Doce/";
    public static final String HISTORY_PREFIX = "Relatorios-Oficiais/historico/";
    public static final String BACKUPS_PREFIX = "Relatorios-Oficiais/backups/";
    public static final String COMPILED_PREFIX = "Relatorios-Oficiais/compilados/";
    public static final String OFFICIAL_PREFIX = "Relatorios-Oficiais/";
    private static final String DEFAULT_SCRIPT_PATH = "/app/compilar_portal.py";
    private static final DateTimeFormatter BACKUP_TS_FMT =
            DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss").withZone(ZoneOffset.UTC);

    private final JdbcTemplate jdbc;
    private final MinioStorageService storageService;
    private final ObjectMapper objectMapper;
    private final String scriptPath;

    private final Map<String, RefCacheEntry> refCache = new ConcurrentHashMap<>();
    private final Map<String, ClientCacheEntry> clientCache = new ConcurrentHashMap<>();

    public record RefPrice(double pvpPrat, double pvpConv) {}
    public record HistFallback(String umv, String tipoMarca, List<Double> prices) {}
    public record RefCacheEntry(
            String refKey,
            String signature,
            Map<String, RefPrice> byStore,
            Map<String, RefPrice> byIns,
            Map<String, List<Double>> histByKey,
            Map<String, HistFallback> histByCodIns,
            long loadedAtMs
    ) {
        public RefCacheEntry(
                String refKey,
                String signature,
                Map<String, RefPrice> byStore,
                Map<String, RefPrice> byIns,
                long loadedAtMs
        ) {
            this(refKey, signature, byStore, byIns, Map.of(), Map.of(), loadedAtMs);
        }
    }

    public record ClientCacheEntry(
            String clientKey,
            String signature,
            Map<String, Map<String, Object>> artigos,
            int totalRecolhasExternas,
            long loadedAtMs
    ) {}

    @Autowired
    public BackofficeCompilacaoController(
            JdbcTemplate jdbc,
            MinioStorageService storageService,
            ObjectMapper objectMapper) {
        this(jdbc, storageService, objectMapper, DEFAULT_SCRIPT_PATH);
    }

    BackofficeCompilacaoController(
            JdbcTemplate jdbc,
            MinioStorageService storageService,
            ObjectMapper objectMapper,
            String scriptPath) {
        this.jdbc = jdbc;
        this.storageService = storageService;
        this.objectMapper = objectMapper;
        this.scriptPath = scriptPath;
        ensureAuditTable();
    }

    private void ensureAuditTable() {
        try {
            jdbc.execute("""
                CREATE TABLE IF NOT EXISTS cabaz_recolha_audit (
                    id BIGSERIAL PRIMARY KEY,
                    recolha_id BIGINT NOT NULL,
                    semana VARCHAR(20),
                    codigo_artigo VARCHAR(50),
                    insignia VARCHAR(100),
                    loja VARCHAR(150),
                    acao VARCHAR(20) NOT NULL,
                    editado_por VARCHAR(150) NOT NULL,
                    editado_em TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                    valores_anteriores TEXT,
                    valores_novos TEXT
                )
            """);
        } catch (Exception ignored) {
            // Não bloqueia arranque se a BD estiver indisponível
        }
    }

    static double roundHalfUp2(double val) {
        return BigDecimal.valueOf(val).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }

    private static Double toDouble(Object o) {
        if (o == null) return null;
        if (o instanceof Number n) return n.doubleValue();
        try {
            String s = o.toString().trim().replace(",", ".");
            return s.isEmpty() ? null : Double.parseDouble(s);
        } catch (Exception e) {
            return null;
        }
    }

    private static String str(Object o) {
        return o == null ? "" : o.toString().trim();
    }

    private static boolean toBool(Object o) {
        if (o == null) return false;
        if (o instanceof Boolean b) return b;
        if (o instanceof Number n) return n.intValue() != 0;
        String s = o.toString().trim().toLowerCase(Locale.ROOT);
        return s.equals("true") || s.equals("t") || s.equals("1") || s.equals("sim") || s.equals("s") || s.equals("yes");
    }

    static String normToken(Object o) {
        if (o == null) return "";
        String nfd = Normalizer.normalize(o.toString(), Normalizer.Form.NFKD);
        StringBuilder sb = new StringBuilder(nfd.length());
        for (int i = 0; i < nfd.length(); i++) {
            char c = nfd.charAt(i);
            if (Character.getType(c) != Character.NON_SPACING_MARK) {
                sb.append(c);
            }
        }
        return sb.toString().trim().toUpperCase(Locale.ROOT);
    }

    static String normUmv(Object o) {
        String t = normToken(o);
        if (t.isEmpty()) return "UN";
        return switch (t) {
            case "LT", "LITRO", "LITROS" -> "L";
            case "GR", "GRAMA", "GRAMAS" -> "G";
            case "UNID", "UNIDADE", "UNIDADES" -> "UN";
            default -> t;
        };
    }

    static String canonInsignia(Object o) {
        String t = normToken(o);
        if (t.isEmpty()) return "";
        if (t.contains("MADEIRA")) return "CONTINENTE MADEIRA";
        if (t.equals("CONTINENTE") || t.equals("CNT") || t.equals("CNT BOM DIA") || t.equals("CNT MODELO") || t.startsWith("CNT ")) {
            return "CONTINENTE";
        }
        if (t.contains("INTERMARCH") || t.equals("ITM")) return "INTERMARCHE";
        if (t.contains("MERCAD") || t.equals("MCD")) return "MERCADONA";
        if (t.contains("PINGO DOCE") || t.equals("PD")) return "PD";
        return t;
    }

    private static Double round4(double val) {
        return BigDecimal.valueOf(val).setScale(4, RoundingMode.HALF_UP).doubleValue();
    }

    private static String fmt2(double val) {
        return String.format(Locale.ROOT, "%.2f", val);
    }

    private static String fmt4(double val) {
        return String.format(Locale.ROOT, "%.4f", val);
    }

    private static Double computeMedian(List<Double> values) {
        List<Double> valid = new ArrayList<>();
        if (values != null) {
            for (Double d : values) {
                if (d != null && d > 0.02) {
                    valid.add(d);
                }
            }
        }
        if (valid.isEmpty()) return null;
        Collections.sort(valid);
        int n = valid.size();
        if (n % 2 == 1) {
            return roundHalfUp2(valid.get(n / 2));
        }
        return roundHalfUp2((valid.get(n / 2 - 1) + valid.get(n / 2)) / 2.0);
    }

    private static String packMultiplierHint(double actualPrice, double refPrice) {
        if (actualPrice <= 0 || refPrice <= 0) return null;
        int[] packs = {2, 3, 4, 6, 8, 10, 12, 24};
        for (int m : packs) {
            double errMult = Math.abs((actualPrice * m) - refPrice) / refPrice;
            if (errMult <= 0.12) {
                return "unidade recolhida vs. pack de " + m + " (×" + m + ")";
            }
            double errDiv = Math.abs((actualPrice / m) - refPrice) / refPrice;
            if (errDiv <= 0.12) {
                return "pack de " + m + " recolhido vs. unidade (÷" + m + ")";
            }
        }
        return null;
    }

    private static String normCode(Object o) {
        String s = str(o);
        if (s.endsWith(".0") && s.substring(0, s.length() - 2).chars().allMatch(Character::isDigit)) {
            return s.substring(0, s.length() - 2);
        }
        return s;
    }

    static String previousSemana(String semana) {
        if (semana == null || semana.length() < 6) return "";
        try {
            int year = Integer.parseInt(semana.substring(0, 4));
            int week = Integer.parseInt(semana.substring(4, 6));
            if (week > 1) {
                return String.format("%04d%02d", year, week - 1);
            }
            return String.format("%04d52", year - 1);
        } catch (Exception e) {
            return "";
        }
    }

    static String stepBackSemana(String semana, int steps) {
        String cur = semana;
        for (int i = 0; i < steps; i++) {
            cur = previousSemana(cur);
            if (cur.isEmpty()) return "";
        }
        return cur;
    }

    private static String weekNum(String semana) {
        if (semana == null || semana.length() < 2) return "";
        return semana.substring(semana.length() - 2);
    }

    static String officialRelatorioFilename(String semana) {
        String wNum = weekNum(semana);
        String year = (semana != null && semana.length() >= 4) ? semana.substring(0, 4) : "2026";
        return "RELATORIO_semana" + wNum + "_" + year + "_mudança.xlsx";
    }

    static String officialRelatorioObjectKey(String semana) {
        return HISTORY_PREFIX + officialRelatorioFilename(semana);
    }

    static boolean matchesSemanaFilename(String fileName, String semana) {
        if (fileName == null || semana == null || semana.length() < 6) return false;
        String w = weekNum(semana);
        int wInt;
        try {
            wInt = Integer.parseInt(w);
        } catch (NumberFormatException e) {
            return false;
        }
        String regex = "(?i).*(?:^|[^0-9])(?:"
                + Pattern.quote(semana)
                + "|w0*" + wInt
                + "|semana[\\s_-]*0*" + wInt
                + ")(?:[^0-9]|$).*";
        return fileName.matches(regex);
    }

    public List<DriveEntryDTO> listClientFilesInternal() {
        List<DriveEntryDTO> all = new ArrayList<>();
        for (String folder : List.of(CLIENT_FOLDER, CLIENT_FOLDER_ALT)) {
            try {
                DriveListResponseDTO resp = storageService.listObjects(folder);
                if (resp != null && resp.getFiles() != null) {
                    for (DriveEntryDTO f : resp.getFiles()) {
                        if (f.getName() != null
                                && f.getName().toLowerCase(Locale.ROOT).endsWith(".xlsx")
                                && !f.getName().startsWith("~$")) {
                            all.add(f);
                        }
                    }
                }
            } catch (Exception ignored) {
                // Pasta alternativa pode não existir
            }
        }
        all.sort((a, b) -> {
            String la = a.getLastModified() == null ? "" : a.getLastModified();
            String lb = b.getLastModified() == null ? "" : b.getLastModified();
            int cmp = lb.compareTo(la);
            return cmp != 0 ? cmp : str(b.getName()).compareToIgnoreCase(str(a.getName()));
        });
        return all;
    }

    private String resolveClientKey(String semana, String requestedClientKey) {
        if (requestedClientKey != null && !requestedClientKey.isBlank()) {
            if ("NONE".equalsIgnoreCase(requestedClientKey.trim())) {
                return "";
            }
            if (!"AUTO".equalsIgnoreCase(requestedClientKey.trim())) {
                return requestedClientKey.trim();
            }
        }
        List<DriveEntryDTO> files = listClientFilesInternal();
        for (DriveEntryDTO f : files) {
            if (matchesSemanaFilename(f.getName(), semana)) {
                return f.getKey();
            }
        }
        return "";
    }

    private String findExistingReportKeyForWeek(String sem) {
        if (sem == null || sem.length() < 6) return "";
        String w = weekNum(sem);
        String y = sem.substring(0, 4);
        List<String> candidates = List.of(
                HISTORY_PREFIX + "RELATORIO_semana" + w + "_" + y + "_mudança.xlsx",
                OFFICIAL_PREFIX + "RELATORIO_semana" + w + "_" + y + "_compilado.xlsx",
                OFFICIAL_PREFIX + "RELATORIO_" + sem + "_3abas.xlsx",
                COMPILED_PREFIX + "W" + w + " " + y + " Dados Shopping.xlsx"
        );
        for (String c : candidates) {
            try {
                if (storageService.statObjectOrNull(c) != null) {
                    return c;
                }
            } catch (Exception ignored) {
            }
        }
        return "";
    }

    private String runPythonCommand(List<String> args, int timeoutMinutes) throws Exception {
        List<String> cmd = new ArrayList<>();
        cmd.add("python3");
        cmd.add(scriptPath);
        cmd.addAll(args);

        ProcessBuilder pb = new ProcessBuilder(cmd);
        Process proc = pb.start();
        byte[] stdoutBytes = proc.getInputStream().readAllBytes();
        byte[] stderrBytes = proc.getErrorStream().readAllBytes();
        boolean finished = proc.waitFor(timeoutMinutes, TimeUnit.MINUTES);
        if (!finished) {
            proc.destroyForcibly();
            throw new IllegalStateException("Timeout ao executar processamento Python de compilação.");
        }
        if (proc.exitValue() != 0) {
            String err = new String(stderrBytes, StandardCharsets.UTF_8).trim();
            String out = new String(stdoutBytes, StandardCharsets.UTF_8).trim();
            throw new IllegalStateException("Erro no motor Python (exit " + proc.exitValue() + "): "
                    + (!err.isEmpty() ? err : out));
        }
        return new String(stdoutBytes, StandardCharsets.UTF_8);
    }

    static final int HIST_WEEKS = 7;

    private RefCacheEntry loadRefForPreviousWeek(String semana) {
        String prev = previousSemana(semana);
        if (prev.isEmpty()) {
            return new RefCacheEntry("", "", Map.of(), Map.of(), System.currentTimeMillis());
        }

        List<String> keysBySlot = new ArrayList<>(HIST_WEEKS);
        StringBuilder sigBuilder = new StringBuilder();
        String primaryKey = "";
        for (int step = HIST_WEEKS; step >= 1; step--) {
            String hSem = stepBackSemana(semana, step);
            String k = hSem.isEmpty() ? "" : findExistingReportKeyForWeek(hSem);
            keysBySlot.add(k);
            if (!k.isEmpty()) {
                primaryKey = k;
                DriveEntryDTO st = null;
                try {
                    st = storageService.statObjectOrNull(k);
                } catch (Exception ignored) {
                }
                sigBuilder.append(step).append(':').append(k).append('|')
                        .append(st != null ? (st.getSize() + "|" + st.getLastModified()) : "nostat")
                        .append(';');
            } else {
                sigBuilder.append(step).append(":-; ");
            }
        }
        if (primaryKey.isEmpty()) {
            return new RefCacheEntry("", "", Map.of(), Map.of(), System.currentTimeMillis());
        }

        String cacheKey = "HIST7:" + semana;
        String sig = sigBuilder.toString();
        RefCacheEntry cached = refCache.get(cacheKey);
        if (cached != null && sig.equals(cached.signature())) {
            return cached;
        }

        Map<String, RefPrice> byStore = new HashMap<>();
        Map<String, RefPrice> byIns = new HashMap<>();
        Map<String, List<Double>> histByKey = new HashMap<>();
        Map<String, HistFallback> histByCodIns = new HashMap<>();
        List<Path> tmpFiles = new ArrayList<>();
        try {
            List<String> pyArgs = new ArrayList<>(HIST_WEEKS + 1);
            pyArgs.add("extract-ref");
            for (String k : keysBySlot) {
                if (k != null && !k.isEmpty()) {
                    byte[] bytes = storageService.readObjectBytes(k);
                    Path t = Files.createTempFile("ref_hist_", ".xlsx");
                    tmpFiles.add(t);
                    Files.write(t, bytes);
                    pyArgs.add(t.toAbsolutePath().toString());
                } else {
                    pyArgs.add("-");
                }
            }
            String jsonOut = runPythonCommand(pyArgs, 4);
            Map<String, Object> parsed = objectMapper.readValue(
                    jsonOut, new TypeReference<>() {});
            Object bsObj = parsed.get("byStore");
            if (bsObj instanceof Map<?, ?> bs) {
                for (var e : bs.entrySet()) {
                    if (e.getValue() instanceof List<?> pair && pair.size() >= 2
                            && pair.get(0) instanceof Number n0 && pair.get(1) instanceof Number n1) {
                        byStore.put(String.valueOf(e.getKey()), new RefPrice(n0.doubleValue(), n1.doubleValue()));
                    }
                }
            }
            Object biObj = parsed.get("byIns");
            if (biObj instanceof Map<?, ?> bi) {
                for (var e : bi.entrySet()) {
                    if (e.getValue() instanceof List<?> pair && pair.size() >= 2
                            && pair.get(0) instanceof Number n0 && pair.get(1) instanceof Number n1) {
                        byIns.put(String.valueOf(e.getKey()), new RefPrice(n0.doubleValue(), n1.doubleValue()));
                    }
                }
            }
            Object hkObj = parsed.get("histByKey");
            if (hkObj instanceof Map<?, ?> hk) {
                for (var e : hk.entrySet()) {
                    if (e.getValue() instanceof List<?> rawList) {
                        List<Double> series = new ArrayList<>(rawList.size());
                        for (Object item : rawList) {
                            series.add(item instanceof Number num ? roundHalfUp2(num.doubleValue()) : null);
                        }
                        histByKey.put(String.valueOf(e.getKey()), series);
                    }
                }
            }
            Object hciObj = parsed.get("histByCodIns");
            if (hciObj instanceof Map<?, ?> hci) {
                for (var e : hci.entrySet()) {
                    if (e.getValue() instanceof Map<?, ?> fbMap) {
                        String fbUmv = str(fbMap.get("umv"));
                        String fbTipo = str(fbMap.get("tipoMarca"));
                        List<Double> series = new ArrayList<>();
                        if (fbMap.get("prices") instanceof List<?> rawList) {
                            for (Object item : rawList) {
                                series.add(item instanceof Number num ? roundHalfUp2(num.doubleValue()) : null);
                            }
                        }
                        histByCodIns.put(String.valueOf(e.getKey()), new HistFallback(fbUmv, fbTipo, series));
                    }
                }
            }
        } catch (Exception e) {
            return new RefCacheEntry("", "", Map.of(), Map.of(), Map.of(), Map.of(), System.currentTimeMillis());
        } finally {
            for (Path t : tmpFiles) {
                try { Files.deleteIfExists(t); } catch (Exception ignored) {}
            }
        }

        RefCacheEntry entry = new RefCacheEntry(primaryKey, sig, byStore, byIns, histByKey, histByCodIns, System.currentTimeMillis());
        refCache.put(cacheKey, entry);
        return entry;
    }

    @SuppressWarnings("unchecked")
    private ClientCacheEntry loadClientFile(String clientKey) throws Exception {
        if (clientKey == null || clientKey.isBlank()) {
            return null;
        }
        DriveEntryDTO stat = storageService.statObjectOrNull(clientKey);
        if (stat == null) {
            throw new IllegalArgumentException("Ficheiro da cliente não encontrado no Drive: " + clientKey);
        }
        String sig = stat.getSize() + "|" + stat.getLastModified();
        ClientCacheEntry cached = clientCache.get(clientKey);
        if (cached != null && sig.equals(cached.signature())) {
            return cached;
        }

        Path tmp = Files.createTempFile("client_pd_", ".xlsx");
        try {
            Files.write(tmp, storageService.readObjectBytes(clientKey));
            String jsonOut = runPythonCommand(List.of("parse-client", tmp.toAbsolutePath().toString()), 3);
            Map<String, Object> parsed = objectMapper.readValue(jsonOut, new TypeReference<>() {});
            Map<String, Map<String, Object>> artigos = (Map<String, Map<String, Object>>)
                    parsed.getOrDefault("artigos", Map.of());
            int totalExt = parsed.get("totalRecolhasExternas") instanceof Number n ? n.intValue() : 0;
            ClientCacheEntry entry = new ClientCacheEntry(clientKey, sig, artigos, totalExt, System.currentTimeMillis());
            clientCache.put(clientKey, entry);
            return entry;
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    List<Map<String, Object>> fetchRecolhasSemana(String semana) {
        String sql = """
            WITH cs AS (
                SELECT DISTINCT ON (codigo_artigo)
                       codigo_artigo,
                       descricao_artigo,
                       umv,
                       tipo_marca,
                       quantidade_liquida,
                       nome_director,
                       nome_category_manager,
                       codigo_area,
                       descricao_area,
                       codigo_divisao,
                       descricao_divisao,
                       codigo_familia,
                       descricao_familia,
                       codigo_categoria,
                       descricao_categoria,
                       codigo_sub_categoria,
                       descricao_sub_categoria,
                       descricao_cabaz
                FROM cabaz_semanal
                WHERE semana = ?
                ORDER BY codigo_artigo, id
            )
            SELECT r.id,
                   r.semana,
                   r.data_recolha,
                   r.dia_recolha,
                   r.codigo_artigo,
                   COALESCE(cs.descricao_artigo, '') AS descricao_artigo,
                   COALESCE(NULLIF(cs.umv, ''), NULLIF(r.umv, ''), 'UN') AS umv,
                   COALESCE(NULLIF(cs.tipo_marca, ''), NULLIF(r.tipo_marca, ''), '') AS tipo_marca,
                   COALESCE(cs.quantidade_liquida, '') AS cs_qtd_pd,
                   COALESCE(cs.descricao_categoria, '') AS categoria,
                   cs.nome_director,
                   cs.nome_category_manager,
                   cs.codigo_area,
                   cs.descricao_area,
                   cs.codigo_divisao,
                   cs.descricao_divisao,
                   cs.codigo_familia,
                   cs.descricao_familia,
                   cs.codigo_categoria,
                   cs.descricao_categoria,
                   cs.codigo_sub_categoria,
                   cs.descricao_sub_categoria,
                   COALESCE(cs.descricao_cabaz, '') AS descricao_cabaz,
                   COALESCE(l.insignia, '') AS insignia,
                   COALESCE(l.loja, '') AS loja,
                   COALESCE(u.username, 'shopper') AS shopper,
                   r.preco_regular,
                   r.preco_promocao,
                   r.preco_convertido,
                   r.preco_promo_convertido,
                   r.tem_promocao,
                   r.sem_etiqueta,
                   COALESCE(r.peso_variavel, false) AS peso_variavel,
                   COALESCE(r.conteudo_liquido, '') AS conteudo_liquido,
                   r.pack,
                   r.observacoes,
                   ac.ac_id,
                   ac.fator_conversao,
                   COALESCE(ac.ac_qtd_conc, '') AS ac_qtd_conc,
                   COALESCE(ac.ac_qtd_pd, '') AS ac_qtd_pd,
                   COALESCE(ac.peso_variavel_permitido, false) AS peso_variavel_permitido,
                   COALESCE(ac.descricao_artigo_concorrente, '') AS desc_conc
            FROM cabaz_recolha r
            LEFT JOIN lojas_insignias l ON l.id = r.loja_insignia_id
            LEFT JOIN users u ON u.id = r.user_id
            INNER JOIN cs ON cs.codigo_artigo = r.codigo_artigo
            LEFT JOIN LATERAL (
                SELECT (ARRAY_AGG(ac0.id ORDER BY ac0.id DESC))[1] AS ac_id,
                       (ARRAY_AGG(ac0.fator_conversao ORDER BY CASE WHEN TRIM(COALESCE(ac0.quantidade_liquida, '')) = TRIM(COALESCE(r.conteudo_liquido, '')) THEN 0 ELSE 1 END, ac0.id DESC))[1] AS fator_conversao,
                       (ARRAY_AGG(ac0.quantidade_liquida ORDER BY CASE WHEN TRIM(COALESCE(ac0.quantidade_liquida, '')) = TRIM(COALESCE(r.conteudo_liquido, '')) THEN 0 ELSE 1 END, ac0.id DESC))[1] AS ac_qtd_conc,
                       (ARRAY_AGG(ac0.quantidade_liquida_pd ORDER BY ac0.id DESC))[1] AS ac_qtd_pd,
                       BOOL_OR(COALESCE(ac0.peso_variavel_permitido, false)) AS peso_variavel_permitido,
                       STRING_AGG(DISTINCT TRIM(ac0.descricao_artigo_concorrente), ' / ') FILTER (WHERE ac0.descricao_artigo_concorrente IS NOT NULL AND TRIM(ac0.descricao_artigo_concorrente) <> '') AS descricao_artigo_concorrente
                FROM artigos_concorrencia ac0
                WHERE ac0.codigo_artigo = r.codigo_artigo
                  AND (
                      LOWER(TRIM(ac0.insignia)) = LOWER(TRIM(l.insignia))
                      OR (
                          UPPER(TRIM(COALESCE(l.insignia, ''))) IN ('CONTINENTE', 'CNT BOM DIA', 'CNT MODELO')
                          AND UPPER(TRIM(ac0.insignia)) IN ('CONTINENTE', 'CNT BOM DIA', 'CNT MODELO')
                      )
                  )
            ) ac ON TRUE
            WHERE r.semana = ?
            ORDER BY l.insignia ASC, l.loja ASC, r.codigo_artigo ASC
        """;
        return jdbc.queryForList(sql, semana, semana);
    }

    private record DbHistResult(
            Map<String, Double[]> byKey,
            Map<String, Double[]> byCodIns,
            Map<String, Double[]> pratByKey,
            Map<String, Double[]> pratByCodIns
    ) {}

    private DbHistResult fetchDbHistorico4Semanas(List<String> histSemanas) {
        if (histSemanas == null || histSemanas.isEmpty()) {
            return new DbHistResult(Map.of(), Map.of(), Map.of(), Map.of());
        }
        int nSlots = histSemanas.size();
        List<String> validSems = histSemanas.stream().filter(s -> s != null && !s.isBlank()).toList();
        if (validSems.isEmpty()) {
            return new DbHistResult(Map.of(), Map.of(), Map.of(), Map.of());
        }
        Map<String, Integer> semPos = new HashMap<>();
        for (int i = 0; i < nSlots; i++) {
            if (histSemanas.get(i) != null && !histSemanas.get(i).isBlank()) {
                semPos.put(histSemanas.get(i), i);
            }
        }
        Map<String, Double[]> byKey = new HashMap<>();
        Map<String, Double[]> byCodIns = new HashMap<>();
        Map<String, Double[]> pratByKey = new HashMap<>();
        Map<String, Double[]> pratByCodIns = new HashMap<>();
        try {
            String placeholders = String.join(", ", Collections.nCopies(nSlots, "?"));
            String sql = """
                WITH cs_hist AS (
                    SELECT DISTINCT ON (semana, codigo_artigo)
                           semana,
                           codigo_artigo,
                           umv,
                           tipo_marca
                    FROM cabaz_semanal
                    WHERE semana IN (""" + placeholders + """
                    )
                    ORDER BY semana, codigo_artigo, id DESC
                )
                SELECT r.semana,
                       r.codigo_artigo,
                       COALESCE(NULLIF(cs.umv, ''), NULLIF(cs_hist.umv, ''), NULLIF(r.umv, ''), 'UN') AS umv,
                       COALESCE(NULLIF(cs.tipo_marca, ''), NULLIF(cs_hist.tipo_marca, ''), NULLIF(r.tipo_marca, ''), '') AS tipo_marca,
                       COALESCE(l.insignia, '') AS insignia,
                       MIN(CASE
                             WHEN r.preco_promo_convertido IS NOT NULL AND r.preco_promo_convertido > 0
                                  AND (r.preco_convertido IS NULL OR r.preco_convertido <= 0 OR r.preco_promo_convertido < r.preco_convertido)
                             THEN r.preco_promo_convertido
                             WHEN r.preco_convertido IS NOT NULL AND r.preco_convertido > 0
                             THEN r.preco_convertido
                             WHEN r.preco_promocao IS NOT NULL AND r.preco_promocao > 0
                                  AND (r.preco_regular IS NULL OR r.preco_regular <= 0 OR r.preco_promocao < r.preco_regular)
                             THEN r.preco_promocao
                             ELSE r.preco_regular
                           END) AS min_pvp_conv,
                       MIN(CASE
                             WHEN r.preco_promocao IS NOT NULL AND r.preco_promocao > 0
                                  AND (r.preco_regular IS NULL OR r.preco_regular <= 0 OR r.preco_promocao < r.preco_regular)
                             THEN r.preco_promocao
                             WHEN r.preco_regular IS NOT NULL AND r.preco_regular > 0
                             THEN r.preco_regular
                             ELSE r.preco_promocao
                           END) AS min_pvp_prat
                FROM cabaz_recolha r
                LEFT JOIN lojas_insignias l ON l.id = r.loja_insignia_id
                LEFT JOIN cabaz_semanal cs ON cs.id = r.cabaz_semanal_id
                                          AND TRIM(COALESCE(cs.codigo_artigo, '')) = TRIM(COALESCE(r.codigo_artigo, ''))
                LEFT JOIN cs_hist ON cs_hist.semana = r.semana AND cs_hist.codigo_artigo = r.codigo_artigo
                WHERE r.semana IN (""" + placeholders + """
                  )
                  AND COALESCE(r.preco_regular, r.preco_promocao, 0) > 0
                GROUP BY r.semana, r.codigo_artigo,
                         COALESCE(NULLIF(cs.umv, ''), NULLIF(cs_hist.umv, ''), NULLIF(r.umv, ''), 'UN'),
                         COALESCE(NULLIF(cs.tipo_marca, ''), NULLIF(cs_hist.tipo_marca, ''), NULLIF(r.tipo_marca, ''), ''),
                         COALESCE(l.insignia, '')
            """;
            Object[] params = new Object[nSlots * 2];
            for (int i = 0; i < nSlots; i++) {
                params[i] = histSemanas.get(i);
                params[nSlots + i] = histSemanas.get(i);
            }
            List<Map<String, Object>> hRows = jdbc.queryForList(sql, params);
            if (hRows != null) {
                for (Map<String, Object> hr : hRows) {
                    String sem = str(hr.get("semana"));
                    Integer idx = semPos.get(sem);
                    if (idx == null) continue;
                    String cod = normCode(hr.get("codigo_artigo"));
                    Double minVal = toDouble(hr.get("min_pvp_conv"));
                    Double minPrat = toDouble(hr.get("min_pvp_prat"));
                    if (cod.isEmpty()) continue;
                    String nUmv = normUmv(hr.get("umv"));
                    String nTipo = normToken(hr.get("tipo_marca"));
                    String cIns = canonInsignia(hr.get("insignia"));
                    if (cIns.isEmpty()) continue;

                    String fk = cod + "|" + nUmv + "|" + nTipo + "|" + cIns;
                    String ck = cod + "|" + cIns;
                    if (minVal != null && minVal > 0.02) {
                        double rounded = roundHalfUp2(minVal);
                        Double[] arr = byKey.computeIfAbsent(fk, k -> new Double[nSlots]);
                        if (arr[idx] == null || rounded < arr[idx]) {
                            arr[idx] = rounded;
                        }
                        Double[] arr2 = byCodIns.computeIfAbsent(ck, k -> new Double[nSlots]);
                        if (arr2[idx] == null || rounded < arr2[idx]) {
                            arr2[idx] = rounded;
                        }
                    }
                    if (minPrat != null && minPrat > 0.02) {
                        double roundedPrat = roundHalfUp2(minPrat);
                        Double[] pArr = pratByKey.computeIfAbsent(fk, k -> new Double[nSlots]);
                        if (pArr[idx] == null || roundedPrat < pArr[idx]) {
                            pArr[idx] = roundedPrat;
                        }
                        Double[] pArr2 = pratByCodIns.computeIfAbsent(ck, k -> new Double[nSlots]);
                        if (pArr2[idx] == null || roundedPrat < pArr2[idx]) {
                            pArr2[idx] = roundedPrat;
                        }
                    }
                }
            }
        } catch (Exception ignored) {
            // Não falha a análise caso a query de histórico devolva vazio/mock
        }
        return new DbHistResult(byKey, byCodIns, pratByKey, pratByCodIns);
    }

    private List<Double> resolveDbPratSeries(
            String cod,
            String umv,
            String tipoMarca,
            String ins,
            DbHistResult dbHist) {
        List<Double> out = new ArrayList<>(HIST_WEEKS);
        if (dbHist == null) {
            return new ArrayList<>(Collections.nCopies(HIST_WEEKS, null));
        }
        String nUmv = normUmv(umv);
        String nTipo = normToken(tipoMarca);
        String cIns = canonInsignia(ins);
        String fullKey = cod + "|" + nUmv + "|" + nTipo + "|" + cIns;
        Double[] arr = dbHist.pratByKey() != null ? dbHist.pratByKey().get(fullKey) : null;
        if (arr == null && !cIns.isEmpty() && dbHist.pratByCodIns() != null) {
            arr = dbHist.pratByCodIns().get(cod + "|" + cIns);
        }
        if (arr == null) {
            return new ArrayList<>(Collections.nCopies(HIST_WEEKS, null));
        }
        Collections.addAll(out, arr);
        return out;
    }

    private static Double lastValidPrice(List<Double> series) {
        if (series == null) return null;
        for (int i = series.size() - 1; i >= 0; i--) {
            Double v = series.get(i);
            if (v != null && v > 0.02) {
                return roundHalfUp2(v);
            }
        }
        return null;
    }

    private static boolean sameHistoricalPrice(double actual, double historical) {
        return actual > 0.02 && historical > 0.02
                && Math.abs(actual - historical) <= Math.max(0.02, historical * 0.015);
    }

    static boolean matchesAnyRecentHistoricalPrice(double actual, List<Double> histSeries) {
        if (histSeries == null || actual <= 0.02) return false;
        for (Double h : histSeries) {
            if (h != null && sameHistoricalPrice(actual, h)) {
                return true;
            }
        }
        return false;
    }

    private static boolean isPdIndexHealthyOrImproved(Double pdPrat, double targetConv, double badConv) {
        if (pdPrat == null || pdPrat <= 0.05 || targetConv <= 0 || badConv <= 0) {
            return true;
        }
        double targetIdx = pdPrat / targetConv;
        double badIdx = pdPrat / badConv;
        if (badIdx >= 0.80 && badIdx <= 1.25 && (targetIdx <= 0.60 || targetIdx >= 2.00)) {
            return false;
        }
        return (targetIdx > 0.55 && targetIdx < 1.95)
                || Math.abs(Math.log(targetIdx)) < Math.abs(Math.log(badIdx));
    }

    private record ValidacaoInfo(String por, String em) {}

    private record AuditSets(
            Set<Long> manualEditedIds,
            Set<Long> autoCorrectedIds,
            Map<Long, ValidacaoInfo> validatedMap
    ) {}

    private AuditSets fetchAuditRecolhaSets(String semana) {
        if (semana == null || semana.isBlank()) return new AuditSets(Set.of(), Set.of(), Map.of());
        Set<Long> manual = new HashSet<>();
        Set<Long> auto = new HashSet<>();
        Map<Long, ValidacaoInfo> validated = new HashMap<>();
        try {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT recolha_id, acao, editado_por, TO_CHAR(editado_em, 'YYYY-MM-DD HH24:MI') AS editado_em_fmt "
                            + "FROM cabaz_recolha_audit WHERE semana = ? AND acao IN ('EDITAR', 'AUTO_CONVERSAO', 'VALIDAR', 'DESVALIDAR') ORDER BY id ASC",
                    semana
            );
            if (rows != null) {
                for (Map<String, Object> row : rows) {
                    Object idObj = row.get("recolha_id");
                    if (!(idObj instanceof Number num)) continue;
                    long rid = num.longValue();
                    String acao = str(row.get("acao"));
                    if ("EDITAR".equalsIgnoreCase(acao)) {
                        manual.add(rid);
                        auto.remove(rid);
                    } else if ("AUTO_CONVERSAO".equalsIgnoreCase(acao) && !manual.contains(rid)) {
                        auto.add(rid);
                    } else if ("VALIDAR".equalsIgnoreCase(acao)) {
                        validated.put(rid, new ValidacaoInfo(str(row.get("editado_por")), str(row.get("editado_em_fmt"))));
                    } else if ("DESVALIDAR".equalsIgnoreCase(acao)) {
                        validated.remove(rid);
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return new AuditSets(manual, auto, validated);
    }

    private List<Double> resolveHistorySeries(
            String cod,
            String umv,
            String tipoMarca,
            String ins,
            RefCacheEntry ref,
            DbHistResult dbHist,
            String[] chaveNotaOut) {

        String nUmv = normUmv(umv);
        String nTipo = normToken(tipoMarca);
        String cIns = canonInsignia(ins);
        String fullKey = cod + "|" + nUmv + "|" + nTipo + "|" + cIns;

        boolean hasOfficialHistory = ref != null && ref.histByKey() != null && !ref.histByKey().isEmpty();

        Double[] merged = new Double[HIST_WEEKS];
        if (ref != null && ref.histByKey() != null) {
            List<Double> refSeries = ref.histByKey().get(fullKey);
            if (refSeries != null) {
                int take = Math.min(HIST_WEEKS, refSeries.size());
                int offset = Math.max(0, HIST_WEEKS - take);
                for (int i = 0; i < take; i++) {
                    Double v = refSeries.get(refSeries.size() - take + i);
                    if (v != null && v > 0.02) {
                        merged[offset + i] = v;
                    }
                }
            }
        }
        if (!hasOfficialHistory && dbHist != null && dbHist.byKey() != null) {
            Double[] dbArr = dbHist.byKey().get(fullKey);
            if (dbArr != null) {
                int take = Math.min(HIST_WEEKS, dbArr.length);
                int offset = Math.max(0, HIST_WEEKS - take);
                for (int i = 0; i < take; i++) {
                    Double v = dbArr[dbArr.length - take + i];
                    if (merged[offset + i] == null && v != null && v > 0.02) {
                        merged[offset + i] = v;
                    }
                }
            }
        }

        boolean anyExact = false;
        for (Double d : merged) {
            if (d != null) {
                anyExact = true;
                break;
            }
        }

        if (!anyExact && !cIns.isEmpty()) {
            String fbKey = cod + "|" + cIns;
            if (ref != null && ref.histByCodIns() != null) {
                HistFallback fb = ref.histByCodIns().get(fbKey);
                if (fb != null && fb.prices() != null) {
                    int take = Math.min(HIST_WEEKS, fb.prices().size());
                    int offset = Math.max(0, HIST_WEEKS - take);
                    for (int i = 0; i < take; i++) {
                        Double v = fb.prices().get(fb.prices().size() - take + i);
                        if (v != null && v > 0.02) {
                            merged[offset + i] = v;
                        }
                    }
                    if ((!normUmv(fb.umv()).equals(nUmv) || (!fb.tipoMarca().isEmpty() && !normToken(fb.tipoMarca()).equals(nTipo)))
                            && chaveNotaOut != null && chaveNotaOut.length > 0) {
                        chaveNotaOut[0] = "Hist. ant. c/ " + (fb.umv().isEmpty() ? "UN" : fb.umv())
                                + (fb.tipoMarca().isEmpty() ? "" : " · " + fb.tipoMarca());
                    }
                }
            }
            if (!hasOfficialHistory && dbHist != null && dbHist.byCodIns() != null) {
                Double[] dbFb = dbHist.byCodIns().get(fbKey);
                if (dbFb != null) {
                    int take = Math.min(HIST_WEEKS, dbFb.length);
                    int offset = Math.max(0, HIST_WEEKS - take);
                    for (int i = 0; i < take; i++) {
                        Double v = dbFb[dbFb.length - take + i];
                        if (merged[offset + i] == null && v != null && v > 0.02) {
                            merged[offset + i] = v;
                        }
                    }
                }
            }
        }

        List<Double> out = new ArrayList<>(HIST_WEEKS);
        Collections.addAll(out, merged);
        return out;
    }

    private static String formatHistorySummary(List<String> labels, List<Double> prices, String chaveNota) {
        List<String> parts = new ArrayList<>();
        for (int i = 0; i < Math.min(labels.size(), prices.size()); i++) {
            Double p = prices.get(i);
            if (p != null && p > 0.02) {
                parts.add(labels.get(i) + ": " + fmt2(p) + "€");
            }
        }
        if (parts.isEmpty()) {
            return "";
        }
        String joined = String.join(" · ", parts);
        return (chaveNota != null && !chaveNota.isEmpty()) ? (joined + " (" + chaveNota + ")") : joined;
    }

    private static List<Map<String, Object>> buildHistoryPoints(List<String> labels, List<Double> prices) {
        List<Map<String, Object>> pts = new ArrayList<>(4);
        for (int i = 0; i < Math.min(labels.size(), prices.size()); i++) {
            Map<String, Object> pt = new LinkedHashMap<>();
            pt.put("semana", labels.get(i));
            pt.put("preco", prices.get(i));
            pts.add(pt);
        }
        return pts;
    }

    private static String buildRootCauseHint(
            double baseReg,
            double pConv,
            double refTarget,
            Double fatorTabela,
            double fatorAplicado,
            String origemConversao,
            boolean pesoVariavel,
            String conteudoLiquido,
            String umv,
            Double medianaHist) {

        if (refTarget <= 0) return "";
        double anchor = (medianaHist != null && medianaHist > 0.02) ? medianaHist : refTarget;
        if (Math.abs(fatorAplicado - 1.0) > 0.03 && Math.abs(baseReg - anchor) / anchor <= 0.14) {
            return " → Provável má conversão: o PVP Prateleira (" + fmt2(baseReg) + " €) está alinhado com o histórico ("
                    + fmt2(anchor) + " €), mas o fator aplicado (" + fmt4(fatorAplicado) + ", " + origemConversao + ") alterou o convertido.";
        }
        if (fatorTabela != null && Math.abs(fatorAplicado - fatorTabela) > 0.02) {
            double convComTab = roundHalfUp2(baseReg * fatorTabela);
            if (Math.abs(convComTab - anchor) / anchor <= 0.15) {
                return " → O fator da tabela artigos_concorrencia (" + fmt4(fatorTabela) + ") daria "
                        + fmt2(convComTab) + " €, alinhado com o histórico!";
            }
        }
        String packHint = packMultiplierHint(pConv, anchor);
        if (packHint != null) {
            return " → Possível " + packHint + " na recolha ou fator em falta na tabela.";
        }
        if (pesoVariavel) {
            return " → Peso Variável ativo (unid. shopper: "
                    + (conteudoLiquido.isEmpty() ? "em falta" : conteudoLiquido + " " + umv)
                    + ", fator aplic. " + fmt4(fatorAplicado) + "): confirmar gramagem vs. artigo PD.";
        }
        return " → Fator " + fmt4(fatorAplicado) + " (" + origemConversao
                + "); confirmar se houve erro de digitação/recolha da shopper ou variação real.";
    }

    Map<String, Object> runAnalysisInternal(
            String semana,
            List<Map<String, Object>> rows,
            RefCacheEntry ref,
            ClientCacheEntry client) {
        return runAnalysisInternal(semana, rows, ref, client, true, "sistema");
    }

    Map<String, Object> runAnalysisInternal(
            String semana,
            List<Map<String, Object>> rows,
            RefCacheEntry ref,
            ClientCacheEntry client,
            boolean autoPersistDb,
            String actorUser) {

        List<Map<String, Object>> alertas = new ArrayList<>();
        List<Map<String, Object>> aprovadas = new ArrayList<>();

        int semPrecoCount = 0;
        int desvioCount = 0;
        int outlierPdCount = 0;
        int precoPdInvalidoCount = 0;
        int revisaoConversaoPvCount = 0;
        int fatorErradoAutoCount = 0;
        int pvShopperCount = 0;
        int pvTabelaCount = 0;
        int comHistoricoCount = 0;
        int arredondamentoCount = 0;
        int controladasCount = 0;
        int mapeadasPdCount = 0;

        AuditSets auditSets = fetchAuditRecolhaSets(semana);
        Set<Long> manualEditedIds = auditSets.manualEditedIds();
        Set<Long> autoCorrectedIds = auditSets.autoCorrectedIds();

        List<String> histSemanas = new ArrayList<>(HIST_WEEKS);
        for (int step = HIST_WEEKS; step >= 1; step--) {
            histSemanas.add(stepBackSemana(semana, step));
        }
        List<String> histLabels = new ArrayList<>(HIST_WEEKS);
        for (int i = 0; i < HIST_WEEKS; i++) {
            String hs = histSemanas.get(i);
            histLabels.add(!hs.isEmpty() ? ("W" + weekNum(hs)) : ("W-" + (HIST_WEEKS - i)));
        }
        DbHistResult dbHist = fetchDbHistorico4Semanas(histSemanas);

        DateTimeFormatter diaFmt = DateTimeFormatter.ofPattern("yyyyMMdd").withZone(ZoneOffset.UTC);
        Map<String, Map<String, Object>> pdMap = client != null ? client.artigos() : Map.of();

        if (!pdMap.isEmpty()) {
            List<String> sortedPdCodes = new ArrayList<>(pdMap.keySet());
            Collections.sort(sortedPdCodes);
            for (String pdCod : sortedPdCodes) {
                Map<String, Object> pdArt = pdMap.get(pdCod);
                if (pdArt == null) continue;
                Double pPrat = toDouble(pdArt.get("pdPrat"));
                Double pPrm = toDouble(pdArt.get("pdPromo"));
                boolean pratInv = (pPrat == null || pPrat <= 0.02);
                boolean prmInv = (pPrm == null || pPrm <= 0.02);
                if (pratInv && prmInv) {
                    precoPdInvalidoCount++;
                    String pdUmv = str(pdArt.get("umv")).isEmpty() ? "UN" : str(pdArt.get("umv"));
                    String pdMarca = str(pdArt.get("tipoMarca"));
                    String[] notaKey = new String[1];
                    List<Double> pdHist = resolveHistorySeries(pdCod, pdUmv, pdMarca, "PD", ref, null, notaKey);
                    Double pdMed = computeMedian(pdHist);
                    String pdHistResumo = formatHistorySummary(histLabels, pdHist, notaKey[0]);

                    Map<String, Object> a = new LinkedHashMap<>();
                    a.put("recolhaId", -(long) precoPdInvalidoCount);
                    a.put("codArtigo", pdCod);
                    a.put("descricaoArtigo", str(pdArt.get("descArtigo")));
                    a.put("descricaoArtigoConcorrente", "");
                    a.put("umv", pdUmv);
                    a.put("tipoMarca", pdMarca);
                    a.put("insignia", "Pingo Doce");
                    a.put("loja", "Ficheiro Cliente");
                    a.put("shopper", "—");
                    a.put("pesoVariavel", false);
                    a.put("pesoVariavelPermitido", false);
                    a.put("temRelacaoTabela", true);
                    a.put("conteudoLiquido", "");
                    a.put("pack", pdUmv);
                    a.put("qtdConcTabela", "");
                    a.put("qtdPdTabela", "");
                    a.put("pvpPrateleira", pPrat);
                    a.put("pvpPromo", pPrm);
                    a.put("fatorTabela", null);
                    a.put("racioUnidadesTabela", null);
                    a.put("fator", null);
                    a.put("origemConversao", "FICHEIRO_PD");
                    a.put("pvpConvertido", null);
                    a.put("pvpRefAnterior", pdMed != null ? pdMed : pPrat);
                    a.put("variacaoPct", null);
                    a.put("historicoPrecos", pdHist);
                    a.put("historicoSemanas", buildHistoryPoints(histLabels, pdHist));
                    a.put("historicoResumo", pdHistResumo);
                    a.put("medianaHistorica", pdMed);
                    a.put("tipoErro", "PRECO_PD_INVALIDO");
                    a.put("severidade", "CRITICO");
                    a.put("diagnostico",
                            "Preço PD placeholder (<= 0,02 €) no ficheiro da cliente."
                            + (pdMed != null ? (" Último histórico PD (" + pdHistResumo + ") permite recuperação automática.")
                                             : " Sem histórico PD nas últimas semanas; será excluído para não distorcer os índices SHOPPING."));
                    a.put("observacoes", "");
                    alertas.add(a);
                }
            }
        }

        for (Map<String, Object> r : rows) {
            Long id = ((Number) r.get("id")).longValue();
            String cod = normCode(r.get("codigo_artigo"));
            Map<String, Object> pdArt = pdMap.get(cod);
            if (pdArt != null) {
                mapeadasPdCount++;
            }

            String desc = (pdArt != null && !str(pdArt.get("descArtigo")).isEmpty())
                    ? str(pdArt.get("descArtigo"))
                    : str(r.get("descricao_artigo"));
            String umv = (pdArt != null && !str(pdArt.get("umv")).isEmpty())
                    ? str(pdArt.get("umv"))
                    : (str(r.get("umv")).isEmpty() ? "UN" : str(r.get("umv")));
            String tipoMarca = (pdArt != null && !str(pdArt.get("tipoMarca")).isEmpty())
                    ? str(pdArt.get("tipoMarca"))
                    : str(r.get("tipo_marca"));
            String categoria = (pdArt != null && !str(pdArt.get("cat")).isEmpty())
                    ? str(pdArt.get("cat"))
                    : str(r.get("categoria"));

            String diretor = (pdArt != null && !str(pdArt.get("diretor")).isEmpty())
                    ? str(pdArt.get("diretor")) : str(r.get("nome_director"));
            String gestor = (pdArt != null && !str(pdArt.get("gestor")).isEmpty())
                    ? str(pdArt.get("gestor")) : str(r.get("nome_category_manager"));
            Object codArea = (pdArt != null && pdArt.get("codArea") != null)
                    ? pdArt.get("codArea") : r.get("codigo_area");
            String descArea = (pdArt != null && !str(pdArt.get("descArea")).isEmpty())
                    ? str(pdArt.get("descArea")) : str(r.get("descricao_area"));
            Object codDiv = (pdArt != null && pdArt.get("codDiv") != null)
                    ? pdArt.get("codDiv") : r.get("codigo_divisao");
            String descDiv = (pdArt != null && !str(pdArt.get("descDiv")).isEmpty())
                    ? str(pdArt.get("descDiv")) : str(r.get("descricao_divisao"));
            String descSub = (pdArt != null && !str(pdArt.get("subcat")).isEmpty())
                    ? str(pdArt.get("subcat")) : str(r.get("descricao_sub_categoria"));

            Double pdPromo = pdArt != null ? toDouble(pdArt.get("pdPromo")) : null;
            Double pdPrat = pdArt != null ? toDouble(pdArt.get("pdPrat")) : null;

            String ins = str(r.get("insignia"));
            String loja = str(r.get("loja"));
            String shopper = str(r.get("shopper"));

            Double pReg = toDouble(r.get("preco_regular"));
            Double pPromo = toDouble(r.get("preco_promocao"));
            Double pConvDb = toDouble(r.get("preco_convertido"));
            Double pConvPromoDb = toDouble(r.get("preco_promo_convertido"));
            Double fatorDb = toDouble(r.get("fator_conversao"));

            boolean pesoVariavel = toBool(r.get("peso_variavel"));
            boolean pesoVariavelPermitido = toBool(r.get("peso_variavel_permitido"));
            String conteudoLiquido = str(r.get("conteudo_liquido"));
            String pack = str(r.get("pack")).isEmpty() ? "UN" : str(r.get("pack"));
            String qtdConcTabela = str(r.get("ac_qtd_conc"));
            String qtdPdTabela = !str(r.get("ac_qtd_pd")).isEmpty()
                    ? str(r.get("ac_qtd_pd"))
                    : str(r.get("cs_qtd_pd"));
            boolean temRelacaoTabela = r.get("ac_id") != null || fatorDb != null || !qtdConcTabela.isEmpty();
            Double fatorTabela = (fatorDb != null && fatorDb > 0) ? round4(fatorDb) : null;
            Double qtdConcNum = toDouble(qtdConcTabela);
            Double qtdPdNum = toDouble(qtdPdTabela);
            Double racioUnidadesTabela = (qtdConcNum != null && qtdConcNum > 0 && qtdPdNum != null && qtdPdNum > 0)
                    ? round4(qtdPdNum / qtdConcNum)
                    : null;

            String descConc = str(r.get("desc_conc"));
            String[] chaveNotaBox = new String[1];
            List<Double> histSeries = resolveHistorySeries(cod, umv, tipoMarca, ins, ref, dbHist, chaveNotaBox);
            Double medianaHist = computeMedian(histSeries);
            String histResumo = formatHistorySummary(histLabels, histSeries, chaveNotaBox[0]);
            List<Map<String, Object>> histPoints = buildHistoryPoints(histLabels, histSeries);
            if (medianaHist != null) {
                comHistoricoCount++;
            }

            if ((pReg == null || pReg <= 0) && (pPromo == null || pPromo <= 0)) {
                semPrecoCount++;
                Map<String, Object> a = new LinkedHashMap<>();
                a.put("recolhaId", id);
                a.put("codArtigo", cod);
                a.put("descricaoArtigo", desc);
                a.put("descricaoArtigoConcorrente", descConc);
                a.put("umv", umv);
                a.put("tipoMarca", tipoMarca);
                a.put("insignia", ins);
                a.put("loja", loja);
                a.put("shopper", shopper);
                a.put("pesoVariavel", pesoVariavel);
                a.put("pesoVariavelPermitido", pesoVariavelPermitido);
                a.put("temRelacaoTabela", temRelacaoTabela);
                a.put("conteudoLiquido", conteudoLiquido);
                a.put("pack", pack);
                a.put("qtdConcTabela", qtdConcTabela);
                a.put("qtdPdTabela", qtdPdTabela);
                a.put("pvpPrateleira", pReg);
                a.put("pvpPromo", pPromo);
                a.put("fatorTabela", fatorTabela);
                a.put("racioUnidadesTabela", racioUnidadesTabela);
                a.put("fator", fatorTabela);
                a.put("origemConversao", "SEM_PRECO");
                a.put("pvpConvertido", null);
                a.put("pvpRefAnterior", medianaHist != null ? medianaHist : pdPrat);
                a.put("variacaoPct", null);
                a.put("historicoPrecos", histSeries);
                a.put("historicoSemanas", histPoints);
                a.put("historicoResumo", histResumo);
                a.put("medianaHistorica", medianaHist);
                a.put("tipoErro", "SEM_PRECO");
                a.put("severidade", "MEDIO");
                a.put("diagnostico", "Recolha sem preço regular nem promocional (será excluída da compilação)."
                        + (!histResumo.isEmpty() ? (" Histórico: " + histResumo + ".") : ""));
                a.put("observacoes", str(r.get("observacoes")));
                alertas.add(a);
                continue;
            }

            if (pesoVariavel) pvShopperCount++;
            if (pesoVariavelPermitido) pvTabelaCount++;

            double baseReg = (pReg != null && pReg > 0) ? pReg : pPromo;
            boolean temDesconto = (pPromo != null && pPromo > 0 && pPromo < baseReg - 0.001);
            double basePromo = temDesconto ? pPromo : baseReg;

            double fator = (fatorTabela != null && fatorTabela > 0) ? fatorTabela : 1.0;
            double pConv;
            double pConvPromo;

            if (pConvDb != null && pConvDb > 0) {
                pConv = roundHalfUp2(pConvDb);
                if (Math.abs(pConvDb - pConv) > 0.0001) {
                    arredondamentoCount++;
                }
                fator = round4(pConv / baseReg);
                pConvPromo = (temDesconto && pConvPromoDb != null && pConvPromoDb > 0)
                        ? roundHalfUp2(pConvPromoDb)
                        : (temDesconto ? roundHalfUp2(basePromo * fator) : pConv);
            } else {
                double rawConv = baseReg * fator;
                pConv = roundHalfUp2(rawConv);
                if (Math.abs(rawConv - pConv) > 0.0001) {
                    arredondamentoCount++;
                }
                pConvPromo = temDesconto ? roundHalfUp2(basePromo * fator) : pConv;
            }

            String origemConversao;
            if (pesoVariavel) {
                origemConversao = Math.abs(pConv - baseReg) > 0.005 ? "PESO_VARIAVEL" : "PV_SEM_CONVERSAO";
            } else if (fatorTabela != null) {
                if (Math.abs(fator - fatorTabela) <= 0.015) {
                    origemConversao = "TABELA_AC";
                } else if (racioUnidadesTabela != null && Math.abs(fator - racioUnidadesTabela) <= 0.015) {
                    origemConversao = "RACIO_QTD_APP";
                } else {
                    origemConversao = "APP_DIVERGE_TABELA";
                }
            } else {
                origemConversao = Math.abs(pConv - baseReg) > 0.005 ? "APP_SEM_TABELA" : "PARIDADE_1_1";
            }

            // Resolver preços históricos da semana anterior / últimas 4 semanas (prateleira e convertido)
            RefPrice rpRef = null;
            if (ref != null) {
                rpRef = ref.byStore().get(cod + "|" + ins.toUpperCase(Locale.ROOT) + "|" + loja.toUpperCase(Locale.ROOT));
                if (rpRef == null) {
                    rpRef = ref.byIns().get(cod + "|" + ins.toUpperCase(Locale.ROOT));
                }
                if (rpRef == null) {
                    rpRef = ref.byIns().get(cod + "|" + canonInsignia(ins));
                }
            }
            List<Double> dbPratSeries = resolveDbPratSeries(cod, umv, tipoMarca, ins, dbHist);
            Double prevPrat = (rpRef != null && rpRef.pvpPrat() > 0.02)
                    ? Double.valueOf(roundHalfUp2(rpRef.pvpPrat()))
                    : lastValidPrice(dbPratSeries);
            Double prevConv = (rpRef != null && rpRef.pvpConv() > 0.02)
                    ? Double.valueOf(roundHalfUp2(rpRef.pvpConv()))
                    : lastValidPrice(histSeries);
            Double histConvAnchor = prevConv != null ? prevConv : medianaHist;

            // Regra de Análise e Auto-Correção (baseada no preço efetivo/promo quando em promoção, igual ao Relatório Oficial):
            double baseEfetivo = temDesconto ? basePromo : baseReg;
            double pConvInicial = pConv;
            double pConvEfetivoInicial = pConvPromo;
            double fatorInicial = fator;
            Double convEfetivoTabela = (fatorTabela != null && fatorTabela > 0)
                    ? Double.valueOf(roundHalfUp2(baseEfetivo * fatorTabela))
                    : null;
            Double pdEfetivo = (pdPromo != null && pdPromo > 0.05) ? pdPromo : pdPrat;
            boolean fatorErradoAutoCorrigido = false;
            Double fatorErradoValor = null;
            Double pvpConvErradoOriginal = null;
            String diagFatorErrado = "";

            if (!pesoVariavel && !manualEditedIds.contains(id)) {
                Double targetFatorAuto = null;
                Double targetConvAuto = null;
                Double badFatorFound = null;
                Double badConvFound = null;
                String histMatchDesc = "";

                // Caso 1: Preço recolhido (efetivo/promo) igual ao preço validado de paridade das semanas anteriores (paridade 1:1)
                boolean matchesHistParity = (histConvAnchor != null && sameHistoricalPrice(baseEfetivo, histConvAnchor))
                        || (medianaHist != null && sameHistoricalPrice(baseEfetivo, medianaHist))
                        || matchesAnyRecentHistoricalPrice(baseEfetivo, histSeries);
                boolean shelfConsistentFor1to1 = (prevPrat == null)
                        || sameHistoricalPrice(baseEfetivo, prevPrat)
                        || (pdEfetivo != null && pdEfetivo > 0.05 && Math.abs(baseEfetivo - pdEfetivo) / pdEfetivo <= 0.30);

                if (matchesHistParity && shelfConsistentFor1to1) {
                    double candConv1 = roundHalfUp2(baseEfetivo);
                    boolean curWrong = Math.abs(pConvEfetivoInicial - candConv1) > 0.03
                            && Math.abs(pConvEfetivoInicial - candConv1) / candConv1 >= 0.08;
                    boolean tabWrongPreviouslyAuto = autoCorrectedIds.contains(id)
                            && convEfetivoTabela != null
                            && Math.abs(fatorTabela - 1.0) > 0.02
                            && Math.abs(convEfetivoTabela - candConv1) > 0.03
                            && Math.abs(convEfetivoTabela - candConv1) / candConv1 >= 0.08;
                    if (curWrong || tabWrongPreviouslyAuto) {
                        double badCand = curWrong ? pConvEfetivoInicial : convEfetivoTabela;
                        double badFat = curWrong ? fatorInicial : fatorTabela;
                        if (isPdIndexHealthyOrImproved(pdEfetivo, candConv1, badCand)) {
                            targetFatorAuto = 1.0;
                            targetConvAuto = roundHalfUp2(baseReg);
                            badConvFound = badCand;
                            badFatorFound = badFat;
                            double refShown = histConvAnchor != null ? histConvAnchor : medianaHist;
                            histMatchDesc = !histResumo.isEmpty() ? histResumo : (fmt2(refShown) + " €");
                        }
                    }
                }

                // Caso 2: Mesmo PVP efetivo recolhido nas semanas anteriores com fator histórico validado ≠ fator atual
                if (targetConvAuto == null && prevPrat != null && sameHistoricalPrice(baseEfetivo, prevPrat)
                        && prevConv != null && prevConv > 0.02
                        && (medianaHist == null || Math.abs(prevConv - medianaHist) / medianaHist <= 0.08)) {
                    double candFat2 = round4(prevConv / prevPrat);
                    double candConvEfetivo2 = roundHalfUp2(baseEfetivo * candFat2);
                    boolean curWrong2 = Math.abs(pConvEfetivoInicial - candConvEfetivo2) > 0.03
                            && Math.abs(pConvEfetivoInicial - candConvEfetivo2) / candConvEfetivo2 >= 0.08;
                    boolean tabWrongPreviouslyAuto2 = autoCorrectedIds.contains(id)
                            && convEfetivoTabela != null
                            && Math.abs(fatorTabela - candFat2) > 0.02
                            && Math.abs(convEfetivoTabela - candConvEfetivo2) > 0.03
                            && Math.abs(convEfetivoTabela - candConvEfetivo2) / candConvEfetivo2 >= 0.08;
                    if (curWrong2 || tabWrongPreviouslyAuto2) {
                        double badCand2 = curWrong2 ? pConvEfetivoInicial : convEfetivoTabela;
                        double badFat2 = curWrong2 ? fatorInicial : fatorTabela;
                        if (isPdIndexHealthyOrImproved(pdEfetivo, candConvEfetivo2, badCand2)) {
                            targetFatorAuto = candFat2;
                            targetConvAuto = roundHalfUp2(baseReg * candFat2);
                            badConvFound = badCand2;
                            badFatorFound = badFat2;
                            histMatchDesc = "Prat. ant. " + fmt2(prevPrat) + " € → Conv. ant. " + fmt2(prevConv) + " €"
                                    + (!histResumo.isEmpty() ? (" (" + histResumo + ")") : "");
                        }
                    }
                }

                if (targetConvAuto != null && targetFatorAuto != null && badConvFound != null && badFatorFound != null) {
                    fatorErradoAutoCorrigido = true;
                    fatorErradoAutoCount++;
                    fatorErradoValor = badFatorFound;
                    pvpConvErradoOriginal = badConvFound;
                    fator = targetFatorAuto;
                    pConv = targetConvAuto;
                    pConvPromo = temDesconto ? roundHalfUp2(basePromo * targetFatorAuto) : targetConvAuto;
                    origemConversao = "AUTO_HIST_CORRIGIDO";

                    diagFatorErrado = "Fator de conversão errado (" + fmt4(badFatorFound)
                            + " → daria " + fmt2(badConvFound) + " €): o preço recolhido ("
                            + fmt2(baseEfetivo) + " €) é igual ao das semanas anteriores (" + histMatchDesc
                            + "). Preço corrigido automaticamente na recolha e no compilado para "
                            + fmt2(pConvPromo) + " € (fator " + fmt4(fator) + ").";

                    boolean needsDbUpdate = pConvDb == null
                            || Math.abs(roundHalfUp2(pConvDb) - pConv) > 0.005
                            || (pConvPromoDb == null || Math.abs(roundHalfUp2(pConvPromoDb) - pConvPromo) > 0.005);
                    if (autoPersistDb && id > 0 && needsDbUpdate) {
                        try {
                            jdbc.update(
                                    "UPDATE cabaz_recolha SET preco_convertido = ?, preco_promo_convertido = ? WHERE id = ?",
                                    BigDecimal.valueOf(pConv).setScale(2, RoundingMode.HALF_UP),
                                    BigDecimal.valueOf(pConvPromo).setScale(2, RoundingMode.HALF_UP),
                                    id
                            );
                            String actor = (actorUser == null || actorUser.isBlank())
                                    ? "auto-compilação"
                                    : (actorUser + " (auto-compilação)");
                            String prevSnap = String.format(Locale.ROOT,
                                    "{precoRegular=%.2f, precoConvertido=%s, fatorErrado=%.4f}",
                                    baseReg, pConvDb != null ? fmt2(pConvDb) : "null", badFatorFound);
                            String newSnap = String.format(Locale.ROOT,
                                    "{precoRegular=%.2f, precoConvertido=%.2f, precoPromoConvertido=%.2f, fatorCorrigido=%.4f}",
                                    baseReg, pConv, pConvPromo, fator);
                            jdbc.update(
                                    "INSERT INTO cabaz_recolha_audit (recolha_id, semana, codigo_artigo, insignia, loja, acao, editado_por, valores_anteriores, valores_novos) VALUES (?, ?, ?, ?, ?, 'AUTO_CONVERSAO', ?, ?, ?)",
                                    id, semana, cod, ins, loja, actor, prevSnap, newSnap
                            );
                        } catch (Exception ignored) {
                            // Não falha a análise caso a BD esteja em modo mock nos testes unitários
                        }
                    }
                }
            }

            // Diagnóstico específico de Peso Variável, Unidades e Fator da Tabela
            String notaConversao = "";
            String sevConversao = "MEDIO";
            boolean alertarConversao = false;
            Double contLiqNum = toDouble(conteudoLiquido);

            if (pesoVariavel && (conteudoLiquido.isEmpty() || (contLiqNum != null && contLiqNum <= 0))) {
                notaConversao = "Peso Variável marcado pela shopper, mas sem unidades/peso preenchidos em Conteúdo Líquido.";
                sevConversao = "ALTO";
                alertarConversao = true;
            } else if (pesoVariavel && !temRelacaoTabela) {
                notaConversao = "Peso Variável acionado pela shopper (unid. shopper: " + conteudoLiquido
                        + " -> fator aplic. " + fmt4(fator) + "), sem relação/fator na tabela artigos_concorrencia.";
                sevConversao = Math.abs(fator - 1.0) < 0.005 ? "ALTO" : "MEDIO";
                alertarConversao = true;
            } else if (!pesoVariavel && fatorTabela != null && Math.abs(fator - fatorTabela) > 0.02) {
                double convTab = roundHalfUp2(baseReg * fatorTabela);
                double diffTabPct = convTab > 0 ? Math.abs(pConv - convTab) / convTab * 100.0 : 0.0;
                notaConversao = "Fator aplicado (" + fmt4(fator) + " -> " + fmt2(pConv)
                        + " €) diverge do fator da tabela artigos_concorrencia (" + fmt4(fatorTabela)
                        + " -> daria " + fmt2(convTab) + " €; unid. tabela Conc="
                        + (qtdConcTabela.isEmpty() ? "—" : qtdConcTabela) + ", PD="
                        + (qtdPdTabela.isEmpty() ? "—" : qtdPdTabela) + ").";
                sevConversao = diffTabPct >= 20.0 ? "ALTO" : "MEDIO";
                alertarConversao = true;
            } else if (fatorTabela != null && Math.abs(fatorTabela - 1.0) > 0.005
                    && (qtdConcTabela.isEmpty() || qtdPdTabela.isEmpty())) {
                notaConversao = "Fator na tabela (" + fmt4(fatorTabela) + ") sem unidades líquidas completas (Conc="
                        + (qtdConcTabela.isEmpty() ? "em falta" : qtdConcTabela) + ", PD="
                        + (qtdPdTabela.isEmpty() ? "em falta" : qtdPdTabela) + ").";
                sevConversao = "MEDIO";
                alertarConversao = true;
            } else if (pesoVariavel && fatorTabela != null && Math.abs(fator - fatorTabela) > 0.02) {
                notaConversao = "Peso Variável aplicado (unid. shopper: " + conteudoLiquido
                        + " -> fator " + fmt4(fator) + ") alterou o fator face à tabela (" + fmt4(fatorTabela) + ").";
                sevConversao = "MEDIO";
                alertarConversao = true;
            } else if (pesoVariavelPermitido && !pesoVariavel) {
                notaConversao = "Tabela permite Peso Variável (unid. Conc="
                        + (qtdConcTabela.isEmpty() ? "—" : qtdConcTabela) + " -> PD="
                        + (qtdPdTabela.isEmpty() ? "—" : qtdPdTabela) + ", fator tab. "
                        + (fatorTabela != null ? fmt4(fatorTabela) : "—") + "), recolhido sem PV.";
            }

            Object dt = r.get("data_recolha");
            String diaStr = dt != null && dt.toString().length() >= 10
                    ? dt.toString().substring(0, 10).replace("-", "")
                    : (!str(r.get("dia_recolha")).isEmpty()
                            ? str(r.get("dia_recolha")).replace("-", "")
                            : diaFmt.format(Instant.now()));
            String cabazRaw = str(r.get("descricao_cabaz")).toUpperCase(Locale.ROOT);
            String cabazLabel = cabazRaw.contains("PARAFARM") ? "Parafarmácia" : "Central";

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", id);
            item.put("semana", semana);
            item.put("dia", diaStr);
            item.put("categoria", categoria);
            item.put("codArtigo", cod);
            item.put("descArtigo", desc);
            item.put("umv", umv);
            item.put("tipoMarca", tipoMarca);
            item.put("insignia", ins);
            item.put("loja", loja);
            item.put("cabaz", cabazLabel);
            item.put("pvpPromo", roundHalfUp2(basePromo));
            item.put("pvpConvPromo", pConvPromo);
            item.put("pvpPrat", roundHalfUp2(baseReg));
            item.put("pvpConv", pConv);
            item.put("fator", fator);
            item.put("fatorTabela", fatorTabela);
            item.put("racioUnidadesTabela", racioUnidadesTabela);
            item.put("origemConversao", origemConversao);
            item.put("pesoVariavel", pesoVariavel);
            item.put("pesoVariavelPermitido", pesoVariavelPermitido);
            item.put("temRelacaoTabela", temRelacaoTabela);
            item.put("conteudoLiquido", conteudoLiquido);
            item.put("pack", pack);
            item.put("qtdConcTabela", qtdConcTabela);
            item.put("qtdPdTabela", qtdPdTabela);
            item.put("historicoPrecos", histSeries);
            item.put("historicoSemanas", histPoints);
            item.put("historicoResumo", histResumo);
            item.put("medianaHistorica", medianaHist);
            item.put("revisaoConversao", alertarConversao || fatorErradoAutoCorrigido);
            item.put("notaConversao", fatorErradoAutoCorrigido ? diagFatorErrado : notaConversao);
            item.put("autoCorrigido", fatorErradoAutoCorrigido);
            boolean temPromocaoFlag = temDesconto || toBool(r.get("tem_promocao"));
            item.put("temDesconto", temDesconto);
            item.put("temPromocao", temPromocaoFlag);
            item.put("descConc", descConc);
            item.put("observacoes", str(r.get("observacoes")));
            item.put("diretor", diretor);
            item.put("gestor", gestor);
            item.put("codArea", codArea);
            item.put("descArea", descArea);
            item.put("codDiv", codDiv);
            item.put("descDiv", descDiv);
            item.put("codFam", r.get("codigo_familia"));
            item.put("descFam", str(r.get("descricao_familia")));
            item.put("codCat", r.get("codigo_categoria"));
            item.put("descCat", categoria);
            item.put("codSub", r.get("codigo_sub_categoria"));
            item.put("descSub", descSub);
            item.put("shopper", shopper);
            item.put("pdPrat", pdPrat);
            item.put("pdPromo", pdPromo);
            aprovadas.add(item);

            boolean flagged = false;
            Double refCompPrice = null;
            String refLabel = "semana anterior";
            if (rpRef != null && rpRef.pvpConv() > 0) {
                refCompPrice = rpRef.pvpConv();
            }
            if (refCompPrice == null && medianaHist != null && medianaHist > 0.02) {
                refCompPrice = medianaHist;
                refLabel = "mediana histórica (" + cod + "·" + umv + "·" + (tipoMarca.isEmpty() ? "—" : tipoMarca) + ")";
            }

            double pConvAvaliado = pConvPromo;

            if (!flagged && fatorErradoAutoCorrigido) {
                if (refCompPrice != null && refCompPrice > 0) {
                    controladasCount++;
                }
                flagged = true;
                double errPct = (pvpConvErradoOriginal != null && pConvAvaliado > 0)
                        ? ((pvpConvErradoOriginal - pConvAvaliado) / pConvAvaliado) * 100.0
                        : 0.0;
                String sevFator = Math.abs(errPct) >= 25.0 ? "ALTO" : "MEDIO";
                Map<String, Object> a = new LinkedHashMap<>();
                a.put("recolhaId", id);
                a.put("codArtigo", cod);
                a.put("descricaoArtigo", desc);
                a.put("descricaoArtigoConcorrente", descConc);
                a.put("umv", umv);
                a.put("tipoMarca", tipoMarca);
                a.put("insignia", ins);
                a.put("loja", loja);
                a.put("shopper", shopper);
                a.put("pesoVariavel", pesoVariavel);
                a.put("pesoVariavelPermitido", pesoVariavelPermitido);
                a.put("temRelacaoTabela", temRelacaoTabela);
                a.put("conteudoLiquido", conteudoLiquido);
                a.put("pack", pack);
                a.put("qtdConcTabela", qtdConcTabela);
                a.put("qtdPdTabela", qtdPdTabela);
                a.put("pvpPrateleira", roundHalfUp2(baseReg));
                a.put("pvpPromo", temDesconto ? roundHalfUp2(basePromo) : null);
                a.put("temPromocao", temDesconto);
                a.put("fatorTabela", fatorTabela);
                a.put("racioUnidadesTabela", racioUnidadesTabela);
                a.put("fator", fator);
                a.put("fatorErrado", fatorErradoValor);
                a.put("pvpConvertidoOriginal", pvpConvErradoOriginal);
                a.put("autoCorrigido", true);
                a.put("origemConversao", origemConversao);
                a.put("pvpConvertido", pConv);
                a.put("pvpPromoConvertido", pConvPromo);
                a.put("pvpRefAnterior", refCompPrice != null ? roundHalfUp2(refCompPrice) : pConvAvaliado);
                a.put("variacaoPct", BigDecimal.valueOf(errPct).setScale(1, RoundingMode.HALF_UP).doubleValue());
                a.put("historicoPrecos", histSeries);
                a.put("historicoSemanas", histPoints);
                a.put("historicoResumo", histResumo);
                a.put("medianaHistorica", medianaHist);
                a.put("tipoErro", "FATOR_CONVERSAO_ERRADO");
                a.put("severidade", sevFator);
                a.put("diagnostico", diagFatorErrado);
                a.put("observacoes", str(r.get("observacoes")));
                alertas.add(a);
            }

            if (!flagged && refCompPrice != null && refCompPrice > 0) {
                controladasCount++;
                double varPct = ((pConvAvaliado - refCompPrice) / refCompPrice) * 100.0;
                boolean matchesRecentHistory = matchesAnyRecentHistoricalPrice(pConvAvaliado, histSeries);
                if (Math.abs(varPct) >= 35.0 && !matchesRecentHistory) {
                    desvioCount++;
                    flagged = true;
                    String sev = Math.abs(varPct) >= 70.0 ? "CRITICO" : "ALTO";
                    String pdNote = (pdEfetivo != null && pdEfetivo > 0.05)
                            ? String.format(Locale.ROOT, " | PVP PD: %.2f € (Índice %.0f%%)", pdEfetivo, (pdEfetivo / pConvAvaliado) * 100.0)
                            : "";
                    String causeHint = buildRootCauseHint(
                            baseEfetivo, pConvAvaliado, refCompPrice, fatorTabela, fator,
                            origemConversao, pesoVariavel, conteudoLiquido, umv, medianaHist);
                    String diag = String.format(Locale.ROOT,
                            "Desvio de %+.1f%% vs %s (%.2f € -> %.2f €%s)%s.%s",
                            varPct, refLabel, refCompPrice, pConvAvaliado,
                            temDesconto ? " c/ promo" : "", pdNote, causeHint);
                    Map<String, Object> a = new LinkedHashMap<>();
                    a.put("recolhaId", id);
                    a.put("codArtigo", cod);
                    a.put("descricaoArtigo", desc);
                    a.put("descricaoArtigoConcorrente", descConc);
                    a.put("umv", umv);
                    a.put("tipoMarca", tipoMarca);
                    a.put("insignia", ins);
                    a.put("loja", loja);
                    a.put("shopper", shopper);
                    a.put("pesoVariavel", pesoVariavel);
                    a.put("pesoVariavelPermitido", pesoVariavelPermitido);
                    a.put("temRelacaoTabela", temRelacaoTabela);
                    a.put("conteudoLiquido", conteudoLiquido);
                    a.put("pack", pack);
                    a.put("qtdConcTabela", qtdConcTabela);
                    a.put("qtdPdTabela", qtdPdTabela);
                    a.put("pvpPrateleira", roundHalfUp2(baseReg));
                    a.put("pvpPromo", temDesconto ? roundHalfUp2(basePromo) : null);
                    a.put("temPromocao", temDesconto);
                    a.put("fatorTabela", fatorTabela);
                    a.put("racioUnidadesTabela", racioUnidadesTabela);
                    a.put("fator", fator);
                    a.put("origemConversao", origemConversao);
                    a.put("pvpConvertido", pConv);
                    a.put("pvpPromoConvertido", pConvPromo);
                    a.put("pvpRefAnterior", roundHalfUp2(refCompPrice));
                    a.put("variacaoPct", BigDecimal.valueOf(varPct).setScale(1, RoundingMode.HALF_UP).doubleValue());
                    a.put("historicoPrecos", histSeries);
                    a.put("historicoSemanas", histPoints);
                    a.put("historicoResumo", histResumo);
                    a.put("medianaHistorica", medianaHist);
                    a.put("tipoErro", "DESVIO_35_PCT");
                    a.put("severidade", sev);
                    a.put("diagnostico", diag);
                    a.put("observacoes", str(r.get("observacoes")));
                    alertas.add(a);
                }
            }

            if (!flagged && pdEfetivo != null && pdEfetivo > 0.05 && pConvAvaliado > 0) {
                double idxPct = (pdEfetivo / pConvAvaliado) * 100.0;
                if (idxPct <= 60.0 || idxPct >= 200.0) {
                    outlierPdCount++;
                    flagged = true;
                    String sev = (idxPct <= 45.0 || idxPct >= 250.0) ? "CRITICO" : "ALTO";
                    String causeHint = buildRootCauseHint(
                            baseEfetivo, pConvAvaliado, pdEfetivo, fatorTabela, fator,
                            origemConversao, pesoVariavel, conteudoLiquido, umv, medianaHist);
                    String diag = String.format(Locale.ROOT,
                            "Índice PD fora do intervalo [60%%..200%%]: %.1f%% (PVP PD: %.2f € vs Conc. Conv.: %.2f €).%s",
                            idxPct, pdEfetivo, pConvAvaliado, causeHint);
                    Map<String, Object> a = new LinkedHashMap<>();
                    a.put("recolhaId", id);
                    a.put("codArtigo", cod);
                    a.put("descricaoArtigo", desc);
                    a.put("descricaoArtigoConcorrente", descConc);
                    a.put("umv", umv);
                    a.put("tipoMarca", tipoMarca);
                    a.put("insignia", ins);
                    a.put("loja", loja);
                    a.put("shopper", shopper);
                    a.put("pesoVariavel", pesoVariavel);
                    a.put("pesoVariavelPermitido", pesoVariavelPermitido);
                    a.put("temRelacaoTabela", temRelacaoTabela);
                    a.put("conteudoLiquido", conteudoLiquido);
                    a.put("pack", pack);
                    a.put("qtdConcTabela", qtdConcTabela);
                    a.put("qtdPdTabela", qtdPdTabela);
                    a.put("pvpPrateleira", roundHalfUp2(baseReg));
                    a.put("pvpPromo", temDesconto ? roundHalfUp2(basePromo) : null);
                    a.put("temPromocao", temDesconto);
                    a.put("fatorTabela", fatorTabela);
                    a.put("racioUnidadesTabela", racioUnidadesTabela);
                    a.put("fator", fator);
                    a.put("origemConversao", origemConversao);
                    a.put("pvpConvertido", pConv);
                    a.put("pvpPromoConvertido", pConvPromo);
                    a.put("pvpRefAnterior", roundHalfUp2(pdEfetivo));
                    a.put("variacaoPct", BigDecimal.valueOf(idxPct - 100.0).setScale(1, RoundingMode.HALF_UP).doubleValue());
                    a.put("historicoPrecos", histSeries);
                    a.put("historicoSemanas", histPoints);
                    a.put("historicoResumo", histResumo);
                    a.put("medianaHistorica", medianaHist);
                    a.put("tipoErro", "OUTLIER_INDICE_PD");
                    a.put("severidade", sev);
                    a.put("diagnostico", diag);
                    a.put("observacoes", str(r.get("observacoes")));
                    alertas.add(a);
                }
            }

            if (!flagged && !pdMap.isEmpty() && pdArt == null) {
                flagged = true;
                Map<String, Object> a = new LinkedHashMap<>();
                a.put("recolhaId", id);
                a.put("codArtigo", cod);
                a.put("descricaoArtigo", desc);
                a.put("descricaoArtigoConcorrente", descConc);
                a.put("umv", umv);
                a.put("tipoMarca", tipoMarca);
                a.put("insignia", ins);
                a.put("loja", loja);
                a.put("shopper", shopper);
                a.put("pesoVariavel", pesoVariavel);
                a.put("pesoVariavelPermitido", pesoVariavelPermitido);
                a.put("temRelacaoTabela", temRelacaoTabela);
                a.put("conteudoLiquido", conteudoLiquido);
                a.put("pack", pack);
                a.put("qtdConcTabela", qtdConcTabela);
                a.put("qtdPdTabela", qtdPdTabela);
                a.put("pvpPrateleira", roundHalfUp2(baseReg));
                a.put("pvpPromo", temDesconto ? roundHalfUp2(basePromo) : null);
                a.put("fatorTabela", fatorTabela);
                a.put("racioUnidadesTabela", racioUnidadesTabela);
                a.put("fator", fator);
                a.put("origemConversao", origemConversao);
                a.put("pvpConvertido", pConv);
                a.put("pvpPromoConvertido", pConvPromo);
                a.put("temPromocao", temDesconto);
                a.put("pvpRefAnterior", refCompPrice != null ? roundHalfUp2(refCompPrice) : null);
                a.put("variacaoPct", null);
                a.put("historicoPrecos", histSeries);
                a.put("historicoSemanas", histPoints);
                a.put("historicoResumo", histResumo);
                a.put("medianaHistorica", medianaHist);
                a.put("tipoErro", "FORA_FICHEIRO_CLIENTE");
                a.put("severidade", "ALTO");
                a.put("diagnostico", "Artigo presente no cabaz da BD mas ausente da folha PVP POR ARTIGO do ficheiro da cliente (excluído automaticamente do relatório oficial).");
                a.put("observacoes", str(r.get("observacoes")));
                alertas.add(a);
            }

            if (!flagged && alertarConversao) {
                revisaoConversaoPvCount++;
                Double refVal = null;
                if (refCompPrice != null) {
                    refVal = roundHalfUp2(refCompPrice);
                } else if (pdPrat != null && pdPrat > 0.02) {
                    refVal = roundHalfUp2(pdPrat);
                }
                Double varVsHist = null;
                if (medianaHist != null && medianaHist > 0.02) {
                    varVsHist = BigDecimal.valueOf(((pConvAvaliado - medianaHist) / medianaHist) * 100.0)
                            .setScale(1, RoundingMode.HALF_UP).doubleValue();
                }
                Map<String, Object> a = new LinkedHashMap<>();
                a.put("recolhaId", id);
                a.put("codArtigo", cod);
                a.put("descricaoArtigo", desc);
                a.put("descricaoArtigoConcorrente", descConc);
                a.put("umv", umv);
                a.put("tipoMarca", tipoMarca);
                a.put("insignia", ins);
                a.put("loja", loja);
                a.put("shopper", shopper);
                a.put("pesoVariavel", pesoVariavel);
                a.put("pesoVariavelPermitido", pesoVariavelPermitido);
                a.put("temRelacaoTabela", temRelacaoTabela);
                a.put("conteudoLiquido", conteudoLiquido);
                a.put("pack", pack);
                a.put("qtdConcTabela", qtdConcTabela);
                a.put("qtdPdTabela", qtdPdTabela);
                a.put("pvpPrateleira", roundHalfUp2(baseReg));
                a.put("pvpPromo", temDesconto ? roundHalfUp2(basePromo) : null);
                a.put("temPromocao", temDesconto);
                a.put("fatorTabela", fatorTabela);
                a.put("racioUnidadesTabela", racioUnidadesTabela);
                a.put("fator", fator);
                a.put("origemConversao", origemConversao);
                a.put("pvpConvertido", pConv);
                a.put("pvpPromoConvertido", pConvPromo);
                a.put("pvpRefAnterior", refVal);
                a.put("variacaoPct", varVsHist);
                a.put("historicoPrecos", histSeries);
                a.put("historicoSemanas", histPoints);
                a.put("historicoResumo", histResumo);
                a.put("medianaHistorica", medianaHist);
                a.put("tipoErro", "REVISAO_CONVERSAO_PV");
                a.put("severidade", sevConversao);
                a.put("diagnostico", notaConversao);
                a.put("observacoes", str(r.get("observacoes")));
                alertas.add(a);
            }
        }

        Map<String, Integer> sevOrder = Map.of("CRITICO", 0, "ALTO", 1, "MEDIO", 2);
        alertas.sort((a, b) -> {
            int sa = sevOrder.getOrDefault(str(a.get("severidade")), 9);
            int sb = sevOrder.getOrDefault(str(b.get("severidade")), 9);
            if (sa != sb) return Integer.compare(sa, sb);
            double va = a.get("variacaoPct") instanceof Number n ? Math.abs(n.doubleValue()) : 0.0;
            double vb = b.get("variacaoPct") instanceof Number n ? Math.abs(n.doubleValue()) : 0.0;
            return Double.compare(vb, va);
        });

        Map<Long, ValidacaoInfo> validatedMap = auditSets.validatedMap();
        int validadosCount = 0;
        int pendingSemPreco = 0;
        int pendingDesvio = 0;
        int pendingOutlierPd = 0;
        int pendingPrecoPdInv = 0;
        int pendingRevisaoPv = 0;
        int pendingTotalAlertas = 0;

        for (Map<String, Object> al : alertas) {
            long rid = al.get("recolhaId") instanceof Number n ? n.longValue() : 0L;
            ValidacaoInfo vInfo = rid > 0 ? validatedMap.get(rid) : null;
            boolean isVal = vInfo != null;
            al.put("validado", isVal);
            if (isVal) {
                al.put("validadoPor", vInfo.por());
                al.put("validadoEm", vInfo.em());
                validadosCount++;
            } else {
                pendingTotalAlertas++;
                switch (str(al.get("tipoErro"))) {
                    case "SEM_PRECO" -> pendingSemPreco++;
                    case "DESVIO_35_PCT" -> pendingDesvio++;
                    case "OUTLIER_INDICE_PD" -> pendingOutlierPd++;
                    case "PRECO_PD_INVALIDO" -> pendingPrecoPdInv++;
                    case "REVISAO_CONVERSAO_PV" -> pendingRevisaoPv++;
                    default -> {}
                }
            }
        }

        int extCount = client != null ? client.totalRecolhasExternas() : 0;
        Map<String, Object> resumo = new LinkedHashMap<>();
        resumo.put("totalRecolhas", rows.size());
        resumo.put("aprovadas", aprovadas.size());
        resumo.put("recolhasEquipaExterna", extCount);
        resumo.put("totalFinalLista", aprovadas.size() + extCount);
        resumo.put("artigosUniversoPd", client != null ? client.artigos().size() : 0);
        resumo.put("recolhasMapeadasPd", mapeadasPdCount);
        resumo.put("semPreco", pendingSemPreco);
        resumo.put("controladasContraAnterior", controladasCount);
        resumo.put("comHistoricoMultiSemana", comHistoricoCount);
        resumo.put("pesoVariavelShopper", pvShopperCount);
        resumo.put("pesoVariavelTabela", pvTabelaCount);
        resumo.put("revisoesConversaoPv", pendingRevisaoPv);
        resumo.put("fatoresErradosAutoCorrigidos", fatorErradoAutoCount);
        resumo.put("desvios35Pct", pendingDesvio);
        resumo.put("outliersIndicePd", pendingOutlierPd);
        resumo.put("precosPdInvalidos", pendingPrecoPdInv);
        resumo.put("arredondamentosCorrigidos", arredondamentoCount);
        resumo.put("validados", validadosCount);
        resumo.put("totalAlertas", pendingTotalAlertas);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("semana", semana);
        out.put("semanaReferencia", previousSemana(semana));
        out.put("historicoSemanasLabels", histLabels);
        out.put("ficheiroReferencia", ref != null ? ref.refKey() : "");
        out.put("ficheiroCliente", client != null ? client.clientKey() : "");
        out.put("resumo", resumo);
        out.put("alertas", alertas);
        out.put("_aprovadas", aprovadas);
        return out;
    }

    @GetMapping("/ficheiros-cliente")
    public ResponseEntity<?> listarFicheirosCliente(
            @RequestParam(required = false) String semana,
            Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) {
            return ResponseEntity.status(401).body(Map.of("error", "Não autenticado"));
        }
        try {
            List<DriveEntryDTO> files = listClientFilesInternal();
            String recommended = "";
            if (semana != null && !semana.isBlank()) {
                for (DriveEntryDTO f : files) {
                    if (matchesSemanaFilename(f.getName(), semana)) {
                        recommended = f.getKey();
                        break;
                    }
                }
            }
            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("folder", CLIENT_FOLDER);
            resp.put("semana", semana == null ? "" : semana);
            resp.put("recommendedKey", recommended);
            resp.put("files", files);
            return ResponseEntity.ok(resp);
        } catch (Exception e) {
            return ResponseEntity.internalServerError()
                    .body(Map.of("error", "Erro ao listar pasta Recolhas Preço Pingo Doce: " + e.getMessage()));
        }
    }

    @PostMapping("/analisar")
    public ResponseEntity<?> analisar(
            @RequestParam String semana,
            @RequestParam(required = false, defaultValue = "AUTO") String clientKey,
            Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) {
            return ResponseEntity.status(401).body(Map.of("error", "Não autenticado"));
        }
        try {
            String effectiveClientKey = resolveClientKey(semana, clientKey);
            ClientCacheEntry client = effectiveClientKey.isEmpty() ? null : loadClientFile(effectiveClientKey);
            List<Map<String, Object>> rows = fetchRecolhasSemana(semana);
            RefCacheEntry ref = loadRefForPreviousWeek(semana);
            Map<String, Object> result = runAnalysisInternal(semana, rows, ref, client, true, auth.getName());
            result.remove("_aprovadas");
            return ResponseEntity.ok(result);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError()
                    .body(Map.of("error", "Erro ao compilar/analisar semana " + semana + ": " + e.getMessage()));
        }
    }

    @PostMapping("/gerar-xlsx")
    @SuppressWarnings("unchecked")
    public ResponseEntity<?> gerarXlsx(
            @RequestParam String semana,
            @RequestParam(required = false, defaultValue = "dados_shopping") String tipo,
            @RequestParam(required = false, defaultValue = "AUTO") String clientKey,
            Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) {
            return ResponseEntity.status(401).body(Map.of("error", "Não autenticado"));
        }
        List<Path> tempFiles = new ArrayList<>();
        try {
            String effectiveClientKey = resolveClientKey(semana, clientKey);
            boolean isRelatorioFinal = "relatorio_final".equalsIgnoreCase(tipo);
            if (isRelatorioFinal && effectiveClientKey.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of(
                        "error",
                        "Para gerar o Relatório Oficial (_mudança.xlsx com as 8 folhas oficiais), carregue ou selecione primeiro o ficheiro da cliente na pasta 'Recolhas Preço Pingo Doce'."
                ));
            }

            ClientCacheEntry client = effectiveClientKey.isEmpty() ? null : loadClientFile(effectiveClientKey);
            List<Map<String, Object>> rows = fetchRecolhasSemana(semana);
            RefCacheEntry ref = loadRefForPreviousWeek(semana);
            Map<String, Object> analysis = runAnalysisInternal(semana, rows, ref, client, true, auth.getName());
            List<Map<String, Object>> aprovadas = (List<Map<String, Object>>) analysis.get("_aprovadas");
            List<Map<String, Object>> alertas = (List<Map<String, Object>>) analysis.get("alertas");
            List<Map<String, Object>> alertasPendentes = alertas == null
                    ? List.of()
                    : alertas.stream().filter(a -> !Boolean.TRUE.equals(a.get("validado"))).toList();
            Object histLabels = analysis.getOrDefault("historicoSemanasLabels", List.of());

            Path payloadTmp = Files.createTempFile("comp_payload_", ".json");
            tempFiles.add(payloadTmp);
            objectMapper.writeValue(payloadTmp.toFile(), Map.of(
                    "semana", semana,
                    "historicoSemanasLabels", histLabels,
                    "aprovadas", aprovadas,
                    "alertas", alertasPendentes
            ));

            Path outTmp = Files.createTempFile("comp_out_", ".xlsx");
            tempFiles.add(outTmp);

            String wNum = weekNum(semana);
            String year = semana.length() >= 4 ? semana.substring(0, 4) : "2026";
            String filename;
            String objectKey;
            Map<String, Object> pyMeta = Map.of();

            if (isRelatorioFinal) {
                Path clientTmp = Files.createTempFile("comp_client_", ".xlsx");
                tempFiles.add(clientTmp);
                Files.write(clientTmp, storageService.readObjectBytes(effectiveClientKey));

                List<String> pyArgs = new ArrayList<>();
                pyArgs.add("build-relatorio-final");
                pyArgs.add(payloadTmp.toAbsolutePath().toString());
                pyArgs.add(clientTmp.toAbsolutePath().toString());
                pyArgs.add(outTmp.toAbsolutePath().toString());

                // 7 semanas anteriores: da mais antiga (W-7) para a mais recente (W-1)
                for (int step = 7; step >= 1; step--) {
                    String hSem = stepBackSemana(semana, step);
                    String hKey = findExistingReportKeyForWeek(hSem);
                    if (!hKey.isEmpty() && hKey.contains("RELATORIO_")) {
                        Path hTmp = Files.createTempFile("comp_hist_" + hSem + "_", ".xlsx");
                        tempFiles.add(hTmp);
                        Files.write(hTmp, storageService.readObjectBytes(hKey));
                        pyArgs.add(hTmp.toAbsolutePath().toString());
                    } else {
                        pyArgs.add("-");
                    }
                }

                String pyOut = runPythonCommand(pyArgs, 10);
                pyMeta = objectMapper.readValue(pyOut, new TypeReference<>() {});
                filename = officialRelatorioFilename(semana);
                objectKey = officialRelatorioObjectKey(semana);
            } else {
                String pyOut = runPythonCommand(List.of(
                        "build-dados-shopping",
                        payloadTmp.toAbsolutePath().toString(),
                        outTmp.toAbsolutePath().toString()
                ), 5);
                pyMeta = objectMapper.readValue(pyOut, new TypeReference<>() {});
                filename = "W" + wNum + " " + year + " Dados Shopping.xlsx";
                objectKey = COMPILED_PREFIX + filename;
            }

            byte[] xlsxBytes = Files.readAllBytes(outTmp);
            if (isRelatorioFinal) {
                try {
                    if (storageService.statObjectOrNull(objectKey) != null) {
                        String backupKey = BACKUPS_PREFIX
                                + filename.replace(".xlsx", "_" + BACKUP_TS_FMT.format(Instant.now()) + ".xlsx");
                        storageService.copyObject(objectKey, backupKey);
                    }
                } catch (Exception ignored) {
                    // Se ainda não existir versão anterior, prossegue normalmente
                }
            }
            storageService.uploadBytes(
                    objectKey,
                    xlsxBytes,
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            );
            refCache.remove(objectKey);

            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("semana", semana);
            resp.put("tipo", isRelatorioFinal ? "relatorio_final" : "dados_shopping");
            resp.put("filename", filename);
            resp.put("objectKey", objectKey);
            resp.put("ficheiroCliente", effectiveClientKey);
            resp.put("totalAprovados", aprovadas.size());
            resp.put("recolhasEquipaExterna", client != null ? client.totalRecolhasExternas() : 0);
            resp.put("totalFinalLista", pyMeta.getOrDefault("totalLista",
                    aprovadas.size() + (client != null ? client.totalRecolhasExternas() : 0)));
            resp.put("totalArtigosPvp", pyMeta.getOrDefault("totalArtigosPvp", 0));
            if (pyMeta.containsKey("sheets")) {
                resp.put("sheets", pyMeta.get("sheets"));
            }
            if (pyMeta.containsKey("recuperadosHistoricoPd")) {
                resp.put("recuperadosHistoricoPd", pyMeta.get("recuperadosHistoricoPd"));
            }
            if (pyMeta.containsKey("excluidosPrecoPdInvalido")) {
                resp.put("excluidosPrecoPdInvalido", pyMeta.get("excluidosPrecoPdInvalido"));
            }
            Map<String, Object> resumoMap = (Map<String, Object>) analysis.getOrDefault("resumo", Map.of());
            resp.put("fatoresErradosAutoCorrigidos", resumoMap.getOrDefault("fatoresErradosAutoCorrigidos", 0));
            resp.put("totalAlertasRestantes", alertasPendentes.size());
            resp.put("generatedBy", auth.getName());
            resp.put("generatedAt", Instant.now().toString());
            return ResponseEntity.ok(resp);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError()
                    .body(Map.of("error", "Erro ao gerar XLSX (" + tipo + "): " + e.getMessage()));
        } finally {
            for (Path p : tempFiles) {
                try { Files.deleteIfExists(p); } catch (Exception ignored) {}
            }
        }
    }

    @GetMapping("/download")
    public ResponseEntity<?> download(
            @RequestParam(required = false) String semana,
            @RequestParam(required = false) String key,
            Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) {
            return ResponseEntity.status(401).body(Map.of("error", "Não autenticado"));
        }
        try {
            String objectKey;
            String filename;
            if (key != null && !key.isBlank()) {
                if (!key.startsWith(OFFICIAL_PREFIX) || key.contains("..")) {
                    return ResponseEntity.badRequest().body(Map.of("error", "Chave de download inválida."));
                }
                objectKey = key;
                int slash = key.lastIndexOf('/');
                filename = slash >= 0 ? key.substring(slash + 1) : key;
            } else {
                String sem = semana == null ? "" : semana;
                String wNum = weekNum(sem);
                String year = sem.length() >= 4 ? sem.substring(0, 4) : "2026";
                filename = "W" + wNum + " " + year + " Dados Shopping.xlsx";
                objectKey = COMPILED_PREFIX + filename;
            }
            MinioStorageService.DownloadedObject obj = storageService.downloadObject(objectKey);
            String encodedFilename = java.net.URLEncoder.encode(filename, StandardCharsets.UTF_8).replace("+", "%20");
            String asciiFallback = filename.replace("ç", "c").replace("Ç", "C");
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION,
                            "attachment; filename=\"" + asciiFallback + "\"; filename*=UTF-8''" + encodedFilename)
                    .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                    .contentLength(obj.size())
                    .body(new InputStreamResource(obj.stream()));
        } catch (Exception e) {
            return ResponseEntity.status(404)
                    .body(Map.of("error", "Ficheiro compilado não encontrado: " + e.getMessage()));
        }
    }

    @PostMapping("/validar/{recolhaId}")
    public ResponseEntity<?> validarAlerta(
            @PathVariable Long recolhaId,
            @RequestParam String semana,
            @RequestParam(required = false, defaultValue = "true") boolean validado,
            Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) {
            return ResponseEntity.status(401).body(Map.of("error", "Não autenticado"));
        }
        if (recolhaId == null || recolhaId <= 0 || semana == null || semana.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "recolhaId e semana são obrigatórios."));
        }
        ensureAuditTable();
        String user = auth.getName() != null ? auth.getName() : "utilizador";
        String cod = "";
        String ins = "";
        String loja = "";
        String snap = "";
        try {
            List<Map<String, Object>> rows = jdbc.queryForList("""
                    SELECT r.codigo_artigo, COALESCE(l.insignia, '') AS insignia, COALESCE(l.loja, '') AS loja,
                           r.preco_regular, r.preco_convertido
                    FROM cabaz_recolha r
                    LEFT JOIN lojas_insignias l ON l.id = r.loja_insignia_id
                    WHERE r.id = ?
                    """, recolhaId);
            if (!rows.isEmpty()) {
                Map<String, Object> r0 = rows.get(0);
                cod = str(r0.get("codigo_artigo"));
                ins = str(r0.get("insignia"));
                loja = str(r0.get("loja"));
                snap = String.format(Locale.ROOT, "{precoRegular=%s, precoConvertido=%s}",
                        str(r0.get("preco_regular")), str(r0.get("preco_convertido")));
            }
        } catch (Exception ignored) {
        }
        String acao = validado ? "VALIDAR" : "DESVALIDAR";
        String msg = validado ? "Alerta validado manualmente na compilação" : "Validação removida (alerta reaberto)";
        jdbc.update(
                "INSERT INTO cabaz_recolha_audit (recolha_id, semana, codigo_artigo, insignia, loja, acao, editado_por, valores_anteriores, valores_novos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                recolhaId, semana.trim(), cod, ins, loja, acao, user, snap, msg
        );
        return ResponseEntity.ok(Map.of(
                "recolhaId", recolhaId,
                "semana", semana.trim(),
                "validado", validado,
                "validadoPor", user
        ));
    }

    @GetMapping("/audit-logs")
    public ResponseEntity<?> auditLogs(@RequestParam(required = false) String semana, Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) {
            return ResponseEntity.status(401).body(Map.of("error", "Não autenticado"));
        }
        ensureAuditTable();
        String sql = (semana != null && !semana.isBlank())
                ? "SELECT id, recolha_id AS \"recolhaId\", semana, codigo_artigo AS \"codigoArtigo\", insignia, loja, acao, editado_por AS \"editadoPor\", editado_em AS \"editadoEm\", valores_anteriores AS \"valoresAnteriores\", valores_novos AS \"valoresNovos\" FROM cabaz_recolha_audit WHERE semana = ? ORDER BY editado_em DESC LIMIT 200"
                : "SELECT id, recolha_id AS \"recolhaId\", semana, codigo_artigo AS \"codigoArtigo\", insignia, loja, acao, editado_por AS \"editadoPor\", editado_em AS \"editadoEm\", valores_anteriores AS \"valoresAnteriores\", valores_novos AS \"valoresNovos\" FROM cabaz_recolha_audit ORDER BY editado_em DESC LIMIT 200";
        List<Map<String, Object>> logs = (semana != null && !semana.isBlank())
                ? jdbc.queryForList(sql, semana)
                : jdbc.queryForList(sql);
        return ResponseEntity.ok(logs);
    }
}
