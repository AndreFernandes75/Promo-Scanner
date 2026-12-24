package com.promoscanner.service;

import com.promoscanner.dto.DriveEntryDTO;
import com.promoscanner.dto.DriveListResponseDTO;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * Integra artigos novos aprovados nos ficheiros .xlsx oficiais do Drive (MinIO),
 * gerando códigos relacionais aleatórios únicos e gravando novas versões com data/hora.
 */
@Service
public class ArtigosNovosExcelService {

    private static final String XLSX_MIME =
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static final DateTimeFormatter TS_FMT =
            DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss").withZone(ZoneOffset.UTC);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final MinioStorageService storageService;

    public ArtigosNovosExcelService(MinioStorageService storageService) {
        this.storageService = storageService;
    }

    public record ArtigoAprovadoInput(
            Long id,
            String codigoArtigo,
            String descricaoArtigo,
            String ean,
            String insignia,
            String tipoMarca,
            String umv,
            String conteudoLiquido,
            String numeroCabaz,
            String descricaoCabaz
    ) {}

    public record IntegracaoResult(
            List<String> ficheirosGerados,
            List<String> avisos
    ) {}

    /**
     * Recolhe códigos de artigo já presentes nos ficheiros .xlsx mais recentes de Cabazes/
     * para garantir que o código aleatório gerado nunca colide com nenhum artigo existente.
     */
    public Set<String> collectExistingCodesFromXlsx() {
        Set<String> codes = new HashSet<>();
        try {
            String eansKey = findLatestEansKey();
            if (eansKey != null) {
                extractCodesFromColumn(eansKey, 0, 1, codes);
            }
            String cabazKey = findLatestMatching("Cabazes/", "cabaz");
            if (cabazKey != null) {
                extractCodesFromColumn(cabazKey, 3, 2, codes);
            }
        } catch (Exception ignored) {
            // Se o MinIO estiver indisponível, o chamador já usa os códigos da BD como base
        }
        return codes;
    }

    private String findLatestEansKey() throws Exception {
        String inDedicatedFolder = findLatestMatching("EAN Cabaz Total/", "ean");
        if (inDedicatedFolder != null) {
            return inDedicatedFolder;
        }
        return findLatestMatching("Cabazes/", "ean");
    }

    static boolean isPrivateLabelOrRegionalExclusive(String tipoMarca, String ean, String insignia) {
        String tm = tipoMarca == null ? "" : tipoMarca.trim().toUpperCase(Locale.ROOT);
        if (tm.contains("PROPRIA") || tm.contains("PRÓPRIA") || tm.equals("MP")) {
            return true;
        }
        String cleanEan = ean == null ? "" : ean.trim();
        if (cleanEan.startsWith("5601312") || cleanEan.startsWith("5601493")
                || cleanEan.startsWith("8480000") || cleanEan.startsWith("5604260")) {
            return true;
        }
        String ins = insignia == null ? "" : insignia.trim().toUpperCase(Locale.ROOT);
        return ins.contains("MADEIRA") && tm.isEmpty();
    }

    public String generateUniqueRandomCode(Set<String> usedCodes) {
        for (int attempt = 0; attempt < 5000; attempt++) {
            int num = 1_000_000 + RANDOM.nextInt(8_999_999);
            String candidate = String.valueOf(num);
            if (!usedCodes.contains(candidate)) {
                usedCodes.add(candidate);
                return candidate;
            }
        }
        throw new IllegalStateException("Não foi possível gerar código relacional único");
    }

    /**
     * Atualiza (em novas versões com data/hora) os 3 ficheiros .xlsx oficiais no Drive:
     * 1) Cabazes/*Cabaz de Shopping*.xlsx
     * 2) Cabazes/*EANs*.xlsx
     * 3) Relacoes-Insignias/*Rela*Ins*gnias*.xlsx
     */
    public IntegracaoResult gerarVersoesXlsx(List<ArtigoAprovadoInput> artigos) {
        List<String> generated = new ArrayList<>();
        List<String> warnings = new ArrayList<>();
        if (artigos == null || artigos.isEmpty()) {
            return new IntegracaoResult(generated, warnings);
        }
        String ts = TS_FMT.format(Instant.now());

        // 1. EANs_cabaz total (apenas multimarca / Geral para não contaminar outras insígnias nem Madeira)
        try {
            List<ArtigoAprovadoInput> geralArtigos = artigos.stream()
                    .filter(a -> !isPrivateLabelOrRegionalExclusive(a.tipoMarca(), a.ean(), a.insignia()))
                    .toList();
            if (!geralArtigos.isEmpty()) {
                String src = findLatestEansKey();
                if (src != null) {
                    String outKey = versionedKey(src, ts);
                    byte[] updated = appendToEansWorkbook(storageService.readObjectBytes(src), geralArtigos);
                    storageService.uploadBytes(outKey, updated, XLSX_MIME);
                    generated.add(outKey);
                } else {
                    warnings.add("Ficheiro de EANs não encontrado em EAN Cabaz Total/");
                }
            }
        } catch (Exception e) {
            warnings.add("Erro ao atualizar EANs (.xlsx): " + e.getMessage());
        }

        // 2. Cabaz de Shopping
        try {
            String src = findLatestMatching("Cabazes/", "cabaz de shopping");
            if (src != null) {
                String outKey = versionedKey(src, ts);
                byte[] updated = appendToCabazWorkbook(storageService.readObjectBytes(src), artigos);
                storageService.uploadBytes(outKey, updated, XLSX_MIME);
                generated.add(outKey);
            } else {
                warnings.add("Ficheiro Cabaz de Shopping não encontrado em Cabazes/");
            }
        } catch (Exception e) {
            warnings.add("Erro ao atualizar Cabaz de Shopping (.xlsx): " + e.getMessage());
        }

        // 3. Relações_Insígnias
        try {
            String src = findLatestMatching("Relacoes-Insignias/", "rela");
            if (src != null) {
                String outKey = versionedKey(src, ts);
                byte[] updated = appendToRelacoesWorkbook(storageService.readObjectBytes(src), artigos);
                storageService.uploadBytes(outKey, updated, XLSX_MIME);
                generated.add(outKey);
            } else {
                warnings.add("Ficheiro Relações_Insígnias não encontrado em Relacoes-Insignias/");
            }
        } catch (Exception e) {
            warnings.add("Erro ao atualizar Relações_Insígnias (.xlsx): " + e.getMessage());
        }

        return new IntegracaoResult(generated, warnings);
    }

    /** Artigo novo mapeado para um artigo existente do cabaz semanal. */
    public record MapeamentoInput(
            String codigoArtigo,
            String descricaoArtigoCabaz,
            String ean,
            String descricaoConcorrente,
            String insignia,
            String tipoMarca,
            String umv,
            String conteudoLiquido,
            double fatorConversao
    ) {}

    /**
     * Mapeamento de artigo novo: grava novas versões (data/hora) APENAS do ficheiro de EANs
     * e do ficheiro de Relações de Insígnias, com o EAN levantado associado ao código do
     * artigo do cabaz escolhido. O Cabaz de Shopping não é alterado.
     */
    public IntegracaoResult gerarVersoesMapeamento(MapeamentoInput m) {
        List<String> generated = new ArrayList<>();
        List<String> warnings = new ArrayList<>();
        if (m == null) {
            return new IntegracaoResult(generated, warnings);
        }
        String ts = TS_FMT.format(Instant.now());

        if (!isPrivateLabelOrRegionalExclusive(m.tipoMarca(), m.ean(), m.insignia())) {
            try {
                String src = findLatestEansKey();
                if (src != null) {
                    String outKey = versionedKey(src, ts);
                    byte[] updated = appendRows(storageService.readObjectBytes(src), List.of(eansRow(m)));
                    storageService.uploadBytes(outKey, updated, XLSX_MIME);
                    generated.add(outKey);
                } else {
                    warnings.add("Ficheiro de EANs não encontrado em EAN Cabaz Total/");
                }
            } catch (Exception e) {
                warnings.add("Erro ao atualizar EANs (.xlsx): " + e.getMessage());
            }
        }

        try {
            String src = findLatestMatching("Relacoes-Insignias/", "rela");
            if (src != null) {
                String outKey = versionedKey(src, ts);
                byte[] updated = appendRows(storageService.readObjectBytes(src), List.of(relacoesRow(m)));
                storageService.uploadBytes(outKey, updated, XLSX_MIME);
                generated.add(outKey);
            } else {
                warnings.add("Ficheiro Relações_Insígnias não encontrado em Relacoes-Insignias/");
            }
        } catch (Exception e) {
            warnings.add("Erro ao atualizar Relações_Insígnias (.xlsx): " + e.getMessage());
        }
        return new IntegracaoResult(generated, warnings);
    }

    /** Linha do ficheiro de EANs: código | descrição | EAN. */
    static List<Object> eansRow(MapeamentoInput m) {
        return List.of(nz(m.codigoArtigo()), nz(m.descricaoArtigoCabaz()), nz(m.ean()));
    }

    /** Linha do ficheiro de Relações de Insígnias (mesmo layout de appendToRelacoesWorkbook). */
    static List<Object> relacoesRow(MapeamentoInput m) {
        String paddedCode = String.format("%18s", nz(m.codigoArtigo())).replace(' ', '0');
        String umv = m.umv() == null || m.umv().isBlank() ? "UN" : m.umv();
        return List.of(
                nz(m.ean()),
                nz(m.descricaoConcorrente()),
                "",
                nz(m.tipoMarca()),
                "",
                nz(m.insignia()).toUpperCase(Locale.ROOT),
                paddedCode,
                nz(m.descricaoArtigoCabaz()),
                umv,
                "@01@",
                "Aprovado",
                umv,
                nz(m.conteudoLiquido()),
                nz(m.conteudoLiquido()),
                m.fatorConversao());
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    private byte[] appendRows(byte[] bytes, List<List<Object>> rows) throws Exception {
        try (Workbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes));
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            Sheet sheet = wb.getSheetAt(0);
            int nextRow = sheet.getLastRowNum() + 1;
            for (List<Object> values : rows) {
                Row row = sheet.createRow(nextRow++);
                for (int c = 0; c < values.size(); c++) {
                    Object v = values.get(c);
                    if (v instanceof Number n) {
                        row.createCell(c).setCellValue(n.doubleValue());
                    } else {
                        row.createCell(c).setCellValue(v == null ? "" : v.toString());
                    }
                }
            }
            wb.write(baos);
            return baos.toByteArray();
        }
    }

    private String findLatestMatching(String prefix, String needleLower) throws Exception {
        DriveListResponseDTO list = storageService.listObjects(prefix);
        if (list == null || list.getFiles() == null) {
            return null;
        }
        for (DriveEntryDTO f : list.getFiles()) {
            String name = f.getName() == null ? "" : f.getName().toLowerCase(Locale.ROOT);
            if (name.endsWith(".xlsx") && name.contains(needleLower)) {
                return f.getKey();
            }
        }
        return null;
    }

    static String versionedKey(String sourceKey, String timestamp) {
        String base = sourceKey.replaceAll("(?i)\\.xlsx$", "");
        // Evitar acumular múltiplos sufixos _YYYYMMDD_HHmmss
        base = base.replaceAll("_\\d{8}_\\d{6}$", "");
        return base + "_" + timestamp + ".xlsx";
    }

    private void extractCodesFromColumn(String key, int colIdx, int startRow, Set<String> out) throws Exception {
        byte[] bytes = storageService.readObjectBytes(key);
        DataFormatter fmt = new DataFormatter();
        try (Workbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            Sheet sheet = wb.getSheetAt(0);
            for (int r = startRow; r <= sheet.getLastRowNum(); r++) {
                Row row = sheet.getRow(r);
                if (row == null) continue;
                Cell cell = row.getCell(colIdx);
                if (cell == null) continue;
                String val = fmt.formatCellValue(cell).trim().replaceFirst("^0+(?!$)", "");
                if (!val.isBlank()) {
                    out.add(val);
                }
            }
        }
    }

    private byte[] appendToEansWorkbook(byte[] bytes, List<ArtigoAprovadoInput> artigos) throws Exception {
        try (Workbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes));
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            Sheet sheet = wb.getSheetAt(0);
            int nextRow = sheet.getLastRowNum() + 1;
            for (ArtigoAprovadoInput a : artigos) {
                Row row = sheet.createRow(nextRow++);
                row.createCell(0).setCellValue(a.codigoArtigo());
                row.createCell(1).setCellValue(a.descricaoArtigo() != null ? a.descricaoArtigo() : "");
                row.createCell(2).setCellValue(a.ean() != null ? a.ean() : "");
            }
            wb.write(baos);
            return baos.toByteArray();
        }
    }

    private byte[] appendToCabazWorkbook(byte[] bytes, List<ArtigoAprovadoInput> artigos) throws Exception {
        try (Workbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes));
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            Sheet sheet = wb.getSheetAt(0);
            int nextRow = sheet.getLastRowNum() + 1;
            for (ArtigoAprovadoInput a : artigos) {
                Row row = sheet.createRow(nextRow++);
                row.createCell(1).setCellValue(a.numeroCabaz() != null ? a.numeroCabaz() : "230");
                row.createCell(2).setCellValue(a.descricaoCabaz() != null ? a.descricaoCabaz() : "CENTRAL TOTAL");
                row.createCell(3).setCellValue(a.codigoArtigo());
                row.createCell(4).setCellValue(a.umv() != null ? a.umv() : "UN");
            }
            wb.write(baos);
            return baos.toByteArray();
        }
    }

    private byte[] appendToRelacoesWorkbook(byte[] bytes, List<ArtigoAprovadoInput> artigos) throws Exception {
        try (Workbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes));
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            Sheet sheet = wb.getSheetAt(0);
            int nextRow = sheet.getLastRowNum() + 1;
            for (ArtigoAprovadoInput a : artigos) {
                Row row = sheet.createRow(nextRow++);
                String paddedCode = String.format("%18s", a.codigoArtigo()).replace(' ', '0');
                row.createCell(0).setCellValue(a.ean() != null ? a.ean() : "");
                row.createCell(1).setCellValue(a.descricaoArtigo() != null ? a.descricaoArtigo() : "");
                row.createCell(2).setCellValue("");
                row.createCell(3).setCellValue(a.tipoMarca() != null ? a.tipoMarca() : "");
                row.createCell(4).setCellValue("");
                row.createCell(5).setCellValue(a.insignia() != null ? a.insignia().toUpperCase(Locale.ROOT) : "");
                row.createCell(6).setCellValue(paddedCode);
                row.createCell(7).setCellValue(a.descricaoArtigo() != null ? a.descricaoArtigo() : "");
                row.createCell(8).setCellValue(a.umv() != null ? a.umv() : "UN");
                row.createCell(9).setCellValue("@01@");
                row.createCell(10).setCellValue("Aprovado");
                row.createCell(11).setCellValue(a.umv() != null ? a.umv() : "UN");
                row.createCell(12).setCellValue(a.conteudoLiquido() != null ? a.conteudoLiquido() : "");
                row.createCell(13).setCellValue(a.conteudoLiquido() != null ? a.conteudoLiquido() : "");
                row.createCell(14).setCellValue(1.0);
            }
            wb.write(baos);
            return baos.toByteArray();
        }
    }
}
