package com.promoscanner.controller;

import com.promoscanner.dto.DriveEntryDTO;
import com.promoscanner.dto.DriveListResponseDTO;
import com.promoscanner.service.MinioStorageService;
import org.apache.poi.openxml4j.opc.OPCPackage;
import org.apache.poi.openxml4j.opc.PackageAccess;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.util.IOUtils;
import org.apache.poi.util.XMLHelper;
import org.apache.poi.xssf.eventusermodel.ReadOnlySharedStringsTable;
import org.apache.poi.xssf.eventusermodel.XSSFReader;
import org.apache.poi.xssf.eventusermodel.XSSFSheetXMLHandler;
import org.apache.poi.xssf.model.StylesTable;
import org.apache.poi.xssf.usermodel.XSSFComment;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.*;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;
import org.xml.sax.XMLReader;

import javax.xml.parsers.DocumentBuilderFactory;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * API JSON para o Relatório Web (HTML) do Backoffice.
 * Usa leitura SAX streaming (XSSFReader) para ignorar LISTA HISTORICO e processar
 * apenas PVP e LISTA DETALHADA com <20MB de RAM em ~1 segundo (com cache por versão).
 */
@RestController
@RequestMapping("/api/backoffice/relatorio-web")
@CrossOrigin(origins = "*")
public class RelatorioWebController {

    private static final String SHEET_PVP = "PVP POR ARTIGO PROMO=\"_\"";
    private static final String SHEET_LISTA = "LISTA DETALHADA LEVANTAMENTOS";
    public static final String WEB_PREFIX = "Relatorios-Oficiais/web/";
    public static final String CLIENTE_PREFIX = "Relatorios-Oficiais/cliente/";

    private final MinioStorageService storageService;
    private final String reportWebBaseUrl;

    private final Map<String, String> cachedVersions = new java.util.concurrent.ConcurrentHashMap<>();
    private final Map<String, Map<String, Object>> cachedPayloads = new java.util.concurrent.ConcurrentHashMap<>();

    public RelatorioWebController(MinioStorageService storageService) {
        this(storageService, "https://relatorios.levelsourcelda.com");
    }

    @Autowired
    public RelatorioWebController(
            MinioStorageService storageService,
            @Value("${app.report-web.base-url:${REPORT_WEB_BASE_URL:https://relatorios.levelsourcelda.com}}") String reportWebBaseUrl) {
        this.storageService = storageService;
        this.reportWebBaseUrl = (reportWebBaseUrl == null || reportWebBaseUrl.isBlank())
                ? "https://relatorios.levelsourcelda.com"
                : reportWebBaseUrl.trim().replaceAll("/+$", "");
        IOUtils.setByteArrayMaxOverride(300_000_000);
    }

    static boolean isClientSsoAuth(Authentication auth) {
        if (auth == null || auth.getAuthorities() == null) {
            return false;
        }
        boolean hasReportViewer = false;
        for (GrantedAuthority ga : auth.getAuthorities()) {
            String role = ga.getAuthority();
            if ("ROLE_ADMIN".equals(role) || "ROLE_OPERATOR".equals(role) || "ROLE_VIEWER".equals(role)) {
                return false;
            }
            if ("ROLE_REPORT_VIEWER".equals(role)) {
                hasReportViewer = true;
            }
        }
        return hasReportViewer;
    }

    private List<String> validateReportSheets(String sourceKey) throws Exception {
        Set<String> foundSheets = new HashSet<>();
        try (InputStream raw = storageService.downloadObject(sourceKey).stream();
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
        List<String> missing = new ArrayList<>();
        if (!foundSheets.contains(SHEET_LISTA)) missing.add(SHEET_LISTA);
        if (!foundSheets.contains(SHEET_PVP)) missing.add(SHEET_PVP);
        return missing;
    }

    @PostMapping("/publicar")
    public ResponseEntity<?> publicarWeb(
            @RequestBody(required = false) Map<String, String> body,
            Authentication auth) {
        if (isClientSsoAuth(auth)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Sem permissões para publicar relatórios."));
        }
        return publishToPrefix(body, WEB_PREFIX, "published_bo", "webKey");
    }

    @PostMapping("/publicar-cliente")
    public ResponseEntity<?> publicarCliente(
            @RequestBody(required = false) Map<String, String> body,
            Authentication auth) {
        if (isClientSsoAuth(auth)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Sem permissões para publicar relatórios."));
        }
        return publishToPrefix(body, CLIENTE_PREFIX, "published_cliente", "clienteKey");
    }

    private ResponseEntity<?> publishToPrefix(
            Map<String, String> body,
            String targetPrefix,
            String statusLabel,
            String keyField) {
        String sourceKey = body == null ? null : body.get("sourceKey");
        if (sourceKey == null || sourceKey.isBlank() || !sourceKey.toLowerCase(Locale.ROOT).endsWith(".xlsx")) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "sourceKey inválido (deve ser um ficheiro .xlsx)"));
        }
        try {
            DriveEntryDTO stat = storageService.statObjectOrNull(sourceKey);
            if (stat == null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("error", "Ficheiro não encontrado: " + sourceKey));
            }
            List<String> missing = validateReportSheets(sourceKey);
            if (!missing.isEmpty()) {
                return ResponseEntity.badRequest()
                        .body(Map.of(
                                "error", "O ficheiro .xlsx não contém as folhas obrigatórias do relatório",
                                "missingSheets", missing
                        ));
            }
            String semanaInput = body.get("semana");
            Integer weekNum = extractWeekNumber(semanaInput);
            if (weekNum == null) weekNum = extractWeekNumber(stat.getName());
            if (weekNum == null) {
                return ResponseEntity.badRequest()
                        .body(Map.of("error", "Não foi possível identificar o número da semana (ex.: 47, 48, 202651)."));
            }
            String targetKey = String.format("%sSEMANA_%02d.xlsx", targetPrefix, weekNum);
            storageService.copyObject(sourceKey, targetKey);
            cachedPayloads.remove(targetKey);
            cachedVersions.remove(targetKey);

            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("status", statusLabel);
            resp.put("semanaNum", weekNum);
            resp.put("sourceKey", sourceKey);
            resp.put(keyField, targetKey);
            resp.put("portalBaseUrl", reportWebBaseUrl);
            return ResponseEntity.ok(resp);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao publicar relatório: " + e.getMessage()));
        }
    }

    private void addWeeksFromPrefix(String prefix, TreeMap<Integer, Map<String, Object>> byWeek, boolean skipGenerated3Abas) throws Exception {
        DriveListResponseDTO list = storageService.listObjects(prefix);
        if (list == null || list.getFiles() == null) return;
        for (DriveEntryDTO f : list.getFiles()) {
            String fname = f.getName();
            if (fname == null || !fname.toLowerCase(Locale.ROOT).endsWith(".xlsx")) continue;
            if (skipGenerated3Abas && (fname.toLowerCase(Locale.ROOT).contains("_3abas")
                    || fname.matches("20\\d{4}_20\\d{6}_\\d{6}\\.xlsx"))) {
                continue;
            }
            Integer w = extractWeekNumber(fname);
            if (w == null || byWeek.containsKey(w)) continue;
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("semanaNum", w);
            item.put("semanaLabel", String.valueOf(w));
            item.put("key", f.getKey());
            item.put("name", fname);
            item.put("updatedAt", f.getLastModified());
            item.put("atual", false);
            byWeek.put(w, item);
        }
    }

    @GetMapping("/semanas")
    public ResponseEntity<?> getSemanas(
            @RequestParam(value = "escopo", required = false) String escopo,
            Authentication auth) {
        try {
            boolean clienteOnly = isClientSsoAuth(auth) || "cliente".equalsIgnoreCase(escopo);
            TreeMap<Integer, Map<String, Object>> byWeek = new TreeMap<>();

            if (clienteOnly) {
                // Portal externo da cliente (cPanel SSO): mostra EXCLUSIVAMENTE relatórios publicados pelo botão 'Publicar' (ícone globo)
                addWeeksFromPrefix(CLIENTE_PREFIX, byWeek, false);
            } else {
                // Backoffice interno: 1) Publicar BO (web/), 2) Publicar Cliente (cliente/), 3) Histórico oficial (historico/)
                addWeeksFromPrefix(WEB_PREFIX, byWeek, false);
                addWeeksFromPrefix(CLIENTE_PREFIX, byWeek, false);
                addWeeksFromPrefix(RelatorioPowerBiController.HISTORY_PREFIX, byWeek, true);
            }

            if (!byWeek.isEmpty()) {
                byWeek.lastEntry().getValue().put("atual", true);
            }

            return ResponseEntity.ok(Map.of("items", new ArrayList<>(byWeek.values())));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao listar semanas: " + e.getMessage()));
        }
    }

    static Integer extractWeekNumber(String name) {
        if (name == null || name.isBlank()) return null;
        String t = name.trim();
        if (t.matches("\\d{1,2}")) {
            return Integer.parseInt(t);
        }
        java.util.regex.Matcher mIso = java.util.regex.Pattern.compile("20\\d{2}(\\d{2})").matcher(t);
        if (mIso.find()) {
            return Integer.parseInt(mIso.group(1));
        }
        java.util.regex.Matcher mW = java.util.regex.Pattern.compile("(?i)(?:W|semana[_\\s-]?)(\\d{1,2})").matcher(t);
        if (mW.find()) {
            return Integer.parseInt(mW.group(1));
        }
        return null;
    }

    static String resolveEffectiveSemana(String fileName, String targetKey, String sheetSemana, String listaSemana) {
        String cleanSheet = cleanSemanaToken(sheetSemana);
        String cleanLista = cleanSemanaToken(listaSemana);

        Integer fileWeek = extractWeekNumber(fileName);
        if (fileWeek == null) {
            fileWeek = extractWeekNumber(targetKey);
        }
        if (fileWeek != null && fileWeek >= 1 && fileWeek <= 53) {
            Integer year = extractExplicitYear(fileName);
            if (year == null) {
                year = extractExplicitYear(targetKey);
            }
            if (year == null && cleanLista.matches("20\\d{2}\\d{2}")) {
                int lYear = Integer.parseInt(cleanLista.substring(0, 4));
                int lWeek = Integer.parseInt(cleanLista.substring(4, 6));
                if (lWeek == fileWeek) {
                    year = lYear;
                } else if (fileWeek == 1 && lWeek >= 52) {
                    year = lYear + 1;
                } else {
                    year = lYear;
                }
            }
            if (year == null && cleanSheet.matches("20\\d{2}\\d{2}")) {
                int sYear = Integer.parseInt(cleanSheet.substring(0, 4));
                int sWeek = Integer.parseInt(cleanSheet.substring(4, 6));
                if (fileWeek == 1 && sWeek >= 52) {
                    year = sYear + 1;
                } else {
                    year = sYear;
                }
            }
            if (year == null) {
                year = java.time.Year.now().getValue();
            }
            return String.format("%04d%02d", year, fileWeek);
        }
        if (!cleanSheet.isBlank()) return cleanSheet;
        return cleanLista;
    }

    private static String cleanSemanaToken(String raw) {
        if (raw == null) return "";
        String s = raw.trim();
        if (s.endsWith(".0")) {
            s = s.substring(0, s.length() - 2);
        }
        return s;
    }

    private static Integer extractExplicitYear(String text) {
        if (text == null || text.isBlank()) return null;
        java.util.regex.Matcher mIso = java.util.regex.Pattern.compile("(20\\d{2})\\d{2}").matcher(text);
        if (mIso.find()) {
            return Integer.parseInt(mIso.group(1));
        }
        java.util.regex.Matcher mYear = java.util.regex.Pattern.compile("(?<!\\d)(20\\d{2})(?!\\d)").matcher(text);
        if (mYear.find()) {
            return Integer.parseInt(mYear.group(1));
        }
        return null;
    }

    @GetMapping("/dados")
    public ResponseEntity<?> getDados(
            @RequestParam(value = "refresh", defaultValue = "false") boolean forceRefresh,
            @RequestParam(value = "key", required = false) String key,
            @RequestParam(value = "escopo", required = false) String escopo,
            Authentication auth) {
        try {
            boolean clienteOnly = isClientSsoAuth(auth) || "cliente".equalsIgnoreCase(escopo);
            String targetKey;
            if (key != null && !key.isBlank()) {
                targetKey = key.trim();
            } else if (clienteOnly) {
                TreeMap<Integer, Map<String, Object>> byWeek = new TreeMap<>();
                addWeeksFromPrefix(CLIENTE_PREFIX, byWeek, false);
                if (byWeek.isEmpty()) {
                    return ResponseEntity.status(HttpStatus.NOT_FOUND)
                            .body(Map.of("error", "Ainda não existem relatórios publicados para o Portal Cliente."));
                }
                targetKey = String.valueOf(byWeek.lastEntry().getValue().get("key"));
            } else {
                targetKey = RelatorioPowerBiController.PUBLISHED_KEY;
            }

            if (!targetKey.startsWith("Relatorios-Oficiais/") || !targetKey.toLowerCase(Locale.ROOT).endsWith(".xlsx") || targetKey.contains("..")) {
                return ResponseEntity.badRequest().body(Map.of("error", "Chave de relatório inválida."));
            }
            if (clienteOnly && !targetKey.startsWith(CLIENTE_PREFIX)) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN)
                        .body(Map.of("error", "Este relatório não está publicado para acesso externo."));
            }

            DriveEntryDTO stat = storageService.statObjectOrNull(targetKey);
            if (stat == null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("error", "Relatório não encontrado: " + targetKey));
            }
            String versionKey = stat.getSize() + "|" + stat.getLastModified();
            if (!forceRefresh && versionKey.equals(cachedVersions.get(targetKey)) && cachedPayloads.containsKey(targetKey)) {
                return ResponseEntity.ok(cachedPayloads.get(targetKey));
            }

            byte[] bytes = storageService.readObjectBytes(targetKey);
            Map<String, Object> parsed = parseStreaming(bytes, stat, targetKey);
            if (cachedPayloads.size() >= 4) {
                cachedPayloads.clear();
                cachedVersions.clear();
            }
            cachedVersions.put(targetKey, versionKey);
            cachedPayloads.put(targetKey, parsed);
            return ResponseEntity.ok(parsed);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao processar relatório para Web: " + e.getMessage()));
        }
    }

    private Map<String, Object> parseStreaming(byte[] bytes, DriveEntryDTO stat, String targetKey) throws Exception {
        List<Map<String, Object>> artigos = new ArrayList<>();
        List<Map<String, Object>> levantamentos = new ArrayList<>();
        String[] semanaHolder = new String[]{""};
        String[] listaSemanaHolder = new String[]{""};

        Path tmp = Files.createTempFile("relatorio_web_", ".xlsx");
        try {
            Files.write(tmp, bytes);
            try (OPCPackage pkg = OPCPackage.open(tmp.toFile(), PackageAccess.READ)) {
            ReadOnlySharedStringsTable strings = new ReadOnlySharedStringsTable(pkg);
            XSSFReader reader = new XSSFReader(pkg);
            StylesTable styles = reader.getStylesTable();
            XSSFReader.SheetIterator iter = (XSSFReader.SheetIterator) reader.getSheetsData();

            while (iter.hasNext()) {
                try (InputStream sheetStream = iter.next()) {
                    String name = iter.getSheetName();
                    if (SHEET_PVP.equals(name)) {
                        processSheet(styles, strings, sheetStream, (rowNum, cols, headers) -> {
                            String chave = getStr(cols, headers, "CHAVE_RELACIONAL", 0);
                            if (chave.isBlank()) return;
                            if (semanaHolder[0].isBlank()) {
                                semanaHolder[0] = getStr(cols, headers, "Semana", -1);
                            }
                            Map<String, Object> a = new LinkedHashMap<>();
                            a.put("chave", chave);
                            a.put("codigo", getStr(cols, headers, "Cod. Artigo", 9));
                            a.put("descricao", getStr(cols, headers, "Descrição do Artigo", 10));
                            a.put("umv", getStr(cols, headers, "UMV", 11));
                            a.put("tipoMarca", getStr(cols, headers, "Tipo de Marca", 8));
                            a.put("codArea", getStr(cols, headers, "Cod. Área", 2));
                            a.put("area", getStr(cols, headers, "Desc. Área", 3));
                            a.put("codDivisao", getStr(cols, headers, "Cod. Divisão", 4));
                            a.put("divisao", getStr(cols, headers, "Divisão", 5));
                            a.put("categoria", getStr(cols, headers, "Categoria", 6));
                            a.put("subCategoria", getStr(cols, headers, "Sub-Categoria", 7));
                            String gestor = getStr(cols, headers, "GESTOR CATEGORIA", -1);
                            if (gestor.isBlank()) gestor = getStr(cols, headers, "Gestor de Categoria", 1);
                            a.put("gestor", gestor);
                            a.put("diretor", getStr(cols, headers, "DIRETOR", -1));
                            a.put("peso", getNum(cols, headers, "PESO", -1));
                            a.put("pd", getNum(cols, headers, "PD", -1));

                            Map<String, Double> precos = new LinkedHashMap<>();
                            precos.put("CNT", getNum(cols, headers, "CNT", -1));
                            precos.put("LIDL", getNum(cols, headers, "LIDL", -1));
                            precos.put("MCD", getNum(cols, headers, "MCD", -1));
                            precos.put("AUCHAN", getNum(cols, headers, "AUCHAN", -1));
                            precos.put("ITM", getNum(cols, headers, "ITM", -1));
                            precos.put("ALDI", getNum(cols, headers, "ALDI", -1));
                            a.put("precos", precos);

                            Map<String, Boolean> promos = new LinkedHashMap<>();
                            promos.put("PD", isPromoRaw(cols, headers, "PD"));
                            promos.put("CNT", isPromoRaw(cols, headers, "CNT"));
                            promos.put("LIDL", isPromoRaw(cols, headers, "LIDL"));
                            promos.put("MCD", isPromoRaw(cols, headers, "MCD"));
                            promos.put("AUCHAN", isPromoRaw(cols, headers, "AUCHAN"));
                            promos.put("ITM", isPromoRaw(cols, headers, "ITM"));
                            promos.put("ALDI", isPromoRaw(cols, headers, "ALDI"));
                            a.put("promos", promos);

                            Map<String, Boolean> convertido = new LinkedHashMap<>();
                            convertido.put("CNT", isConv(cols, headers, "Preço CNT convertido? "));
                            convertido.put("LIDL", isConv(cols, headers, "Preço LIDL convertido? "));
                            convertido.put("MCD", isConv(cols, headers, "Preço MERCAD convertido? "));
                            a.put("convertido", convertido);

                            Map<String, Double> vars = new LinkedHashMap<>();
                            vars.put("CNT", getNum(cols, headers, "VAR PD CNT", -1));
                            vars.put("LIDL", getNum(cols, headers, "VAR PD LIDL", -1));
                            vars.put("MCD", getNum(cols, headers, "VAR PD MCD", -1));
                            vars.put("AUCHAN", getNum(cols, headers, "VAR PD AUCHAN", -1));
                            vars.put("ITM", getNum(cols, headers, "VAR PD ITM", -1));
                            vars.put("ALDI", getNum(cols, headers, "VAR PD ALDI", -1));
                            a.put("vars", vars);

                            Map<String, Integer> semHel = new LinkedHashMap<>();
                            semHel.put("CNT", getInt(cols, headers, "Nº SEMANAS HEL - CNT", -1));
                            semHel.put("LIDL", getInt(cols, headers, "Nº SEMANAS HEL - LIDL", -1));
                            semHel.put("MCD", getInt(cols, headers, "Nº SEMANAS HEL - MCD", -1));
                            a.put("semanasHel", semHel);

                            Map<String, List<Double>> historico = new LinkedHashMap<>();
                            for (String prefix : List.of("PD", "CNT", "LIDL", "MCD", "AUCHAN", "ITM", "ALDI")) {
                                List<Double> wks = new ArrayList<>(7);
                                for (int w = 9; w <= 15; w++) {
                                    wks.add(getNum(cols, headers, prefix + w, -1));
                                }
                                historico.put(prefix, wks);
                            }
                            a.put("historico", historico);

                            // Colunas exatas de numerador/denominador usadas pelas medidas DAX do Power BI (Highs.tmdl)
                            // [totN, totD, mddN, mddD, mdfN, mdfD]
                            Map<String, double[]> idxCols = new LinkedHashMap<>();
                            idxCols.put("CNT", new double[]{
                                    getNumZero(cols, 208), getNumZero(cols, 184),
                                    getNumZero(cols, 209), getNumZero(cols, 185),
                                    getNumZero(cols, 210), getNumZero(cols, 186)
                            });
                            idxCols.put("LIDL", new double[]{
                                    getNumZero(cols, 220), getNumZero(cols, 196),
                                    getNumZero(cols, 221), getNumZero(cols, 197),
                                    getNumZero(cols, 222), getNumZero(cols, 198)
                            });
                            idxCols.put("MCD", new double[]{
                                    getNumZero(cols, 224), getNumZero(cols, 200),
                                    getNumZero(cols, 225), getNumZero(cols, 201),
                                    getNumZero(cols, 226), getNumZero(cols, 202)
                            });
                            idxCols.put("AUCHAN", new double[]{
                                    getNumZero(cols, 216), getNumZero(cols, 192),
                                    getNumZero(cols, 217), getNumZero(cols, 193),
                                    getNumZero(cols, 218), getNumZero(cols, 194)
                            });
                            idxCols.put("ITM", new double[]{
                                    getNumZero(cols, 212), getNumZero(cols, 188),
                                    getNumZero(cols, 213), getNumZero(cols, 189),
                                    getNumZero(cols, 214), getNumZero(cols, 190)
                            });
                            idxCols.put("ALDI", new double[]{
                                    getNumZero(cols, 230), getNumZero(cols, 204),
                                    getNumZero(cols, 231), getNumZero(cols, 205),
                                    getNumZero(cols, 232), getNumZero(cols, 206)
                            });
                            a.put("idx", idxCols);

                            artigos.add(a);
                        });
                    } else if (SHEET_LISTA.equals(name)) {
                        processSheet(styles, strings, sheetStream, (rowNum, cols, headers) -> {
                            if (levantamentos.size() >= 15000) return;
                            String chave = getStr(cols, headers, "CHAVE_RELACIONAL", 9);
                            if (chave.isBlank()) return;
                            Map<String, Object> l = new LinkedHashMap<>();
                            l.put("chave", chave);
                            l.put("semana", getStr(cols, headers, "Semana", 1));
                            l.put("codigo", getStr(cols, headers, "Codigo do  Artigo", 4));
                            l.put("descricao", getStr(cols, headers, "Descricao Artigo", 5));
                            l.put("umv", getStr(cols, headers, "UMV", 6));
                            l.put("tipoMarca", getStr(cols, headers, "Marca Shopping", 7));
                            l.put("insignia", normalizeInsignia(getStr(cols, headers, "Descrição insignia", 8)));
                            l.put("loja", getStr(cols, headers, "Descrição de Loja", 10));
                            l.put("pvpPrateleira", getNum(cols, headers, "PVP Conc. Prateleira", 20));
                            l.put("pvpConvertido", getNum(cols, headers, "PVP Conc. Convertido", 21));
                            Double pvpPromo = getNum(cols, headers, "PVP Conc. c/ Promo", 14);
                            Double pvpConvPromo = getNum(cols, headers, "PVP Conc. Convertido c/ Promo", 15);
                            l.put("pvpPromo", pvpPromo);
                            l.put("pvpConvPromo", pvpConvPromo);
                            l.put("pvpPdPromo", getNum(cols, headers, "PVP PD c/ Promo", 51));
                            l.put("pvpPdPrat", getNum(cols, headers, "PVP PD Prateleira", 52));
                            String obs = getStr(cols, headers, "Desc_OBS", 26);
                            Integer pConcFlag = getInt(cols, headers, "Promoção Concorrência", 55);
                            Integer pPdFlag = getInt(cols, headers, "Promoção PD", 54);
                            boolean isPromoConc = "Promoção".equalsIgnoreCase(obs)
                                    || (pConcFlag != null && pConcFlag == 1);
                            boolean isPromoPd = pPdFlag != null && pPdFlag == 1;
                            l.put("promoConc", isPromoConc);
                            l.put("promoPd", isPromoPd);
                            l.put("descConcorrente", getStr(cols, headers, "Desc Artigo Concorrente", 24));
                            l.put("obs", obs);
                            l.put("diretor", getStr(cols, headers, "Nome Director", 27));
                            l.put("gestor", getStr(cols, headers, "Nome Category Manager", 28));
                            l.put("area", getStr(cols, headers, "Descricao Area", 30));
                            if (listaSemanaHolder[0].isBlank()) {
                                listaSemanaHolder[0] = getStr(cols, headers, "Semana", 1);
                            }
                            levantamentos.add(l);
                        });
                    }
                    // LISTA HISTORICO é ignorada por completo -> zero RAM gasta!
                    }
                }
            }
        } finally {
            Files.deleteIfExists(tmp);
        }

        enriquecerComLista(artigos, levantamentos);

        String effectiveSemana = resolveEffectiveSemana(
                stat != null ? stat.getName() : null,
                targetKey,
                semanaHolder[0],
                listaSemanaHolder[0]
        );

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("semana", effectiveSemana);
        out.put("updatedAt", stat.getLastModified());
        out.put("totalArtigos", artigos.size());
        out.put("totalLevantamentos", levantamentos.size());
        out.put("artigos", artigos);
        out.put("levantamentos", levantamentos);
        return out;
    }

    /**
     * Enriquece os artigos com promos / convertido / descs a partir da LISTA DETALHADA.
     *
     * Regras (por artigo e insígnia):
     * - Conversão de uma recolha: PVP c/ Promo ≠ PVP Convertido c/ Promo, ou PVP Prateleira ≠ PVP Convertido.
     * - Preço de uma recolha = menor entre PVP Convertido c/ Promo e PVP Convertido (o preço que entra no relatório).
     * - Conversão, promoção e descrição vêm da recolha com o preço mais baixo.
     * - Em empate no preço mais baixo, a informação é complementar: basta uma das recolhas empatadas
     *   estar convertida / em promoção; descrição = primeira preenchida (preferindo a convertida).
     * - Recolhas sem preço só contam se a insígnia não tiver nenhuma recolha com preço.
     * - Promoção PD mantém-se: qualquer recolha com Promoção PD = 1.
     */
    static void enriquecerComLista(List<Map<String, Object>> artigos, List<Map<String, Object>> levantamentos) {
        Set<String> promoPd = new HashSet<>();
        Map<String, List<Map<String, Object>>> porChaveIns = new HashMap<>();
        for (Map<String, Object> l : levantamentos) {
            String chave = (String) l.get("chave");
            String ins = (String) l.get("insignia");
            if (chave == null || ins == null) continue;
            if (Boolean.TRUE.equals(l.get("promoPd"))) {
                promoPd.add(chave);
            }
            porChaveIns.computeIfAbsent(chave + "\u0000" + ins, k -> new ArrayList<>()).add(l);
        }

        List<String> allIns = List.of("CNT", "LIDL", "MCD", "AUCHAN", "ITM", "ALDI");
        for (Map<String, Object> a : artigos) {
            String chave = (String) a.get("chave");
            Map<String, Boolean> promos = new LinkedHashMap<>();
            Map<String, Boolean> convs = new LinkedHashMap<>();
            Map<String, String> descs = new LinkedHashMap<>();
            promos.put("PD", promoPd.contains(chave));
            for (String ins : allIns) {
                List<Map<String, Object>> rows = porChaveIns.getOrDefault(chave + "\u0000" + ins, List.of());
                List<Map<String, Object>> sel = recolhasDoPrecoMinimo(rows);
                boolean conv = false, promo = false;
                for (Map<String, Object> l : sel) {
                    if (isConvertida(l)) conv = true;
                    if (Boolean.TRUE.equals(l.get("promoConc"))) promo = true;
                }
                List<Map<String, Object>> ordem = new ArrayList<>();
                sel.stream().filter(RelatorioWebController::isConvertida).forEach(ordem::add);
                ordem.addAll(sel);
                String desc = "";
                for (Map<String, Object> l : ordem) {
                    String dc = (String) l.get("descConcorrente");
                    if (dc != null && !dc.isBlank() && !"0".equals(dc) && !"0.0".equals(dc)) {
                        desc = dc;
                        break;
                    }
                }
                promos.put(ins, promo);
                convs.put(ins, conv);
                descs.put(ins, desc);
            }
            a.put("promos", promos);
            a.put("convertido", convs);
            a.put("descs", descs);
        }
    }

    /** Recolhas cujo preço (arredondado ao cêntimo) é o mais baixo; se nenhuma tiver preço, devolve todas. */
    static List<Map<String, Object>> recolhasDoPrecoMinimo(List<Map<String, Object>> rows) {
        Long min = null;
        for (Map<String, Object> l : rows) {
            Long p = precoCentimos(l);
            if (p != null && (min == null || p < min)) min = p;
        }
        if (min == null) return rows;
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> l : rows) {
            if (min.equals(precoCentimos(l))) out.add(l);
        }
        return out;
    }

    private static Long precoCentimos(Map<String, Object> l) {
        Long best = null;
        for (String k : new String[]{"pvpConvPromo", "pvpConvertido"}) {
            Object v = l.get(k);
            if (v instanceof Number n && n.doubleValue() > 0) {
                long c = Math.round(n.doubleValue() * 100.0);
                if (best == null || c < best) best = c;
            }
        }
        return best;
    }

    static boolean isConvertida(Map<String, Object> l) {
        return difere(l.get("pvpPromo"), l.get("pvpConvPromo")) || difere(l.get("pvpPrateleira"), l.get("pvpConvertido"));
    }

    private static boolean difere(Object a, Object b) {
        if (!(a instanceof Number x) || !(b instanceof Number y)) return false;
        if (x.doubleValue() <= 0 || y.doubleValue() <= 0) return false;
        return Math.round(x.doubleValue() * 100.0) != Math.round(y.doubleValue() * 100.0);
    }

    @FunctionalInterface
    private interface RowConsumer {
        void accept(int rowNum, Map<Integer, String> cols, Map<String, Integer> headers);
    }

    private void processSheet(StylesTable styles, ReadOnlySharedStringsTable strings,
                              InputStream sheetStream, RowConsumer consumer) throws Exception {
        Map<String, Integer> headers = new HashMap<>();
        Map<Integer, String> currentRow = new HashMap<>();
        int[] currentRowNum = new int[]{-1};

        XSSFSheetXMLHandler.SheetContentsHandler handler = new XSSFSheetXMLHandler.SheetContentsHandler() {
            @Override
            public void startRow(int rowNum) {
                currentRowNum[0] = rowNum;
                currentRow.clear();
            }

            @Override
            public void endRow(int rowNum) {
                if (rowNum == 0) {
                    for (Map.Entry<Integer, String> e : currentRow.entrySet()) {
                        String h = e.getValue().trim();
                        if (!h.isBlank() && !headers.containsKey(h)) {
                            headers.put(h, e.getKey());
                        }
                    }
                } else if (!currentRow.isEmpty()) {
                    consumer.accept(rowNum, currentRow, headers);
                }
            }

            @Override
            public void cell(String cellReference, String formattedValue, XSSFComment comment) {
                if (cellReference == null || formattedValue == null) return;
                int colIdx = colRefToIndex(cellReference);
                if (colIdx >= 0) {
                    currentRow.put(colIdx, formattedValue);
                }
            }
        };

        // Passar styles=null evita que o DataFormatter arredonde números segundo a máscara
        // visual do Excel (ex.: 0.00), preservando toda a precisão IEEE 754 (7+ casas decimais).
        XMLReader parser = XMLHelper.newXMLReader();
        parser.setContentHandler(new XSSFSheetXMLHandler(null, null, strings, handler, new DataFormatter(), false));
        parser.parse(new InputSource(sheetStream));
    }

    private int colRefToIndex(String ref) {
        int col = 0;
        for (int i = 0; i < ref.length(); i++) {
            char ch = ref.charAt(i);
            if (ch >= 'A' && ch <= 'Z') {
                col = col * 26 + (ch - 'A' + 1);
            } else if (ch >= 'a' && ch <= 'z') {
                col = col * 26 + (ch - 'a' + 1);
            } else {
                break;
            }
        }
        return col - 1;
    }

    private String getStr(Map<Integer, String> cols, Map<String, Integer> headers, String name, int fallbackIdx) {
        Integer idx = headers.get(name);
        if (idx == null) idx = fallbackIdx;
        if (idx < 0) return "";
        String v = cols.get(idx);
        return v == null ? "" : v.trim();
    }

    private Double getNum(Map<Integer, String> cols, Map<String, Integer> headers, String name, int fallbackIdx) {
        String s = getStr(cols, headers, name, fallbackIdx);
        if (s.isBlank()) return null;
        try {
            String clean = s.replace("€", "").replace("%", "").replace(" ", "").replace(",", ".");
            return clean.isBlank() ? null : Double.parseDouble(clean);
        } catch (Exception e) {
            return null;
        }
    }

    private double getNumZero(Map<Integer, String> cols, int colIdx) {
        String raw = cols.get(colIdx);
        if (raw == null) return 0.0;
        String clean = raw.trim().replace("€", "").replace("%", "").replace(" ", "").replace(",", ".");
        if (clean.isBlank() || clean.startsWith("#")) return 0.0;
        try {
            double d = Double.parseDouble(clean);
            return Double.isFinite(d) ? d : 0.0;
        } catch (Exception e) {
            return 0.0;
        }
    }

    private Integer getInt(Map<Integer, String> cols, Map<String, Integer> headers, String name, int fallbackIdx) {
        Double d = getNum(cols, headers, name, fallbackIdx);
        return d == null ? null : (int) Math.round(d);
    }

    private boolean isPromoRaw(Map<Integer, String> cols, Map<String, Integer> headers, String name) {
        Integer idx = headers.get(name);
        if (idx == null || idx < 0) return false;
        String raw = cols.get(idx);
        return raw != null && raw.startsWith(" ") && !raw.trim().isBlank();
    }

    private boolean isConv(Map<Integer, String> cols, Map<String, Integer> headers, String name) {
        String v = getStr(cols, headers, name, -1).toUpperCase(Locale.ROOT);
        if (v.isBlank()) {
            v = getStr(cols, headers, name.trim(), -1).toUpperCase(Locale.ROOT);
        }
        return v.startsWith("S") || v.equals("TRUE") || v.equals("1");
    }

    private String normalizeInsignia(String raw) {
        String u = raw.toUpperCase(Locale.ROOT).trim();
        if (u.equals("MERCADONA")) return "MCD";
        if (u.equals("CONTINENTE") || u.equals("CNT MODELO") || u.equals("CNT BOM DIA")) return "CNT";
        if (u.startsWith("INTERMARCH")) return "ITM";
        return u;
    }
}
