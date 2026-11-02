package com.promoscanner.service;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.Query;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

@Service
public class ExcelExportService {

    @PersistenceContext
    private EntityManager entityManager;

    public ByteArrayInputStream generateExcelReport(String semana) throws IOException {
        try (Workbook workbook = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {

            // Sheet 1: LISTA DETALHADA LEVANTAMENTOS
            Sheet sheet1 = workbook.createSheet("LISTA DETALHADA LEVANTAMENTOS");
            createSheet1Headers(sheet1);
            populateSheet1Data(sheet1, semana);

            // Sheet 2: PVP POR ARTIGO COM PROMO
            Sheet sheet2 = workbook.createSheet("PVP POR ARTIGO COM PROMO");
            createSheet2Headers(sheet2);
            populateSheet2Data(sheet2, semana);

            workbook.write(out);
            return new ByteArrayInputStream(out.toByteArray());
        }
    }

    private void createSheet1Headers(Sheet sheet) {
        Row headerRow = sheet.createRow(1); // Row 2 (0-indexed 1)

        String[] headers = {
            "", "semana-Data da Visita", "Dia", "Descricao Categoria", "Cod. Artigo",
            "Descricao Artigo", "UMV", "Marca Shopping", "Descrição insignia", "Descrição de Loja",
            "PVP PD c/ Promo", "PVP PD Prateleira", "PVP Conc. c/ Promo", "PVP Conc. Convertido c/ Promo",
            "PVP Conc. Prateleira", "PVP Conc. Convertido", "Desc Artigo Concorrente", "Desc_OBS",
            "Nome Director", "Nome Category Manager", "Codigo Area", "Descricao Area",
            "Codigo Divisao", "Descricao Divisao", "Codigo Familia", "Descricao Familia",
            "Codigo Categoria", "Descricao Categoria", "Codigo Sub Categoria", "Descricao Sub Categoria"
        };

        for (int i = 1; i < headers.length; i++) {
            Cell cell = headerRow.createCell(i);
            cell.setCellValue(headers[i]);
        }
    }

    @SuppressWarnings("unchecked")
    private void populateSheet1Data(Sheet sheet, String semana) {
        String sql = "SELECT " +
            "    c.semana, " +
            "    r.dia_recolha, " +
            "    c.descricao_categoria, " +
            "    c.codigo_artigo, " +
            "    c.descricao_artigo, " +
            "    COALESCE(NULLIF(r.umv, ''), NULLIF(c.umv, '')) as umv, " +
            "    COALESCE(NULLIF(r.tipo_marca, ''), NULLIF(c.tipo_marca, '')) as tipo_marca, " +
            "    li.insignia, " +
            "    li.loja, " +
            "    r.preco_regular, " +
            "    r.preco_promocao, " +
            "    r.tem_promocao, " +
            "    ac.descricao_artigo_concorrente, " +
            "    r.observacoes, " +
            "    c.nome_director, " +
            "    c.nome_category_manager, " +
            "    c.codigo_area, " +
            "    c.descricao_area, " +
            "    c.codigo_divisao, " +
            "    c.descricao_divisao, " +
            "    c.codigo_familia, " +
            "    c.descricao_familia, " +
            "    c.codigo_categoria, " +
            "    c.descricao_categoria as desc_cat_detail, " +
            "    c.codigo_sub_categoria, " +
            "    c.descricao_sub_categoria, " +
            "    c.quantidade_liquida as qtd_pd, " +
            "    COALESCE(NULLIF(r.conteudo_liquido, ''), NULLIF(ac.quantidade_liquida, '')) as qtd_conc, " +
            "    r.preco_convertido, " +
            "    r.preco_promo_convertido " +
            "FROM cabaz_recolha r " +
            "JOIN cabaz_semanal c ON r.cabaz_semanal_id = c.id " +
            "JOIN lojas_insignias li ON r.loja_insignia_id = li.id " +
            "LEFT JOIN artigos_concorrencia ac ON c.codigo_artigo = ac.codigo_artigo AND ac.insignia = li.insignia " +
            "WHERE c.semana = :semana AND r.recolhido = true " +
            "ORDER BY c.descricao_categoria, c.codigo_artigo, li.insignia, li.loja";

        Query query = entityManager.createNativeQuery(sql);
        query.setParameter("semana", semana);
        List<Object[]> rows = query.getResultList();

        int rowIndex = 3; // Start data at Row 4 (0-indexed 3)

        // Parse week string to integer format (e.g., 2026-W28 -> 202628)
        Integer semanaNum = parseSemanaToInteger(semana);

        for (Object[] rowData : rows) {
            Row row = sheet.createRow(rowIndex++);

            String diaRecolhaStr = rowData[1] != null ? rowData[1].toString().replaceAll("[^0-9]", "") : "";
            Integer diaRecolha = !diaRecolhaStr.isEmpty() ? Integer.parseInt(diaRecolhaStr) : null;

            String descCategoria = (String) rowData[2];
            String codArtigoStr = (String) rowData[3];

            String descArtigo = (String) rowData[4];
            String umv = (String) rowData[5];
            String tipoMarca = (String) rowData[6];
            String insignia = (String) rowData[7];
            String loja = (String) rowData[8];

            Double precoRegular = rowData[9] != null ? ((Number) rowData[9]).doubleValue() : null;
            Double precoPromocao = rowData[10] != null ? ((Number) rowData[10]).doubleValue() : null;
            Boolean temPromocao = rowData[11] != null && (Boolean) rowData[11];

            String descArtigoConc = (String) rowData[12];
            String observacoes = (String) rowData[13];
            String nomeDirector = (String) rowData[14];
            String nomeCategoryManager = (String) rowData[15];

            Integer codigoArea = rowData[16] != null ? ((Number) rowData[16]).intValue() : null;
            String descricaoArea = (String) rowData[17];
            Integer codigoDivisao = rowData[18] != null ? ((Number) rowData[18]).intValue() : null;
            String descricaoDivisao = (String) rowData[19];
            Integer codigoFamilia = rowData[20] != null ? ((Number) rowData[20]).intValue() : null;
            String descricaoFamilia = (String) rowData[21];
            Integer codigoCategoria = rowData[22] != null ? ((Number) rowData[22]).intValue() : null;
            String descricaoCategoriaDetail = (String) rowData[23];
            Integer codigoSubCategoria = rowData[24] != null ? ((Number) rowData[24]).intValue() : null;
            String descricaoSubCategoria = (String) rowData[25];

            String qtdPd = (String) rowData[26];
            String qtdConc = (String) rowData[27];

            Double precoConvertidoDb = rowData.length > 28 && rowData[28] != null ? ((Number) rowData[28]).doubleValue() : null;
            Double precoPromoConvertidoDb = rowData.length > 29 && rowData[29] != null ? ((Number) rowData[29]).doubleValue() : null;

            // Calculate competitor prices (M & O)
            Double pvpConcPrateleira = precoRegular;
            Double pvpConcPromo = (temPromocao && precoPromocao != null) ? precoPromocao : precoRegular;

            // Calculate converted prices (N & P) relative to liquid quantities
            Double pvpConcConvPromo = precoPromoConvertidoDb != null ? precoPromoConvertidoDb : calculateConvertedPrice(pvpConcPromo, qtdPd, qtdConc, descArtigo, descArtigoConc);
            Double pvpConcConvPrateleira = precoConvertidoDb != null ? precoConvertidoDb : calculateConvertedPrice(pvpConcPrateleira, qtdPd, qtdConc, descArtigo, descArtigoConc);

            // Fill cells (Columns B to AD -> Indexes 1 to 29)
            if (semanaNum != null) row.createCell(1).setCellValue(semanaNum);
            if (diaRecolha != null) row.createCell(2).setCellValue(diaRecolha);
            if (descCategoria != null) row.createCell(3).setCellValue(descCategoria);
            if (codArtigoStr != null) {
                try {
                    row.createCell(4).setCellValue(Long.parseLong(codArtigoStr.trim()));
                } catch (Exception e) {
                    row.createCell(4).setCellValue(codArtigoStr);
                }
            }
            if (descArtigo != null) row.createCell(5).setCellValue(descArtigo);
            if (umv != null) row.createCell(6).setCellValue(umv);
            if (tipoMarca != null) row.createCell(7).setCellValue(tipoMarca);
            if (insignia != null) row.createCell(8).setCellValue(insignia);
            if (loja != null) row.createCell(9).setCellValue(loja);

            // K & L left empty as requested
            // Col K (10): PVP PD c/ Promo -> empty
            // Col L (11): PVP PD Prateleira -> empty

            if (pvpConcPromo != null) row.createCell(12).setCellValue(roundPrice(pvpConcPromo));
            if (pvpConcConvPromo != null) row.createCell(13).setCellValue(roundPrice(pvpConcConvPromo));
            if (pvpConcPrateleira != null) row.createCell(14).setCellValue(roundPrice(pvpConcPrateleira));
            if (pvpConcConvPrateleira != null) row.createCell(15).setCellValue(roundPrice(pvpConcConvPrateleira));

            if (descArtigoConc != null) row.createCell(16).setCellValue(descArtigoConc);
            if (observacoes != null) row.createCell(17).setCellValue(observacoes);
            if (nomeDirector != null) row.createCell(18).setCellValue(nomeDirector);
            if (nomeCategoryManager != null) row.createCell(19).setCellValue(nomeCategoryManager);

            if (codigoArea != null) row.createCell(20).setCellValue(codigoArea);
            if (descricaoArea != null) row.createCell(21).setCellValue(descricaoArea);
            if (codigoDivisao != null) row.createCell(22).setCellValue(codigoDivisao);
            if (descricaoDivisao != null) row.createCell(23).setCellValue(descricaoDivisao);
            if (codigoFamilia != null) row.createCell(24).setCellValue(codigoFamilia);
            if (descricaoFamilia != null) row.createCell(25).setCellValue(descricaoFamilia);
            if (codigoCategoria != null) row.createCell(26).setCellValue(codigoCategoria);
            if (descricaoCategoriaDetail != null) row.createCell(27).setCellValue(descricaoCategoriaDetail);
            if (codigoSubCategoria != null) row.createCell(28).setCellValue(codigoSubCategoria);
            if (descricaoSubCategoria != null) row.createCell(29).setCellValue(descricaoSubCategoria);
        }
    }

    private void createSheet2Headers(Sheet sheet) {
        Row row2 = sheet.createRow(1); // Row 2
        Row row3 = sheet.createRow(2); // Row 3

        String[] headers = {
            "", "Gestor de Categoria", "Cod. Área", "Desc. Área", "Cod. Divisão", "Divisão",
            "Categoria", "Sub-Categoria", "Tipo de Marca", "Cod. Artigo", "Descrição do Artigo", "UMV", "PONDERADOR"
        };

        for (int i = 1; i < headers.length; i++) {
            row2.createCell(i).setCellValue(headers[i]);
            if (i < headers.length - 1) { // Row 3 omits PONDERADOR header
                row3.createCell(i).setCellValue(headers[i]);
            }
        }
    }

    @SuppressWarnings("unchecked")
    private void populateSheet2Data(Sheet sheet, String semana) {
        String sql = "SELECT DISTINCT " +
            "    c.nome_category_manager, " +
            "    c.codigo_area, " +
            "    c.descricao_area, " +
            "    c.codigo_divisao, " +
            "    c.descricao_divisao, " +
            "    c.descricao_categoria, " +
            "    c.descricao_sub_categoria, " +
            "    c.tipo_marca, " +
            "    c.codigo_artigo, " +
            "    c.descricao_artigo, " +
            "    c.umv " +
            "FROM cabaz_semanal c " +
            "WHERE c.semana = :semana " +
            "ORDER BY c.codigo_artigo";

        Query query = entityManager.createNativeQuery(sql);
        query.setParameter("semana", semana);
        List<Object[]> rows = query.getResultList();

        int rowIndex = 3; // Start data at Row 4 (0-indexed 3)

        for (Object[] rowData : rows) {
            Row row = sheet.createRow(rowIndex++);

            String gestor = (String) rowData[0];
            Integer codigoArea = rowData[1] != null ? ((Number) rowData[1]).intValue() : null;
            String descricaoArea = (String) rowData[2];
            Integer codigoDivisao = rowData[3] != null ? ((Number) rowData[3]).intValue() : null;
            String descricaoDivisao = (String) rowData[4];
            String categoria = (String) rowData[5];
            String subCategoria = (String) rowData[6];
            String tipoMarca = (String) rowData[7];

            String codArtigoStr = (String) rowData[8];
            String descArtigo = (String) rowData[9];
            String umv = (String) rowData[10];

            if (gestor != null) row.createCell(1).setCellValue(gestor);
            if (codigoArea != null) row.createCell(2).setCellValue(codigoArea);
            if (descricaoArea != null) row.createCell(3).setCellValue(descricaoArea);
            if (codigoDivisao != null) row.createCell(4).setCellValue(codigoDivisao);
            if (descricaoDivisao != null) row.createCell(5).setCellValue(descricaoDivisao);
            if (categoria != null) row.createCell(6).setCellValue(categoria);
            if (subCategoria != null) row.createCell(7).setCellValue(subCategoria);
            if (tipoMarca != null) row.createCell(8).setCellValue(tipoMarca);
            if (codArtigoStr != null) {
                try {
                    row.createCell(9).setCellValue(Long.parseLong(codArtigoStr.trim()));
                } catch (Exception e) {
                    row.createCell(9).setCellValue(codArtigoStr);
                }
            }
            if (descArtigo != null) row.createCell(10).setCellValue(descArtigo);
            if (umv != null) row.createCell(11).setCellValue(umv);
        }
    }

    private Integer parseSemanaToInteger(String semana) {
        if (semana == null || semana.isEmpty()) return null;
        try {
            // Converts "2026-W28" or "2026W28" or "W28" to 202628
            String clean = semana.toUpperCase().trim();
            if (clean.contains("-W")) {
                String[] parts = clean.split("-W");
                return Integer.parseInt(parts[0] + String.format("%02d", Integer.parseInt(parts[1])));
            } else if (clean.startsWith("W")) {
                return Integer.parseInt("2026" + String.format("%02d", Integer.parseInt(clean.substring(1))));
            } else {
                String digits = clean.replaceAll("[^0-9]", "");
                return !digits.isEmpty() ? Integer.parseInt(digits) : null;
            }
        } catch (Exception e) {
            return null;
        }
    }

    private Double calculateConvertedPrice(Double price, String qtdPdStr, String qtdConcStr, String descArtigo, String descArtigoConc) {
        if (price == null || price <= 0) return price;

        boolean isFralda = false;
        if (descArtigo != null) {
            String upper = descArtigo.toUpperCase();
            isFralda = upper.contains("FRALDA") || upper.contains("CUIDA BEB") || upper.contains("RESGUARDO");
        }

        ParsedQty pdQty = parseQuantity(qtdPdStr, isFralda);
        if (pdQty == null && descArtigo != null) {
            pdQty = parseQuantity(descArtigo, isFralda);
        }

        ParsedQty concQty = parseQuantity(qtdConcStr, isFralda);
        if (concQty == null && descArtigoConc != null) {
            concQty = parseQuantity(descArtigoConc, isFralda);
        }

        if (pdQty != null && concQty != null && concQty.value > 0 && pdQty.value > 0) {
            boolean compatible = pdQty.unit.equals(concQty.unit) || pdQty.unit.equals("PURE_NUM") || concQty.unit.equals("PURE_NUM");
            if (!compatible) {
                return price;
            }

            double vPd = pdQty.value;
            double vConc = concQty.value;

            if (Math.abs(vPd - vConc) < 0.0001) {
                return price;
            }

            if (vPd <= 10.0 && vConc > 20.0 && !pdQty.unit.equals("UN")) {
                vPd *= 1000.0;
            } else if (vConc <= 10.0 && vPd > 20.0 && !concQty.unit.equals("UN")) {
                vConc *= 1000.0;
            }

            if (descArtigoConc != null && !descArtigoConc.isEmpty() && descArtigoConc.equalsIgnoreCase(descArtigo)) {
                if (qtdPdStr == null || qtdConcStr == null || qtdPdStr.trim().equalsIgnoreCase(qtdConcStr.trim())) {
                    return price;
                }
            }

            double ratio = vPd / vConc;
            if (ratio > 100.0 || ratio < 0.01) {
                return price;
            }

            return BigDecimal.valueOf(price)
                             .multiply(BigDecimal.valueOf(vPd))
                             .divide(BigDecimal.valueOf(vConc), 6, RoundingMode.HALF_UP)
                             .setScale(2, RoundingMode.HALF_UP)
                             .doubleValue();
        }

        return price;
    }

    private double roundPrice(double val) {
        return BigDecimal.valueOf(val).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }

    private ParsedQty parseQuantity(String raw, boolean isFraldaContext) {
        if (raw == null || raw.trim().isEmpty()) return null;
        String s = raw.trim().toUpperCase().replace(",", ".");

        // Remove percentages (e.g. 6.36 %) so they are not parsed as quantities
        s = s.replaceAll("\\d+(?:\\.\\d+)?\\s*%", " ");

        try {
            // 1. Fraldas / Resguardos: strictly quantity before UN
            if (isFraldaContext || s.contains("FRALDA") || s.contains("RESGUARDO") || s.contains("CUIDA BEB")) {
                java.util.regex.Matcher mUn = java.util.regex.Pattern.compile("\\b(\\d+)\\s*(?:UN|UD|UNID|UNIDADES)\\b").matcher(s);
                if (mUn.find()) {
                    return new ParsedQty(Double.parseDouble(mUn.group(1)), "UN");
                }
            }

            // 2. Handle NxM pattern (e.g., 6X33CL, 4X20UN)
            java.util.regex.Matcher mPack = java.util.regex.Pattern.compile("\\b(\\d+(?:\\.\\d+)?)\\s*[X*]\\s*(\\d+(?:\\.\\d+)?)\\s*([A-Za-z]+)(?:\\d{6,})?\\b").matcher(s);
            if (mPack.find()) {
                double count = Double.parseDouble(mPack.group(1));
                double val = Double.parseDouble(mPack.group(2));
                String unitStr = mPack.group(3).trim();
                ParsedQty norm = normalizeUnit(count * val, unitStr);
                if (norm != null) return norm;
            }

            // 3. Standard quantity with unit: number immediately before valid unit
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("\\b(\\d+(?:\\.\\d+)?)\\s*([A-Za-z]+)(?:\\d{6,})?\\b").matcher(s);
            while (m.find()) {
                double val = Double.parseDouble(m.group(1));
                String unitStr = m.group(2).trim();
                ParsedQty norm = normalizeUnit(val, unitStr);
                if (norm != null) {
                    return norm;
                }
            }

            // 4. Pure numeric quantity with no letters
            if (s.matches("^\\d+(?:\\.\\d+)?$")) {
                double val = Double.parseDouble(s);
                return new ParsedQty(val, "PURE_NUM");
            }
        } catch (Exception e) {
            // Ignore parse failures
        }
        return null;
    }

    private ParsedQty normalizeUnit(double val, String unitStr) {
        if (unitStr == null) return null;
        unitStr = unitStr.trim().toUpperCase();

        if (unitStr.equals("KG") || unitStr.equals("KILOS") || unitStr.equals("KILO") || unitStr.equals("KGS")) {
            return new ParsedQty(val * 1000.0, "G");
        } else if (unitStr.equals("G") || unitStr.equals("GR") || unitStr.equals("GRAMAS") || unitStr.equals("GRS") || unitStr.equals("GRAMA")) {
            return new ParsedQty(val, "G");
        } else if (unitStr.equals("L") || unitStr.equals("LT") || unitStr.equals("LITRO") || unitStr.equals("LITROS") || unitStr.equals("LTS")) {
            return new ParsedQty(val * 1000.0, "ML");
        } else if (unitStr.equals("CL")) {
            return new ParsedQty(val * 10.0, "ML");
        } else if (unitStr.equals("DL")) {
            return new ParsedQty(val * 100.0, "ML");
        } else if (unitStr.equals("ML")) {
            return new ParsedQty(val, "ML");
        } else if (unitStr.equals("UN") || unitStr.equals("UNID") || unitStr.equals("UNIDADE") || unitStr.equals("UNIDADES") || unitStr.equals("UD")
                || unitStr.equals("ROLO") || unitStr.equals("ROLOS")
                || unitStr.equals("DOSES") || unitStr.equals("DOSE") || unitStr.equals("D") || unitStr.equals("LAV") || unitStr.equals("LAVAGENS")
                || unitStr.equals("COMP") || unitStr.equals("COMPRIMIDOS") || unitStr.equals("CAPS") || unitStr.equals("CAPSULAS")
                || unitStr.equals("SAQ") || unitStr.equals("SAQUETAS") || unitStr.contains("CPG") || unitStr.contains("CPP")) {
            return new ParsedQty(val, "UN");
        }
        return null;
    }

    private static class ParsedQty {
        final double value;
        final String unit;

        ParsedQty(double value, String unit) {
            this.value = value;
            this.unit = unit;
        }
    }
}
