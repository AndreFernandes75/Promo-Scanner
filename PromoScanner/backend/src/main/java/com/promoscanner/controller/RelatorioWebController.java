package com.promoscanner.controller;

import com.promoscanner.dto.DriveEntryDTO;
import com.promoscanner.service.MinioStorageService;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.util.IOUtils;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.ByteArrayInputStream;
import java.util.*;

/**
 * API JSON para o Relatório Web (HTML) do Backoffice, alimentada diretamente
 * pelo relatório publicado no MinIO (com cache automática por lastModified/size).
 */
@RestController
@RequestMapping("/api/backoffice/relatorio-web")
@CrossOrigin(origins = "*")
public class RelatorioWebController {

    private static final String SHEET_PVP = "PVP POR ARTIGO PROMO=\"_\"";
    private static final String SHEET_LISTA = "LISTA DETALHADA LEVANTAMENTOS";

    private final MinioStorageService storageService;

    private volatile String cachedVersion = null;
    private volatile Map<String, Object> cachedPayload = null;

    public RelatorioWebController(MinioStorageService storageService) {
        this.storageService = storageService;
        IOUtils.setByteArrayMaxOverride(300_000_000);
    }

    @GetMapping("/dados")
    public ResponseEntity<?> getDados(@RequestParam(value = "refresh", defaultValue = "false") boolean forceRefresh) {
        try {
            DriveEntryDTO stat = storageService.statObjectOrNull(RelatorioPowerBiController.PUBLISHED_KEY);
            if (stat == null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("error", "Ainda não existe relatório publicado no Drive."));
            }
            String versionKey = stat.getSize() + "|" + stat.getLastModified();
            if (!forceRefresh && versionKey.equals(cachedVersion) && cachedPayload != null) {
                return ResponseEntity.ok(cachedPayload);
            }

            byte[] bytes = storageService.readObjectBytes(RelatorioPowerBiController.PUBLISHED_KEY);
            Map<String, Object> parsed = parseWorkbook(bytes, stat);
            cachedVersion = versionKey;
            cachedPayload = parsed;
            return ResponseEntity.ok(parsed);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Erro ao processar relatório para Web: " + e.getMessage()));
        }
    }

    private Map<String, Object> parseWorkbook(byte[] bytes, DriveEntryDTO stat) throws Exception {
        List<Map<String, Object>> artigos = new ArrayList<>();
        List<Map<String, Object>> levantamentos = new ArrayList<>();
        String semana = "";

        DataFormatter fmt = new DataFormatter();
        try (Workbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            Sheet pvpSheet = wb.getSheet(SHEET_PVP);
            if (pvpSheet != null) {
                Row hdrRow = pvpSheet.getRow(0);
                Map<String, Integer> col = indexHeaders(hdrRow, fmt);

                int cChave = col.getOrDefault("CHAVE_RELACIONAL", 0);
                int cGestor = col.getOrDefault("GESTOR CATEGORIA", col.getOrDefault("Gestor de Categoria", 1));
                int cDiretor = col.getOrDefault("DIRETOR", -1);
                int cArea = col.getOrDefault("Desc. Área", 3);
                int cDivisao = col.getOrDefault("Divisão", 5);
                int cCategoria = col.getOrDefault("Categoria", 6);
                int cMarca = col.getOrDefault("Tipo de Marca", 8);
                int cCodigo = col.getOrDefault("Cod. Artigo", 9);
                int cDesc = col.getOrDefault("Descrição do Artigo", 10);
                int cUmv = col.getOrDefault("UMV", 11);
                int cPeso = col.getOrDefault("PESO", -1);
                int cSemana = col.getOrDefault("Semana", -1);

                int cPd = col.getOrDefault("PD", -1);
                int cCnt = col.getOrDefault("CNT", -1);
                int cLidl = col.getOrDefault("LIDL", -1);
                int cMcd = col.getOrDefault("MCD", -1);
                int cAuchan = col.getOrDefault("AUCHAN", -1);
                int cItm = col.getOrDefault("ITM", -1);
                int cAldi = col.getOrDefault("ALDI", -1);

                int cVarCnt = col.getOrDefault("VAR PD CNT", -1);
                int cVarLidl = col.getOrDefault("VAR PD LIDL", -1);
                int cVarMcd = col.getOrDefault("VAR PD MCD", -1);
                int cVarAuchan = col.getOrDefault("VAR PD AUCHAN", -1);
                int cVarItm = col.getOrDefault("VAR PD ITM", -1);
                int cVarAldi = col.getOrDefault("VAR PD ALDI", -1);

                int cHelCnt = col.getOrDefault("Nº SEMANAS HEL - CNT", -1);
                int cHelLidl = col.getOrDefault("Nº SEMANAS HEL - LIDL", -1);
                int cHelMcd = col.getOrDefault("Nº SEMANAS HEL - MCD", -1);

                for (int r = 1; r <= pvpSheet.getLastRowNum(); r++) {
                    Row row = pvpSheet.getRow(r);
                    if (row == null) continue;
                    String chave = strCell(row, cChave, fmt);
                    if (chave.isBlank()) continue;

                    if (semana.isBlank() && cSemana >= 0) {
                        semana = strCell(row, cSemana, fmt);
                    }

                    Map<String, Object> a = new LinkedHashMap<>();
                    a.put("chave", chave);
                    a.put("codigo", strCell(row, cCodigo, fmt));
                    a.put("descricao", strCell(row, cDesc, fmt));
                    a.put("umv", strCell(row, cUmv, fmt));
                    a.put("tipoMarca", strCell(row, cMarca, fmt));
                    a.put("area", strCell(row, cArea, fmt));
                    a.put("divisao", strCell(row, cDivisao, fmt));
                    a.put("categoria", strCell(row, cCategoria, fmt));
                    a.put("gestor", strCell(row, cGestor, fmt));
                    a.put("diretor", cDiretor >= 0 ? strCell(row, cDiretor, fmt) : "");
                    a.put("peso", numCell(row, cPeso));
                    a.put("pd", numCell(row, cPd));

                    Map<String, Double> precos = new LinkedHashMap<>();
                    precos.put("CNT", numCell(row, cCnt));
                    precos.put("LIDL", numCell(row, cLidl));
                    precos.put("MCD", numCell(row, cMcd));
                    precos.put("AUCHAN", numCell(row, cAuchan));
                    precos.put("ITM", numCell(row, cItm));
                    precos.put("ALDI", numCell(row, cAldi));
                    a.put("precos", precos);

                    Map<String, Double> vars = new LinkedHashMap<>();
                    vars.put("CNT", numCell(row, cVarCnt));
                    vars.put("LIDL", numCell(row, cVarLidl));
                    vars.put("MCD", numCell(row, cVarMcd));
                    vars.put("AUCHAN", numCell(row, cVarAuchan));
                    vars.put("ITM", numCell(row, cVarItm));
                    vars.put("ALDI", numCell(row, cVarAldi));
                    a.put("vars", vars);

                    Map<String, Integer> semHel = new LinkedHashMap<>();
                    semHel.put("CNT", intCell(row, cHelCnt));
                    semHel.put("LIDL", intCell(row, cHelLidl));
                    semHel.put("MCD", intCell(row, cHelMcd));
                    a.put("semanasHel", semHel);

                    artigos.add(a);
                }
            }

            Sheet listaSheet = wb.getSheet(SHEET_LISTA);
            if (listaSheet != null) {
                Row hdrRow = listaSheet.getRow(0);
                Map<String, Integer> col = indexHeaders(hdrRow, fmt);

                int cChave = col.getOrDefault("CHAVE_RELACIONAL", 9);
                int cSem = col.getOrDefault("Semana", 1);
                int cCod = col.getOrDefault("Codigo do  Artigo", 4);
                int cDesc = col.getOrDefault("Descricao Artigo", 5);
                int cUmv = col.getOrDefault("UMV", 6);
                int cMarca = col.getOrDefault("Marca Shopping", 7);
                int cIns = col.getOrDefault("Descrição insignia", 8);
                int cLoja = col.getOrDefault("Descrição de Loja", 10);
                int cPvpPromo = col.getOrDefault("PVP Conc. c/ Promo", 14);
                int cPvpConvPromo = col.getOrDefault("PVP Conc. Convertido c/ Promo", 15);
                int cPvpPrat = col.getOrDefault("PVP Conc. Prateleira", 20);
                int cPvpConv = col.getOrDefault("PVP Conc. Convertido", 21);
                int cDescConc = col.getOrDefault("Desc Artigo Concorrente", 24);
                int cObs = col.getOrDefault("Desc_OBS", 26);
                int cDir = col.getOrDefault("Nome Director", 27);
                int cGest = col.getOrDefault("Nome Category Manager", 28);
                int cArea = col.getOrDefault("Descricao Area", 30);

                int maxRows = Math.min(listaSheet.getLastRowNum(), 15000);
                for (int r = 1; r <= maxRows; r++) {
                    Row row = listaSheet.getRow(r);
                    if (row == null) continue;
                    String chave = strCell(row, cChave, fmt);
                    if (chave.isBlank()) continue;

                    Map<String, Object> l = new LinkedHashMap<>();
                    l.put("chave", chave);
                    l.put("semana", strCell(row, cSem, fmt));
                    l.put("codigo", strCell(row, cCod, fmt));
                    l.put("descricao", strCell(row, cDesc, fmt));
                    l.put("umv", strCell(row, cUmv, fmt));
                    l.put("tipoMarca", strCell(row, cMarca, fmt));
                    l.put("insignia", normalizeInsignia(strCell(row, cIns, fmt)));
                    l.put("loja", strCell(row, cLoja, fmt));
                    l.put("pvpPrateleira", numCell(row, cPvpPrat));
                    l.put("pvpConvertido", numCell(row, cPvpConv));
                    l.put("pvpPromo", numCell(row, cPvpPromo));
                    l.put("pvpConvPromo", numCell(row, cPvpConvPromo));
                    l.put("descConcorrente", strCell(row, cDescConc, fmt));
                    l.put("obs", strCell(row, cObs, fmt));
                    l.put("diretor", strCell(row, cDir, fmt));
                    l.put("gestor", strCell(row, cGest, fmt));
                    l.put("area", strCell(row, cArea, fmt));
                    levantamentos.add(l);
                }
            }
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("semana", semana);
        out.put("updatedAt", stat.getLastModified());
        out.put("totalArtigos", artigos.size());
        out.put("totalLevantamentos", levantamentos.size());
        out.put("artigos", artigos);
        out.put("levantamentos", levantamentos);
        return out;
    }

    private Map<String, Integer> indexHeaders(Row headerRow, DataFormatter fmt) {
        Map<String, Integer> map = new HashMap<>();
        if (headerRow == null) return map;
        for (int c = 0; c < headerRow.getLastCellNum(); c++) {
            String name = strCell(headerRow, c, fmt);
            if (!name.isBlank() && !map.containsKey(name)) {
                map.put(name, c);
            }
        }
        return map;
    }

    private String strCell(Row row, int idx, DataFormatter fmt) {
        if (idx < 0 || row == null) return "";
        Cell cell = row.getCell(idx);
        if (cell == null || cell.getCellType() == CellType.ERROR) return "";
        return fmt.formatCellValue(cell).trim();
    }

    private Double numCell(Row row, int idx) {
        if (idx < 0 || row == null) return null;
        Cell cell = row.getCell(idx);
        if (cell == null || cell.getCellType() == CellType.BLANK || cell.getCellType() == CellType.ERROR) return null;
        if (cell.getCellType() == CellType.NUMERIC) {
            return cell.getNumericCellValue();
        }
        if (cell.getCellType() == CellType.FORMULA && cell.getCachedFormulaResultType() == CellType.NUMERIC) {
            return cell.getNumericCellValue();
        }
        try {
            String s = cell.toString().trim().replace(",", ".");
            return s.isBlank() ? null : Double.parseDouble(s);
        } catch (Exception e) {
            return null;
        }
    }

    private Integer intCell(Row row, int idx) {
        Double d = numCell(row, idx);
        return d == null ? null : (int) Math.round(d);
    }

    private String normalizeInsignia(String raw) {
        String u = raw.toUpperCase(Locale.ROOT).trim();
        if (u.equals("MERCADONA")) return "MCD";
        if (u.equals("CONTINENTE") || u.equals("CNT MODELO") || u.equals("CNT BOM DIA")) return "CNT";
        if (u.startsWith("INTERMARCH")) return "ITM";
        return u;
    }
}
