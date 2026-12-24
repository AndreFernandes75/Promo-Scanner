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
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;

@Service
public class ExcelExportService {

    @PersistenceContext
    private EntityManager entityManager;

    public ByteArrayInputStream generateExcelReport(String semana) throws IOException {
        Integer semanaNum = parseSemanaToInteger(semana);
        String cleanSemana = semanaNum != null ? String.valueOf(semanaNum) : semana;

        try (Workbook workbook = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {

            // Sheet 1: LISTA DETALHADA LEVANTAMENTOS
            Sheet sheet1 = workbook.createSheet("LISTA DETALHADA LEVANTAMENTOS");
            createSheet1Headers(sheet1);
            populateSheet1Data(sheet1, semana, cleanSemana);

            // Sheet 2: PVP POR ARTIGO COM PROMO
            Sheet sheet2 = workbook.createSheet("PVP POR ARTIGO COM PROMO");
            createSheet2Headers(sheet2);
            populateSheet2Data(sheet2, semana, cleanSemana);

            // Sheet 3: ARTIGOS NOVOS (se existirem artigos criados na semana)
            populateSheetArtigosNovosIfAny(workbook, semana, cleanSemana);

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
    private void populateSheet1Data(Sheet sheet, String semana, String cleanSemana) {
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
            "    COALESCE(NULLIF(ac.quantidade_liquida_pd, ''), NULLIF(c.quantidade_liquida, '')) as qtd_pd, " +
            "    COALESCE(NULLIF(r.conteudo_liquido, ''), NULLIF(ac.quantidade_liquida, '')) as qtd_conc, " +
            "    r.preco_convertido, " +
            "    r.preco_promo_convertido, " +
            "    ac.fator_conversao " +
            "FROM cabaz_recolha r " +
            "JOIN cabaz_semanal c ON r.cabaz_semanal_id = c.id " +
            "JOIN lojas_insignias li ON r.loja_insignia_id = li.id " +
            "LEFT JOIN LATERAL (" +
            "    SELECT STRING_AGG(DISTINCT TRIM(ac0.descricao_artigo_concorrente), ' / ') FILTER (WHERE ac0.descricao_artigo_concorrente IS NOT NULL AND TRIM(ac0.descricao_artigo_concorrente) <> '') AS descricao_artigo_concorrente, " +
            "           (ARRAY_AGG(ac0.quantidade_liquida_pd ORDER BY ac0.id DESC))[1] AS quantidade_liquida_pd, " +
            "           (ARRAY_AGG(ac0.quantidade_liquida ORDER BY ac0.id DESC))[1] AS quantidade_liquida, " +
            "           (ARRAY_AGG(ac0.fator_conversao ORDER BY ac0.id DESC))[1] AS fator_conversao " +
            "    FROM artigos_concorrencia ac0 " +
            "    WHERE ac0.codigo_artigo = c.codigo_artigo AND LOWER(TRIM(ac0.insignia)) = LOWER(TRIM(li.insignia)) " +
            ") ac ON TRUE " +
            "WHERE (c.semana = :semana OR c.semana = :cleanSemana) AND r.recolhido = true " +
            "ORDER BY c.descricao_categoria, c.codigo_artigo, li.insignia, li.loja";

        Query query = entityManager.createNativeQuery(sql);
        query.setParameter("semana", semana);
        query.setParameter("cleanSemana", cleanSemana);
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
            BigDecimal fatorConversao = null;
            if (rowData.length > 30 && rowData[30] != null) {
                if (rowData[30] instanceof BigDecimal) {
                    fatorConversao = (BigDecimal) rowData[30];
                } else {
                    fatorConversao = BigDecimal.valueOf(((Number) rowData[30]).doubleValue());
                }
            }

            // Calculate competitor prices (M & O)
            Double pvpConcPrateleira = precoRegular;
            Double pvpConcPromo = (temPromocao && precoPromocao != null) ? precoPromocao : precoRegular;

            // Calculate converted prices (N & P) relative to liquid quantities
            Double pvpConcConvPromo = precoPromoConvertidoDb != null ? precoPromoConvertidoDb : calculateConvertedPrice(pvpConcPromo, fatorConversao, qtdPd, qtdConc, descArtigo, descArtigoConc, tipoMarca);
            Double pvpConcConvPrateleira = precoConvertidoDb != null ? precoConvertidoDb : calculateConvertedPrice(pvpConcPrateleira, fatorConversao, qtdPd, qtdConc, descArtigo, descArtigoConc, tipoMarca);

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
    private void populateSheet2Data(Sheet sheet, String semana, String cleanSemana) {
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
            "WHERE (c.semana = :semana OR c.semana = :cleanSemana) " +
            "ORDER BY c.codigo_artigo";

        Query query = entityManager.createNativeQuery(sql);
        query.setParameter("semana", semana);
        query.setParameter("cleanSemana", cleanSemana);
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

    @SuppressWarnings("unchecked")
    private void populateSheetArtigosNovosIfAny(Workbook workbook, String semana, String cleanSemana) {
        String sql = "SELECT " +
            "    COALESCE(a.semana, c.semana) as semana, " +
            "    COALESCE(a.data_criacao, r.data_recolha) as data_criacao, " +
            "    COALESCE(a.username, u.username, 'N/A') as username, " +
            "    COALESCE(a.insignia, li.insignia) as insignia, " +
            "    COALESCE(a.loja, li.loja) as loja, " +
            "    COALESCE(a.ean, c.codigo_artigo) as ean, " +
            "    COALESCE(a.codigo_artigo, c.codigo_artigo) as codigo_artigo, " +
            "    COALESCE(a.descricao_artigo, c.descricao_artigo) as descricao_artigo, " +
            "    COALESCE(NULLIF(a.tipo_marca, ''), NULLIF(r.tipo_marca, ''), NULLIF(c.tipo_marca, '')) as tipo_marca, " +
            "    COALESCE(NULLIF(a.conteudo_liquido, ''), NULLIF(r.conteudo_liquido, ''), NULLIF(c.quantidade_liquida, '')) as conteudo_liquido, " +
            "    COALESCE(NULLIF(a.umv, ''), NULLIF(r.umv, ''), NULLIF(c.umv, '')) as umv, " +
            "    COALESCE(a.preco_regular, r.preco_regular) as preco_regular, " +
            "    COALESCE(a.preco_promocao, r.preco_promocao) as preco_promocao, " +
            "    COALESCE(a.tem_promocao, r.tem_promocao, false) as tem_promocao, " +
            "    COALESCE(a.sem_etiqueta, r.sem_etiqueta, false) as sem_etiqueta, " +
            "    r.preco_convertido, " +
            "    r.preco_promo_convertido, " +
            "    r.observacoes, " +
            "    CASE WHEN a.validado = true THEN 'VALIDADO' ELSE 'PENDENTE' END as status_validacao " +
            "FROM artigos_criados_app a " +
            "LEFT JOIN cabaz_semanal c ON (c.semana = a.semana AND c.codigo_artigo = a.codigo_artigo) " +
            "LEFT JOIN lojas_insignias li ON (LOWER(TRIM(li.insignia)) = LOWER(TRIM(a.insignia)) AND LOWER(TRIM(li.loja)) = LOWER(TRIM(a.loja))) " +
            "LEFT JOIN cabaz_recolha r ON (r.cabaz_semanal_id = c.id AND r.loja_insignia_id = li.id) " +
            "LEFT JOIN users u ON u.id = a.user_id " +
            "WHERE a.semana = :semana OR a.semana = :cleanSemana " +
            "ORDER BY a.data_criacao DESC NULLS LAST, a.id DESC";

        Query query = entityManager.createNativeQuery(sql);
        query.setParameter("semana", semana);
        query.setParameter("cleanSemana", cleanSemana);
        List<Object[]> rows = query.getResultList();

        if (rows == null || rows.isEmpty()) {
            return;
        }

        Sheet sheet = workbook.createSheet("ARTIGOS NOVOS");
        createSheetNovosHeaders(sheet);
        populateSheetNovosData(sheet, rows);
    }

    private void createSheetNovosHeaders(Sheet sheet) {
        Row row = sheet.createRow(1); // Row 2 (0-indexed 1)
        String[] headers = {
            "", "Semana", "Data Criação", "Auditor", "Insígnia", "Loja",
            "EAN", "Cód. Artigo", "Descrição Artigo Novo", "Tipo de Marca",
            "Conteúdo Líquido", "UMV", "PVP Prateleira", "PVP Promoção",
            "Tem Promoção", "Sem Etiqueta", "PVP Convertido Prateleira",
            "PVP Convertido Promoção", "Observações", "Estado Validação"
        };

        for (int i = 1; i < headers.length; i++) {
            Cell cell = row.createCell(i);
            cell.setCellValue(headers[i]);
        }
    }

    private void populateSheetNovosData(Sheet sheet, List<Object[]> rows) {
        int rowIndex = 3; // Start data at Row 4 (0-indexed 3)
        DateTimeFormatter dtf = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

        for (Object[] rowData : rows) {
            Row row = sheet.createRow(rowIndex++);

            String sem = rowData[0] != null ? rowData[0].toString() : "";
            String dataCriacaoStr = "";
            if (rowData[1] != null) {
                if (rowData[1] instanceof Timestamp) {
                    dataCriacaoStr = ((Timestamp) rowData[1]).toLocalDateTime().format(dtf);
                } else if (rowData[1] instanceof LocalDateTime) {
                    dataCriacaoStr = ((LocalDateTime) rowData[1]).format(dtf);
                } else {
                    dataCriacaoStr = rowData[1].toString();
                }
            }

            String username = rowData[2] != null ? rowData[2].toString() : "";
            String insignia = rowData[3] != null ? rowData[3].toString() : "";
            String loja = rowData[4] != null ? rowData[4].toString() : "";
            String ean = rowData[5] != null ? rowData[5].toString() : "";
            String codArtigo = rowData[6] != null ? rowData[6].toString() : "";
            String descArtigo = rowData[7] != null ? rowData[7].toString() : "";
            String tipoMarca = rowData[8] != null ? rowData[8].toString() : "";
            String conteudoLiquido = rowData[9] != null ? rowData[9].toString() : "";
            String umv = rowData[10] != null ? rowData[10].toString() : "";

            Double precoRegular = rowData[11] != null ? Double.valueOf(((Number) rowData[11]).doubleValue()) : null;
            Double precoPromocao = rowData[12] != null ? Double.valueOf(((Number) rowData[12]).doubleValue()) : null;
            Boolean temPromocao = rowData[13] != null && (Boolean) rowData[13];
            Boolean semEtiqueta = rowData[14] != null && (Boolean) rowData[14];

            Double precoConvertido = rowData[15] != null ? Double.valueOf(((Number) rowData[15]).doubleValue()) : precoRegular;
            Double precoPromoConvertido;
            if (rowData[16] != null) {
                precoPromoConvertido = Double.valueOf(((Number) rowData[16]).doubleValue());
            } else if (Boolean.TRUE.equals(temPromocao) && precoPromocao != null) {
                precoPromoConvertido = precoPromocao;
            } else {
                precoPromoConvertido = precoConvertido;
            }

            String observacoes = rowData[17] != null ? rowData[17].toString() : "";
            String statusValidacao = rowData[18] != null ? rowData[18].toString() : "PENDENTE";

            Integer semInt = parseSemanaToInteger(sem);
            if (semInt != null) {
                row.createCell(1).setCellValue(semInt);
            } else {
                row.createCell(1).setCellValue(sem);
            }

            if (!dataCriacaoStr.isEmpty()) row.createCell(2).setCellValue(dataCriacaoStr);
            if (!username.isEmpty()) row.createCell(3).setCellValue(username);
            if (!insignia.isEmpty()) row.createCell(4).setCellValue(insignia);
            if (!loja.isEmpty()) row.createCell(5).setCellValue(loja);
            if (!ean.isEmpty()) row.createCell(6).setCellValue(ean);

            if (!codArtigo.isEmpty()) {
                try {
                    row.createCell(7).setCellValue(Long.parseLong(codArtigo.trim()));
                } catch (Exception e) {
                    row.createCell(7).setCellValue(codArtigo);
                }
            }

            if (!descArtigo.isEmpty()) row.createCell(8).setCellValue(descArtigo);
            if (!tipoMarca.isEmpty()) row.createCell(9).setCellValue(tipoMarca);
            if (!conteudoLiquido.isEmpty()) row.createCell(10).setCellValue(conteudoLiquido);
            if (!umv.isEmpty()) row.createCell(11).setCellValue(umv);

            if (precoRegular != null) row.createCell(12).setCellValue(roundPrice(precoRegular));
            if (precoPromocao != null) row.createCell(13).setCellValue(roundPrice(precoPromocao));
            row.createCell(14).setCellValue(Boolean.TRUE.equals(temPromocao) ? "SIM" : "NÃO");
            row.createCell(15).setCellValue(Boolean.TRUE.equals(semEtiqueta) ? "SIM" : "NÃO");

            if (precoConvertido != null) row.createCell(16).setCellValue(roundPrice(precoConvertido));
            if (precoPromoConvertido != null) row.createCell(17).setCellValue(roundPrice(precoPromoConvertido));

            if (!observacoes.isEmpty()) row.createCell(18).setCellValue(observacoes);
            row.createCell(19).setCellValue(statusValidacao);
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

    private Double calculateConvertedPrice(Double price, String qtdPdStr, String qtdConcStr, String descArtigo, String descArtigoConc, String tipoMarca) {
        return calculateConvertedPrice(price, null, qtdPdStr, qtdConcStr, descArtigo, descArtigoConc, tipoMarca);
    }

    private Double calculateConvertedPrice(Double price, BigDecimal fatorConversao, String qtdPdStr, String qtdConcStr, String descArtigo, String descArtigoConc, String tipoMarca) {
        if (price == null || price <= 0) return price;

        boolean isMarcaPropria = true;
        if (tipoMarca != null) {
            String tmUpper = tipoMarca.toUpperCase();
            if (tmUpper.contains("FORNECEDOR") || tmUpper.contains("FABRICANTE")) {
                isMarcaPropria = false;
            }
        }

        // 1. If fator_conversao is present from artigos_concorrencia
        if (fatorConversao != null) {
            boolean isSameGrammage = Math.abs(fatorConversao.doubleValue() - 1.0) < 0.000001;
            if (!isMarcaPropria && isSameGrammage) {
                // Marca Fornecedor with same grammage -> MUST NOT CONVERT!
                return price;
            }
            if (fatorConversao.compareTo(BigDecimal.ZERO) > 0) {
                if (isMarcaPropria || !isSameGrammage) {
                    return BigDecimal.valueOf(price)
                            .multiply(fatorConversao)
                            .setScale(2, RoundingMode.HALF_UP)
                            .doubleValue();
                }
            }
        }

        // 2. Fallback: Parse quantities from strings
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

            if (vPd <= 10.0 && vConc > 20.0 && !pdQty.unit.equals("UN")) {
                vPd *= 1000.0;
            } else if (vConc <= 10.0 && vPd > 20.0 && !concQty.unit.equals("UN")) {
                vConc *= 1000.0;
            }

            boolean diffGrammage = Math.abs(vPd - vConc) >= 0.0001;
            if (!isMarcaPropria && !diffGrammage) {
                // Marca Fornecedor with same grammage -> MUST NOT CONVERT!
                return price;
            }

            if (descArtigoConc != null && !descArtigoConc.isEmpty() && descArtigoConc.equalsIgnoreCase(descArtigo)) {
                if (qtdPdStr == null || qtdConcStr == null || qtdPdStr.trim().equalsIgnoreCase(qtdConcStr.trim())) {
                    if (!isMarcaPropria) return price;
                }
            }

            if (diffGrammage) {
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
        }

        return price;
    }

    private Double roundPrice(Double val) {
        if (val == null) return null;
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
