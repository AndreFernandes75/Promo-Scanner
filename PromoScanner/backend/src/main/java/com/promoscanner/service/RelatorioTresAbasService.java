package com.promoscanner.service;

import com.promoscanner.controller.RelatorioPowerBiController;
import com.promoscanner.dto.DriveEntryDTO;
import org.apache.poi.openxml4j.opc.OPCPackage;
import org.apache.poi.openxml4j.opc.PackageAccess;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.util.IOUtils;
import org.apache.poi.util.XMLHelper;
import org.apache.poi.xssf.eventusermodel.ReadOnlySharedStringsTable;
import org.apache.poi.xssf.eventusermodel.XSSFReader;
import org.apache.poi.xssf.eventusermodel.XSSFSheetXMLHandler;
import org.apache.poi.xssf.model.StylesTable;
import org.apache.poi.xssf.streaming.SXSSFWorkbook;
import org.apache.poi.xssf.usermodel.XSSFComment;
import org.springframework.stereotype.Service;
import org.xml.sax.InputSource;
import org.xml.sax.XMLReader;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/**
 * Gera automaticamente o ficheiro consolidado de 3 abas
 * (LISTA DETALHADA LEVANTAMENTOS, LISTA HISTORICO, PVP POR ARTIGO PROMO="_")
 * a partir de um relatório semanal normal (2 abas) + o relatório publicado anterior,
 * usando leitura SAX streaming e escrita SXSSFWorkbook (<50MB RAM).
 */
@Service
public class RelatorioTresAbasService {

    public static final String SHEET_LISTA = "LISTA DETALHADA LEVANTAMENTOS";
    public static final String SHEET_HIST = "LISTA HISTORICO";
    public static final String SHEET_PVP = "PVP POR ARTIGO PROMO=\"_\"";

    private static final Set<String> EXCEL_ERRORS = Set.of(
            "#VALUE!", "#N/A", "#DIV/0!", "#REF!", "#NAME?", "#NUM!", "#NULL!", "#GETTING_DATA"
    );

    private final MinioStorageService storageService;

    public RelatorioTresAbasService(MinioStorageService storageService) {
        this.storageService = storageService;
        IOUtils.setByteArrayMaxOverride(300_000_000);
    }

    /**
     * Se o ficheiro de origem já tiver LISTA HISTORICO, devolve null (usa-se diretamente).
     * Caso contrário, gera automaticamente o ficheiro de 3 abas, grava-o em
     * Relatorios-Oficiais/RELATORIO_<semana>_3abas.xlsx e devolve a respetiva chave MinIO.
     */
    public String buildIfNeeded(String sourceKey, String semana, Set<String> existingSheets) throws Exception {
        if (existingSheets.contains(SHEET_HIST)) {
            return null;
        }

        byte[] sourceBytes = storageService.readObjectBytes(sourceKey);
        DriveEntryDTO prevStat = storageService.statObjectOrNull(RelatorioPowerBiController.PUBLISHED_KEY);
        byte[] prevBytes = prevStat != null
                ? storageService.readObjectBytes(RelatorioPowerBiController.PUBLISHED_KEY)
                : null;

        byte[] outBytes = buildThreeSheetsBytes(sourceBytes, prevBytes);
        String generatedKey = "Relatorios-Oficiais/RELATORIO_" + semana + "_3abas.xlsx";
        storageService.putObjectBytes(
                generatedKey,
                outBytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        return generatedKey;
    }

    byte[] buildThreeSheetsBytes(byte[] sourceBytes, byte[] prevBytes) throws Exception {
        Path srcTmp = Files.createTempFile("rel_src_", ".xlsx");
        Path prevTmp = prevBytes != null ? Files.createTempFile("rel_prev_", ".xlsx") : null;
        try {
            Files.write(srcTmp, sourceBytes);
            if (prevTmp != null) {
                Files.write(prevTmp, prevBytes);
            }

            try (SXSSFWorkbook wb = new SXSSFWorkbook(200)) {
                wb.setCompressTempFiles(true);
                Sheet listaOut = wb.createSheet(SHEET_LISTA);
                Sheet histOut = wb.createSheet(SHEET_HIST);
                Sheet pvpOut = wb.createSheet(SHEET_PVP);

                String[] newSemana = new String[]{""};
                int[] listaColsCount = new int[]{0};
                List<String> listaHeaderCells = new ArrayList<>();

                // 1. Copiar LISTA DETALHADA LEVANTAMENTOS e PVP POR ARTIGO do ficheiro carregado
                try (OPCPackage srcPkg = OPCPackage.open(srcTmp.toFile(), PackageAccess.READ)) {
                    ReadOnlySharedStringsTable srcStrings = new ReadOnlySharedStringsTable(srcPkg);
                    XSSFReader srcReader = new XSSFReader(srcPkg);
                    StylesTable srcStyles = srcReader.getStylesTable();
                    XSSFReader.SheetIterator it = (XSSFReader.SheetIterator) srcReader.getSheetsData();
                    while (it.hasNext()) {
                        try (InputStream is = it.next()) {
                            String name = it.getSheetName();
                            if (SHEET_LISTA.equals(name)) {
                                int[] outRow = new int[]{0};
                                streamSheet(srcStyles, srcStrings, is, (rowNum, cols) -> {
                                    if (rowNum == 0) {
                                        int maxCol = cols.keySet().stream().mapToInt(Integer::intValue).max().orElse(-1);
                                        listaColsCount[0] = maxCol + 1;
                                        for (int c = 0; c <= maxCol; c++) {
                                            listaHeaderCells.add(cols.getOrDefault(c, ""));
                                        }
                                    } else if (newSemana[0].isBlank()) {
                                        String s = cols.getOrDefault(1, "").trim();
                                        if (!s.isBlank()) newSemana[0] = s;
                                    }
                                    writeRow(listaOut, outRow[0]++, cols, -1, null);
                                });
                            } else if (SHEET_PVP.equals(name)) {
                                int[] outRow = new int[]{0};
                                streamSheet(srcStyles, srcStrings, is, (rowNum, cols) ->
                                        writeRow(pvpOut, outRow[0]++, cols, -1, null));
                            }
                        }
                    }
                }

                // 2. Construir LISTA HISTORICO a partir do RELATORIO_ATUAL anterior (rolling 7 semanas)
                int[] histOutRow = new int[]{0};
                int semRelColIdx = listaColsCount[0];
                // Escrever cabeçalho de LISTA HISTORICO = cabeçalho da LISTA + SEMANA_REL
                Row hRow = histOut.createRow(histOutRow[0]++);
                for (int c = 0; c < listaHeaderCells.size(); c++) {
                    hRow.createCell(c).setCellValue(listaHeaderCells.get(c));
                }
                hRow.createCell(semRelColIdx).setCellValue("SEMANA_REL");

                if (prevTmp != null) {
                    String[] prevSemana = new String[]{""};
                    // Primeiro detetar a semana do relatório anterior
                    try (OPCPackage prevPkg = OPCPackage.open(prevTmp.toFile(), PackageAccess.READ)) {
                        ReadOnlySharedStringsTable prevStrings = new ReadOnlySharedStringsTable(prevPkg);
                        XSSFReader prevReader = new XSSFReader(prevPkg);
                        StylesTable prevStyles = prevReader.getStylesTable();
                        XSSFReader.SheetIterator it = (XSSFReader.SheetIterator) prevReader.getSheetsData();
                        while (it.hasNext()) {
                            try (InputStream is = it.next()) {
                                if (SHEET_LISTA.equals(it.getSheetName())) {
                                    streamSheet(prevStyles, prevStrings, is, (rowNum, cols) -> {
                                        if (rowNum > 0 && prevSemana[0].isBlank()) {
                                            String s = cols.getOrDefault(1, "").trim();
                                            if (!s.isBlank()) prevSemana[0] = s;
                                        }
                                    });
                                }
                            }
                        }
                    }

                    boolean sameWeek = !newSemana[0].isBlank() && newSemana[0].equals(prevSemana[0]);

                    try (OPCPackage prevPkg = OPCPackage.open(prevTmp.toFile(), PackageAccess.READ)) {
                        ReadOnlySharedStringsTable prevStrings = new ReadOnlySharedStringsTable(prevPkg);
                        XSSFReader prevReader = new XSSFReader(prevPkg);
                        StylesTable prevStyles = prevReader.getStylesTable();
                        XSSFReader.SheetIterator it = (XSSFReader.SheetIterator) prevReader.getSheetsData();
                        while (it.hasNext()) {
                            try (InputStream is = it.next()) {
                                String name = it.getSheetName();
                                if (!sameWeek && SHEET_LISTA.equals(name)) {
                                    // Semana anterior passa a SEMANA_REL = -1
                                    streamSheet(prevStyles, prevStrings, is, (rowNum, cols) -> {
                                        if (rowNum == 0) return;
                                        writeRow(histOut, histOutRow[0]++, cols, semRelColIdx, -1);
                                    });
                                } else if (SHEET_HIST.equals(name)) {
                                    int[] prevSemRelCol = new int[]{-1};
                                    streamSheet(prevStyles, prevStrings, is, (rowNum, cols) -> {
                                        if (rowNum == 0) {
                                            for (Map.Entry<Integer, String> e : cols.entrySet()) {
                                                if ("SEMANA_REL".equalsIgnoreCase(e.getValue().trim())) {
                                                    prevSemRelCol[0] = e.getKey();
                                                    break;
                                                }
                                            }
                                            return;
                                        }
                                        if (prevSemRelCol[0] < 0) return;
                                        String srStr = cols.getOrDefault(prevSemRelCol[0], "").trim();
                                        Integer sr = parseIntOrNull(srStr);
                                        if (sr == null) return;
                                        if (sameWeek) {
                                            if (sr >= -7 && sr <= -1) {
                                                writeRow(histOut, histOutRow[0]++, cols, semRelColIdx, sr);
                                            }
                                        } else {
                                            int shifted = sr - 1;
                                            if (shifted >= -7 && shifted <= -2) {
                                                writeRow(histOut, histOutRow[0]++, cols, semRelColIdx, shifted);
                                            }
                                        }
                                    });
                                }
                            }
                        }
                    }
                }

                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                wb.write(baos);
                wb.dispose();
                return baos.toByteArray();
            }
        } finally {
            Files.deleteIfExists(srcTmp);
            if (prevTmp != null) Files.deleteIfExists(prevTmp);
        }
    }

    @FunctionalInterface
    private interface RowHandler {
        void onRow(int rowNum, Map<Integer, String> cols);
    }

    private void streamSheet(StylesTable styles, ReadOnlySharedStringsTable strings,
                             InputStream sheetStream, RowHandler consumer) throws Exception {
        Map<Integer, String> currentRow = new HashMap<>();
        XSSFSheetXMLHandler.SheetContentsHandler handler = new XSSFSheetXMLHandler.SheetContentsHandler() {
            @Override
            public void startRow(int rowNum) {
                currentRow.clear();
            }

            @Override
            public void endRow(int rowNum) {
                if (!currentRow.isEmpty()) {
                    consumer.onRow(rowNum, currentRow);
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
        XMLReader parser = XMLHelper.newXMLReader();
        parser.setContentHandler(new XSSFSheetXMLHandler(styles, null, strings, handler, new DataFormatter(), false));
        parser.parse(new InputSource(sheetStream));
    }

    private void writeRow(Sheet sheet, int rowIdx, Map<Integer, String> cols, int extraColIdx, Integer extraIntVal) {
        Row row = sheet.createRow(rowIdx);
        for (Map.Entry<Integer, String> e : cols.entrySet()) {
            int c = e.getKey();
            if (extraColIdx >= 0 && c >= extraColIdx) continue;
            String v = e.getValue();
            if (v == null || v.isEmpty()) continue;
            String trimmed = v.trim();
            if (EXCEL_ERRORS.contains(trimmed.toUpperCase(Locale.ROOT))) continue;
            Cell cell = row.createCell(c);
            if (rowIdx > 0) {
                Double num = parseNumeric(trimmed);
                if (num != null) {
                    cell.setCellValue(num);
                    continue;
                }
            }
            cell.setCellValue(v);
        }
        if (extraColIdx >= 0 && extraIntVal != null) {
            row.createCell(extraColIdx).setCellValue(extraIntVal);
        }
    }

    private Double parseNumeric(String s) {
        if (s.isEmpty() || s.length() > 20) return null;
        // Não converter códigos com zeros à esquerda (ex.: "00123")
        if (s.length() > 1 && s.charAt(0) == '0' && s.charAt(1) != '.' && s.charAt(1) != ',') return null;
        try {
            String norm = s.replace(',', '.');
            double d = Double.parseDouble(norm);
            return Double.isFinite(d) ? d : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private Integer parseIntOrNull(String s) {
        if (s == null || s.isBlank()) return null;
        try {
            return (int) Math.round(Double.parseDouble(s.replace(',', '.')));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private int colRefToIndex(String ref) {
        int col = 0;
        for (int i = 0; i < ref.length(); i++) {
            char ch = ref.charAt(i);
            if (ch >= 'A' && ch <= 'Z') col = col * 26 + (ch - 'A' + 1);
            else if (ch >= 'a' && ch <= 'z') col = col * 26 + (ch - 'a' + 1);
            else break;
        }
        return col - 1;
    }
}
