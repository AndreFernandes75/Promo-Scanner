package com.promoscanner.controller;

import com.promoscanner.model.CabazSemanal;
import com.promoscanner.model.CabazRecolha;
import com.promoscanner.model.User;
import com.promoscanner.repository.CabazSemanalRepository;
import com.promoscanner.repository.CabazRecolhaRepository;
import com.promoscanner.model.LojaInsignia;
import com.promoscanner.repository.LojaInsigniaRepository;
import com.promoscanner.repository.UserRepository;
import com.promoscanner.model.ArtigosEan;
import com.promoscanner.model.ArtigoCriadoApp;
import com.promoscanner.model.ArtigoConcorrencia;
import com.promoscanner.repository.ArtigosEanRepository;
import com.promoscanner.repository.ArtigoCriadoAppRepository;
import com.promoscanner.repository.ArtigoConcorrenciaRepository;
import com.promoscanner.dto.CabazSemanalDTO;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import org.springframework.transaction.annotation.Transactional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

import com.promoscanner.service.ExcelExportService;
import com.promoscanner.service.EanMappingService;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import java.io.ByteArrayInputStream;

@RestController
@RequestMapping("/api/cabaz")
@CrossOrigin(origins = "*")
public class CabazSemanalController {

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @GetMapping("/offline-dictionary")
    public ResponseEntity<List<Map<String, Object>>> getOfflineDictionary() {
        String sql = "WITH latest_cabaz AS (" +
                     "    SELECT codigo_artigo, " +
                     "           MAX(descricao_artigo) AS descricao_artigo, " +
                     "           MAX(quantidade_liquida) AS quantidade_liquida, " +
                     "           MAX(NULLIF(tipo_marca, '')) AS tipo_marca, " +
                     "           MAX(numero_cabaz) AS numero_cabaz " +
                     "    FROM cabaz_semanal " +
                     "    WHERE semana = (SELECT MAX(semana) FROM cabaz_semanal) " +
                     "    GROUP BY codigo_artigo" +
                     ") " +
                     "SELECT e.ean, e.codigo_artigo, " +
                     "       COALESCE(" +
                     "           MAX(c_exact.descricao_artigo_concorrente), " +
                     "           NULLIF(STRING_AGG(DISTINCT TRIM(c_ins.descricao_artigo_concorrente), ' / '), ''), " +
                     "           MAX(cs.descricao_artigo)" +
                     "       ) as nome, " +
                     "       COALESCE(" +
                     "           MAX(c_exact.quantidade_liquida), " +
                     "           MAX(c_ins.quantidade_liquida), " +
                     "           MAX(cs.quantidade_liquida)" +
                     "       ) as conteudo, " +
                     "       COALESCE(MAX(cs.tipo_marca), 'FORNECEDOR') as tipo_marca, " +
                     "       COALESCE(MAX(cs.numero_cabaz), '230') as numero_cabaz, " +
                     "       STRING_AGG(DISTINCT e.insignia, ',') as insignias " +
                     "FROM artigos_ean e " +
                     "LEFT JOIN artigos_concorrencia c_exact " +
                     "       ON e.codigo_artigo = c_exact.codigo_artigo " +
                     "      AND LOWER(TRIM(e.insignia)) = LOWER(TRIM(c_exact.insignia)) " +
                     "      AND c_exact.ean IS NOT NULL AND TRIM(c_exact.ean) <> '' " +
                     "      AND LTRIM(TRIM(c_exact.ean), '0') = LTRIM(TRIM(e.ean), '0') " +
                     "LEFT JOIN artigos_concorrencia c_ins " +
                     "       ON e.codigo_artigo = c_ins.codigo_artigo " +
                     "      AND LOWER(TRIM(e.insignia)) = LOWER(TRIM(c_ins.insignia)) " +
                     "LEFT JOIN latest_cabaz cs ON e.codigo_artigo = cs.codigo_artigo " +
                     "WHERE e.ean IS NOT NULL AND TRIM(e.ean) != '' " +
                     "GROUP BY e.ean, e.codigo_artigo";
        List<Map<String, Object>> dictionary = jdbcTemplate.queryForList(sql);
        return ResponseEntity.ok(dictionary);
    }


    @Autowired
    private CabazSemanalRepository repository;

    @Autowired
    private CabazRecolhaRepository cabazRecolhaRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private LojaInsigniaRepository lojaInsigniaRepository;

    @Autowired
    private ExcelExportService excelExportService;

    @Autowired
    private EanMappingService eanMappingService;

    @Autowired
    private ArtigosEanRepository artigosEanRepository;

    @Autowired
    private ArtigoCriadoAppRepository artigoCriadoAppRepository;

    @Autowired
    private ArtigoConcorrenciaRepository artigoConcorrenciaRepository;

    @GetMapping("/export-excel")
    public ResponseEntity<InputStreamResource> exportExcel(@RequestParam(value = "semana", required = false) String semana) {
        try {
            if (semana == null || semana.isEmpty()) {
                List<String> semanas = repository.findDistinctSemanas();
                semana = (semanas != null && !semanas.isEmpty()) ? semanas.get(0) : "2026-W28";
            }
            
            String weekNum = semana.toUpperCase().replaceAll(".*W", "W");
            if (!weekNum.startsWith("W")) weekNum = "W" + weekNum;
            String filename = weekNum + " 2026 Dados Shopping.xlsx";

            ByteArrayInputStream in = excelExportService.generateExcelReport(semana);

            HttpHeaders headers = new HttpHeaders();
            headers.add("Content-Disposition", "attachment; filename=\"" + filename + "\"");

            return ResponseEntity.ok()
                    .headers(headers)
                    .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                    .body(new InputStreamResource(in));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.internalServerError().build();
        }
    }

    private String convertCamelToSnake(String str) {
        if (str == null) return "descricao_sub_categoria";
        if (str.equals("codigoArtigo")) return "codigo_artigo";
        return str.replaceAll("([a-z0-9])([A-Z])", "$1_$2").toLowerCase();
    }

    // GET all distinct weeks
    @GetMapping("/semanas")
    public List<String> getSemanas() {
        return repository.findDistinctSemanas();
    }

    // GET distinct insignias and stores for a week
    @GetMapping("/lojas-insignias")
    public List<Map<String, String>> getLojasAndInsignias(@RequestParam String semana) {
        List<LojaInsignia> rawList = lojaInsigniaRepository.findAll();
        return rawList.stream().map(row -> {
            Map<String, String> map = new HashMap<>();
            map.put("insignia", row.getInsignia());
            map.put("loja", row.getLoja());
            return map;
        }).collect(Collectors.toList());
    }

    // DTO Mapper
    private CabazSemanalDTO mapToDTO(Object[] row, String insignia) {
        CabazSemanalDTO dto = new CabazSemanalDTO();
        dto.setId(row[0] != null ? ((Number) row[0]).longValue() : null);
        dto.setSemana(row[1] != null ? (String) row[1] : null);
        dto.setNomeDirector(row[2] != null ? (String) row[2] : null);
        dto.setNomeCategoryManager(row[3] != null ? (String) row[3] : null);
        dto.setCodigoArea(row[4] != null ? ((Number) row[4]).intValue() : null);
        dto.setDescricaoArea(row[5] != null ? (String) row[5] : null);
        dto.setCodigoDivisao(row[6] != null ? ((Number) row[6]).intValue() : null);
        dto.setDescricaoDivisao(row[7] != null ? (String) row[7] : null);
        dto.setCodigoFamilia(row[8] != null ? ((Number) row[8]).intValue() : null);
        dto.setDescricaoFamilia(row[9] != null ? (String) row[9] : null);
        dto.setCodigoCategoria(row[10] != null ? ((Number) row[10]).intValue() : null);
        dto.setDescricaoCategoria(row[11] != null ? (String) row[11] : null);
        dto.setCodigoSubCategoria(row[12] != null ? ((Number) row[12]).intValue() : null);
        dto.setDescricaoSubCategoria(row[13] != null ? (String) row[13] : null);
        String codArtigo = row[14] != null ? (String) row[14] : null;
        dto.setCodigoArtigo(codArtigo);
        dto.setDescricaoArtigo(row[15] != null ? (String) row[15] : null);
        
        if (codArtigo != null && eanMappingService != null) {
            String mappedEan = eanMappingService.findEanForArtigoAndInsignia(codArtigo, insignia).orElse(codArtigo);
            dto.setEan(mappedEan);
        } else {
            dto.setEan(codArtigo);
        }
        
        dto.setDescricaoArtigoConcorrente(row[18] != null ? (String) row[18] : null);
        dto.setPrecoRegular(row[19] != null ? (BigDecimal) row[19] : null);
        dto.setPrecoPromocao(row[20] != null ? (BigDecimal) row[20] : null);
        dto.setTemPromocao(row[21] != null ? (Boolean) row[21] : null);
        dto.setTipoMarca(row[22] != null ? (String) row[22] : null);
        dto.setUmv(row[23] != null ? (String) row[23] : null);
        dto.setConteudoLiquido(row[24] != null ? (String) row[24] : null);
        dto.setQuantidadeLiquida(row[24] != null ? (String) row[24] : null);
        dto.setObservacoes(row[25] != null ? (String) row[25] : null);
        
        if (row[26] != null) {
            if (row[26] instanceof java.sql.Timestamp) {
                dto.setDataRecolha(((java.sql.Timestamp) row[26]).toLocalDateTime());
            } else {
                dto.setDataRecolha((LocalDateTime) row[26]);
            }
        }
        dto.setDiaRecolha(row[27] != null ? (String) row[27] : null);
        dto.setRecolhido(row[28] != null ? (Boolean) row[28] : false);
        dto.setNumeroCabaz(row[29] != null ? (String) row[29] : null);
        dto.setDescricaoCabaz(row[30] != null ? (String) row[30] : null);
        dto.setPesoVariavel(row[31] != null ? (Boolean) row[31] : false);
        dto.setCabazSemanalId(row[32] != null ? ((Number) row[32]).longValue() : null);
        if (row.length > 34) {
            dto.setHistoricoReg(row[34] != null ? (String) row[34] : null);
        }
        if (row.length > 35) {
            dto.setHistoricoPromo(row[35] != null ? (String) row[35] : null);
        }
        if (row.length > 36) {
            dto.setSemEtiqueta(row[36] != null ? (Boolean) row[36] : false);
        }
        if (row.length > 37) {
            dto.setPrecoConvertido(row[37] != null ? (BigDecimal) row[37] : null);
        }
        if (row.length > 38) {
            dto.setPrecoPromoConvertido(row[38] != null ? (BigDecimal) row[38] : null);
        }
        if (row.length > 39) {
            dto.setPesoVariavelPermitido(row[39] != null ? (Boolean) row[39] : false);
        }
        if (row.length > 40) {
            dto.setPack(row[40] != null ? (String) row[40] : "UN");
        } else {
            dto.setPack("UN");
        }
        if (row.length > 41) {
            dto.setAlternativasConcorrente(row[41] != null ? String.valueOf(row[41]) : null);
        }
        if (row.length > 42) {
            dto.setEansConcorrente(row[42] != null ? String.valueOf(row[42]) : null);
        }
        return dto;
    }

    // GET search articles with pagination and progress statistics
    @GetMapping("/search")
    public ResponseEntity<Map<String, Object>> search(
            @RequestParam String semana,
            @RequestParam String insignia,
            @RequestParam String loja,
            @RequestParam(required = false) String numeroCabaz,
            @RequestParam(required = false) Boolean recolhido,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String codigoArtigo,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size,
            @RequestParam(defaultValue = "descricaoSubCategoria") String sortBy,
            @RequestParam(defaultValue = "asc") String sortDir,
            Principal principal) {

        String username = principal.getName();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new RuntimeException("User not found"));

        LojaInsignia lojaInsignia = lojaInsigniaRepository.findByInsigniaAndLoja(insignia, loja)
                .orElseThrow(() -> new RuntimeException("Loja/Insignia combination not found"));

        String sqlSortBy = convertCamelToSnake(sortBy);
        Sort sort = sortDir.equalsIgnoreCase("desc") 
                ? Sort.by(sqlSortBy).descending() 
                : Sort.by(sqlSortBy).ascending();
        Pageable pageable = PageRequest.of(page, size, sort);

        String targetArtigo = codigoArtigo;
        if (targetArtigo != null && !targetArtigo.isBlank()) {
            String mapped = eanMappingService.mapEanToArtigo(targetArtigo).orElse(null);
            if (mapped != null && !mapped.isBlank()) {
                targetArtigo = mapped;
            }
        }

        Page<Object[]> pageResult;
        if (q == null || q.trim().isEmpty()) {
            pageResult = repository.getArticlesWithoutQuery(semana, insignia, lojaInsignia.getId(), user.getId(), recolhido, numeroCabaz, targetArtigo, pageable);
        } else {
            pageResult = repository.searchUniqueArticles(semana, insignia, lojaInsignia.getId(), user.getId(), recolhido, q, numeroCabaz, targetArtigo, pageable);
        }
        List<CabazSemanalDTO> dtoList = pageResult.getContent().stream().map(row -> {
            CabazSemanalDTO dto = mapToDTO(row, insignia);
            dto.setInsignia(insignia);
            dto.setLoja(loja);
            return dto;
        }).collect(Collectors.toList());

        long totalStoreItems;
        long collectedStoreItems;
        if (numeroCabaz == null || numeroCabaz.trim().isEmpty() || "null".equals(numeroCabaz)) {
            totalStoreItems = repository.countUniqueArticlesBySemana(semana);
            collectedStoreItems = cabazRecolhaRepository.countByUserAndSemanaAndLojaInsigniaId(user, semana, lojaInsignia.getId());
        } else {
            totalStoreItems = repository.countUniqueArticlesBySemanaAndNumeroCabaz(semana, numeroCabaz);
            collectedStoreItems = cabazRecolhaRepository.countByUserAndSemanaAndLojaInsigniaIdAndNumeroCabaz(user.getId(), semana, lojaInsignia.getId(), numeroCabaz);
        }

        Map<String, Object> response = new HashMap<>();
        response.put("content", dtoList);
        response.put("currentPage", pageResult.getNumber());
        response.put("totalElements", pageResult.getTotalElements());
        response.put("totalPages", pageResult.getTotalPages());
        response.put("totalStoreItems", totalStoreItems);
        response.put("collectedStoreItems", collectedStoreItems);

        return ResponseEntity.ok(response);
    }

    private CabazRecolha saveOrUpdateRecolhaAtomic(User user, String semana, Long lojaInsigniaId, Long cabazSemanalId, CabazSemanalDTO item, CabazSemanal master) {
        return saveOrUpdateRecolhaInternal(user, semana, lojaInsigniaId, cabazSemanalId, item, master, true);
    }

    private CabazRecolha saveOrUpdateRecolhaInternal(User user, String semana, Long lojaInsigniaId, Long cabazSemanalId, CabazSemanalDTO item, CabazSemanal master, boolean flushNow) {
        try {
            Optional<CabazRecolha> existingOpt = cabazRecolhaRepository.findByUserAndSemanaAndLojaInsigniaIdAndCabazSemanalId(
                    user, semana, lojaInsigniaId, cabazSemanalId);

            CabazRecolha recolha = existingOpt.orElseGet(CabazRecolha::new);
            recolha.setUser(user);
            recolha.setSemana(semana);
            recolha.setLojaInsigniaId(lojaInsigniaId);
            recolha.setCodigoArtigo(master.getCodigoArtigo());
            recolha.setCabazSemanalId(cabazSemanalId);

            if (item.getPrecoRegular() != null) recolha.setPrecoRegular(item.getPrecoRegular());
            if (item.getPrecoPromocao() != null) recolha.setPrecoPromocao(item.getPrecoPromocao());
            if (item.getTemPromocao() != null) recolha.setTemPromocao(item.getTemPromocao());
            if (item.getPesoVariavel() != null) recolha.setPesoVariavel(item.getPesoVariavel());
            if (item.getSemEtiqueta() != null) recolha.setSemEtiqueta(item.getSemEtiqueta());

            if (item.getConteudoLiquido() != null && !item.getConteudoLiquido().trim().isEmpty()) {
                recolha.setConteudoLiquido(item.getConteudoLiquido());
            }

            if (item.getTipoMarca() != null && !item.getTipoMarca().trim().isEmpty()) {
                recolha.setTipoMarca(item.getTipoMarca());
            } else if (recolha.getTipoMarca() == null) {
                recolha.setTipoMarca(master.getTipoMarca());
            }

            if (item.getUmv() != null && !item.getUmv().trim().isEmpty()) {
                recolha.setUmv(item.getUmv());
            } else if (recolha.getUmv() == null) {
                recolha.setUmv(master.getUmv());
            }

            if (item.getPack() != null && !item.getPack().trim().isEmpty()) {
                recolha.setPack(item.getPack());
            } else if (recolha.getPack() == null) {
                recolha.setPack("UN");
            }

            if (item.getObservacoes() != null) recolha.setObservacoes(item.getObservacoes());
            recolha.setRecolhido(true);

            String insigniaFallback = null;
            if (item.getInsignia() != null && !item.getInsignia().trim().isEmpty()) {
                insigniaFallback = item.getInsignia().trim();
            } else if (lojaInsigniaId != null) {
                insigniaFallback = lojaInsigniaRepository.findById(lojaInsigniaId).map(LojaInsignia::getInsignia).orElse(null);
            }

            // Auto-calculate converted prices
            BigDecimal precoConvertido = calculateConvertedPrice(recolha.getPrecoRegular(), master, item, recolha, insigniaFallback);
            recolha.setPrecoConvertido(precoConvertido);

            if (Boolean.TRUE.equals(recolha.getTemPromocao()) && recolha.getPrecoPromocao() != null) {
                BigDecimal precoPromoConvertido = calculateConvertedPrice(recolha.getPrecoPromocao(), master, item, recolha, insigniaFallback);
                recolha.setPrecoPromoConvertido(precoPromoConvertido);
            } else {
                recolha.setPrecoPromocao(recolha.getPrecoRegular());
                recolha.setPrecoPromoConvertido(recolha.getPrecoConvertido());
            }
            
            LocalDateTime newTime = item.getDataRecolha() != null ? item.getDataRecolha() : LocalDateTime.now();
            if (recolha.getDataRecolha() == null || newTime.isAfter(recolha.getDataRecolha())) {
                recolha.setDataRecolha(newTime);
                String[] days = {"Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sab"};
                int dow = newTime.getDayOfWeek().getValue();
                recolha.setDiaRecolha(days[dow % 7]);
            }

            return flushNow ? cabazRecolhaRepository.saveAndFlush(recolha) : cabazRecolhaRepository.save(recolha);
        } catch (org.springframework.dao.DataIntegrityViolationException ex) {
            Optional<CabazRecolha> retryOpt = cabazRecolhaRepository.findByUserAndSemanaAndLojaInsigniaIdAndCabazSemanalId(
                    user, semana, lojaInsigniaId, cabazSemanalId);
            if (retryOpt.isPresent()) {
                CabazRecolha recolha = retryOpt.get();
                if (item.getPrecoRegular() != null) recolha.setPrecoRegular(item.getPrecoRegular());
                if (item.getPrecoPromocao() != null) recolha.setPrecoPromocao(item.getPrecoPromocao());
                if (item.getTemPromocao() != null) recolha.setTemPromocao(item.getTemPromocao());
                if (item.getPack() != null && !item.getPack().trim().isEmpty()) {
                    recolha.setPack(item.getPack());
                }
                String retryInsignia = item.getInsignia() != null && !item.getInsignia().trim().isEmpty() ? item.getInsignia().trim() : null;
                recolha.setPrecoConvertido(calculateConvertedPrice(recolha.getPrecoRegular(), master, item, recolha, retryInsignia));
                if (Boolean.TRUE.equals(recolha.getTemPromocao()) && recolha.getPrecoPromocao() != null) {
                    recolha.setPrecoPromoConvertido(calculateConvertedPrice(recolha.getPrecoPromocao(), master, item, recolha, retryInsignia));
                } else {
                    recolha.setPrecoPromocao(recolha.getPrecoRegular());
                    recolha.setPrecoPromoConvertido(recolha.getPrecoConvertido());
                }
                recolha.setRecolhido(true);
                return flushNow ? cabazRecolhaRepository.saveAndFlush(recolha) : cabazRecolhaRepository.save(recolha);
            }
            throw ex;
        }
    }

    // POST bulk update
    @Transactional
    @PostMapping("/bulk")
    public ResponseEntity<List<CabazSemanalDTO>> bulkUpdate(@RequestBody List<CabazSemanalDTO> updates, Principal principal) {
        String username = principal.getName();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new RuntimeException("User not found"));

        Map<String, LojaInsignia> lojaCache = new HashMap<>();
        List<CabazSemanalDTO> result = new ArrayList<>();
        for (CabazSemanalDTO item : updates) {
            CabazSemanal master = null;
            if (item.getId() != null && item.getId() > 0) {
                master = repository.findById(item.getId()).orElse(null);
                // Strict isolation: if item specifies numeroCabaz, do not adopt a master from another basket
                if (master != null && item.getNumeroCabaz() != null && !item.getNumeroCabaz().isBlank() && !"null".equalsIgnoreCase(item.getNumeroCabaz())) {
                    if (!item.getNumeroCabaz().equals(master.getNumeroCabaz())) {
                        master = null;
                    }
                }
            }
            if (master == null && item.getSemana() != null) {
                String lookupCode = item.getCodigoArtigo();
                if (lookupCode == null || lookupCode.trim().isEmpty()) {
                    lookupCode = item.getEan();
                }
                if (lookupCode != null && !lookupCode.trim().isEmpty()) {
                    if (item.getNumeroCabaz() != null && !item.getNumeroCabaz().isBlank() && !"null".equalsIgnoreCase(item.getNumeroCabaz())) {
                        List<CabazSemanal> list = repository.findBySemanaAndNumeroCabazAndCodigoArtigo(item.getSemana(), item.getNumeroCabaz(), lookupCode);
                        if (!list.isEmpty()) {
                            master = list.get(0);
                        }
                    }
                    if (master == null) {
                        List<CabazSemanal> list = repository.findBySemanaAndCodigoArtigo(item.getSemana(), lookupCode);
                        if (!list.isEmpty() && (item.getNumeroCabaz() == null || item.getNumeroCabaz().isBlank() || "null".equalsIgnoreCase(item.getNumeroCabaz()) || "230".equals(item.getNumeroCabaz()))) {
                            master = list.get(0);
                        }
                    }
                }
            }

            // Se ainda não existir master e for artigo criado via app (ou id < 0)
            if (master == null && item.getSemana() != null && (item.getId() == null || item.getId() < 0 || "ADICIONADO MANUALMENTE".equalsIgnoreCase(item.getDescricaoSubCategoria()))) {
                String articleCode = (item.getCodigoArtigo() != null && !item.getCodigoArtigo().trim().isEmpty())
                        ? item.getCodigoArtigo().trim()
                        : ((item.getEan() != null && !item.getEan().trim().isEmpty()) ? item.getEan().trim() : ("ART_" + System.currentTimeMillis()));

                String articleDesc = (item.getDescricaoArtigo() != null && !item.getDescricaoArtigo().trim().isEmpty())
                        ? item.getDescricaoArtigo()
                        : "ARTIGO NOVO " + articleCode;

                // Lookup historical data from previous weeks if article was known before
                List<CabazSemanal> historicalList = repository.findByCodigoArtigo(articleCode);
                CabazSemanal hist = null;
                for (CabazSemanal h : historicalList) {
                    if (h.getTipoMarca() != null && !h.getTipoMarca().trim().isEmpty() && !"CRIADO_APP".equalsIgnoreCase(h.getDescricaoSubCategoria())) {
                        hist = h;
                        break;
                    }
                }

                CabazSemanal newMaster = new CabazSemanal();
                newMaster.setSemana(item.getSemana());
                newMaster.setCodigoArtigo(articleCode);
                newMaster.setDescricaoArtigo(articleDesc);
                String bNum = (item.getNumeroCabaz() != null && !item.getNumeroCabaz().isEmpty()) ? item.getNumeroCabaz() : (hist != null && hist.getNumeroCabaz() != null ? hist.getNumeroCabaz() : "230");
                String bDesc = (item.getDescricaoCabaz() != null && !item.getDescricaoCabaz().isEmpty() && !"CABAZ SEMANAL".equalsIgnoreCase(item.getDescricaoCabaz()))
                        ? item.getDescricaoCabaz()
                        : (hist != null && hist.getDescricaoCabaz() != null ? hist.getDescricaoCabaz() : ("230".equals(bNum) ? "CENTRAL TOTAL" : "CABAZ " + bNum));
                newMaster.setNumeroCabaz(bNum);
                newMaster.setDescricaoCabaz(bDesc);
                newMaster.setDescricaoArea("Outros");
                newMaster.setDescricaoCategoria(item.getDescricaoCategoria() != null && !item.getDescricaoCategoria().trim().isEmpty() ? item.getDescricaoCategoria() : "Outros");
                newMaster.setDescricaoDivisao(item.getDescricaoDivisao() != null && !item.getDescricaoDivisao().trim().isEmpty() ? item.getDescricaoDivisao() : "Outros");
                newMaster.setDescricaoFamilia(item.getDescricaoFamilia() != null && !item.getDescricaoFamilia().trim().isEmpty() ? item.getDescricaoFamilia() : "Outros");
                newMaster.setDescricaoSubCategoria("Artigos Criados");
                
                String resolvedTipoMarca = (hist != null && hist.getTipoMarca() != null && !hist.getTipoMarca().trim().isEmpty())
                        ? hist.getTipoMarca()
                        : (item.getTipoMarca() != null && !item.getTipoMarca().trim().isEmpty() ? item.getTipoMarca() : "FORNECEDOR");
                newMaster.setTipoMarca(resolvedTipoMarca);
                newMaster.setUmv(item.getUmv() != null && !item.getUmv().trim().isEmpty() ? item.getUmv() : (hist != null && hist.getUmv() != null ? hist.getUmv() : "UN"));
                newMaster.setQuantidadeLiquida(item.getQuantidadeLiquida() != null ? item.getQuantidadeLiquida() : (item.getConteudoLiquido() != null ? item.getConteudoLiquido() : (hist != null ? hist.getQuantidadeLiquida() : null)));
                if (hist != null) {
                    newMaster.setCodigoArea(hist.getCodigoArea());
                    newMaster.setCodigoDivisao(hist.getCodigoDivisao());
                    newMaster.setCodigoFamilia(hist.getCodigoFamilia());
                    newMaster.setCodigoCategoria(hist.getCodigoCategoria());
                    newMaster.setCodigoSubCategoria(hist.getCodigoSubCategoria());
                    newMaster.setNomeDirector(hist.getNomeDirector());
                    newMaster.setNomeCategoryManager(hist.getNomeCategoryManager());
                    if (articleDesc.startsWith("ARTIGO NOVO") && hist.getDescricaoArtigo() != null && !hist.getDescricaoArtigo().isBlank()) {
                        articleDesc = hist.getDescricaoArtigo();
                        newMaster.setDescricaoArtigo(articleDesc);
                    }
                }
                
                master = repository.save(newMaster);

                // Associar em artigos_ean se houver EAN
                String eanVal = item.getEan();
                if (eanVal != null && !eanVal.trim().isEmpty()) {
                    String insigniaVal = (item.getInsignia() != null && !item.getInsignia().trim().isEmpty()) ? item.getInsignia().trim() : "Geral";
                    Optional<ArtigosEan> existingEan = artigosEanRepository.findByCodigoArtigoAndEanAndInsignia(articleCode, eanVal, insigniaVal);
                    if (!existingEan.isPresent()) {
                        ArtigosEan ae = new ArtigosEan();
                        ae.setCodigoArtigo(articleCode);
                        ae.setEan(eanVal);
                        ae.setInsignia(insigniaVal);
                        artigosEanRepository.save(ae);
                    }
                }

                // Registar na tabela de auditoria e validação: artigos_criados_app
                try {
                    ArtigoCriadoApp audit = new ArtigoCriadoApp();
                    audit.setUser(user);
                    audit.setUsername(user.getUsername());
                    audit.setEan(eanVal);
                    audit.setCodigoArtigo(articleCode);
                    audit.setDescricaoArtigo(articleDesc);
                    audit.setSemana(item.getSemana());
                    audit.setInsignia(item.getInsignia());
                    audit.setLoja(item.getLoja());
                    audit.setTipoMarca(resolvedTipoMarca);
                    audit.setConteudoLiquido(item.getConteudoLiquido());
                    audit.setUmv(item.getUmv());
                    audit.setPack(item.getPack() != null && !item.getPack().trim().isEmpty() ? item.getPack() : "UN");
                    audit.setPrecoRegular(item.getPrecoRegular());
                    audit.setPrecoPromocao(item.getPrecoPromocao());
                    audit.setTemPromocao(item.getTemPromocao());
                    audit.setSemEtiqueta(item.getSemEtiqueta());
                    audit.setValidado(false);
                    audit.setDataCriacao(LocalDateTime.now());
                    artigoCriadoAppRepository.save(audit);
                } catch (Exception exAudit) {
                    System.err.println("Erro ao registar auditoria artigo criado app: " + exAudit.getMessage());
                }
            }

            if (master != null) {
                // If this is a created article and the user edited its description, update master
                if (("CRIADO_APP".equalsIgnoreCase(master.getDescricaoSubCategoria()) || "Artigos Criados".equalsIgnoreCase(master.getDescricaoSubCategoria()) || "Outros".equalsIgnoreCase(master.getDescricaoArea()))
                        && item.getDescricaoArtigo() != null && !item.getDescricaoArtigo().trim().isEmpty()
                        && !item.getDescricaoArtigo().trim().equals(master.getDescricaoArtigo())) {
                    master.setDescricaoArtigo(item.getDescricaoArtigo().trim());
                    master = repository.save(master);
                }

                String lInsignia = item.getInsignia() != null ? item.getInsignia().trim() : "Pingo Doce";
                String lLoja = item.getLoja() != null ? item.getLoja().trim() : "Geral";
                String lojaKey = lInsignia.toLowerCase() + "|" + lLoja.toLowerCase();
                LojaInsignia lojaInsignia = lojaCache.computeIfAbsent(lojaKey, k ->
                    lojaInsigniaRepository.findByInsigniaAndLoja(lInsignia, lLoja)
                        .orElseGet(() -> {
                            LojaInsignia li = new LojaInsignia();
                            li.setInsignia(lInsignia);
                            li.setLoja(lLoja);
                            return lojaInsigniaRepository.save(li);
                        })
                );

                CabazRecolha recolha = saveOrUpdateRecolhaInternal(user, master.getSemana(), lojaInsignia.getId(), master.getId(), item, master, false);

                item.setId(master.getId());
                item.setCodigoArtigo(master.getCodigoArtigo());
                item.setRecolhido(true);
                item.setPesoVariavel(recolha.getPesoVariavel());
                item.setSemEtiqueta(recolha.getSemEtiqueta());
                item.setCabazSemanalId(recolha.getCabazSemanalId());
                item.setPrecoConvertido(recolha.getPrecoConvertido());
                item.setPrecoPromoConvertido(recolha.getPrecoPromoConvertido());
                result.add(item);
            }
        }
        cabazRecolhaRepository.flush();
        return ResponseEntity.ok(result);
    }

    // GET by EAN (barcode)
    @GetMapping("/ean/{ean}")
    public ResponseEntity<CabazSemanal> getByEan(
            @PathVariable String ean,
            @RequestParam(required = false) String semana,
            @RequestParam(required = false) String numeroCabaz) {
        String normalized = normalizeCode(ean);

        List<CabazSemanal> list;
        boolean hasBasketFilter = semana != null && !semana.isBlank() && numeroCabaz != null && !numeroCabaz.isBlank() && !"null".equalsIgnoreCase(numeroCabaz);

        if (hasBasketFilter) {
            list = repository.findBySemanaAndNumeroCabazAndCodigoArtigo(semana, numeroCabaz, normalized);
            if (list.isEmpty() && normalized.startsWith("0")) {
                list = repository.findBySemanaAndNumeroCabazAndCodigoArtigo(semana, numeroCabaz, normalized.replaceFirst("^0+", ""));
            }
            if (list.isEmpty()) {
                String mappedArtigo = eanMappingService.mapEanToArtigo(normalized).orElse(null);
                if (mappedArtigo != null && !mappedArtigo.isBlank()) {
                    list = repository.findBySemanaAndNumeroCabazAndCodigoArtigo(semana, numeroCabaz, mappedArtigo);
                    if (list.isEmpty() && mappedArtigo.startsWith("0")) {
                        list = repository.findBySemanaAndNumeroCabazAndCodigoArtigo(semana, numeroCabaz, mappedArtigo.replaceFirst("^0+", ""));
                    }
                }
            }
        } else {
            list = repository.findByCodigoArtigo(normalized);
            if (list.isEmpty() && normalized.startsWith("0")) {
                list = repository.findByCodigoArtigo(normalized.replaceFirst("^0+", ""));
            }

            if (list.isEmpty()) {
                String mappedArtigo = eanMappingService.mapEanToArtigo(normalized).orElse(null);
                if (mappedArtigo != null && !mappedArtigo.isBlank()) {
                    list = repository.findByCodigoArtigo(mappedArtigo);
                    if (list.isEmpty() && mappedArtigo.startsWith("0")) {
                        list = repository.findByCodigoArtigo(mappedArtigo.replaceFirst("^0+", ""));
                    }
                }
            }
        }

        if (!list.isEmpty()) {
            return ResponseEntity.ok(list.get(0));
        }
        return ResponseEntity.notFound().build();
    }

    private String normalizeCode(String value) {
        if (value == null) {
            return "";
        }
        return value.replaceAll("[^0-9]", "").trim();
    }

    // GET all (Legacy support)
    @GetMapping
    public List<CabazSemanal> getAll() {
        return repository.findAll();
    }

    // GET by id
    @GetMapping("/{id}")
    public ResponseEntity<CabazSemanal> getById(@PathVariable Long id) {
        return repository.findById(id)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    // GET search by area (Legacy support)
    @GetMapping("/search/area")
    public List<CabazSemanal> searchByArea(@RequestParam String q) {
        return repository.findByDescricaoAreaContainingIgnoreCase(q);
    }

    // GET search by category (Legacy support)
    @GetMapping("/search/categoria")
    public List<CabazSemanal> searchByCategoria(@RequestParam String q) {
        return repository.findByDescricaoCategoriaContainingIgnoreCase(q);
    }

    // GET by category manager (Legacy support)
    @GetMapping("/search/manager")
    public List<CabazSemanal> searchByManager(@RequestParam String q) {
        return repository.findByNomeCategoryManagerIgnoreCase(q);
    }

    // GET all distinct insignias
    @GetMapping("/insignias-todas")
    public List<String> getAllDistinctInsignias() {
        return lojaInsigniaRepository.findDistinctInsignias();
    }

    // GET unique baskets for a week
    @GetMapping("/cabazes-unicos")
    public List<Map<String, String>> getCabazesUnicos(@RequestParam String semana) {
        List<Object[]> raw = repository.findDistinctBasketsBySemana(semana);
        Map<String, String> basketMap = new LinkedHashMap<>();
        for (Object[] row : raw) {
            String num = row[0] != null ? (String) row[0] : "";
            String desc = row[1] != null ? (String) row[1] : "";
            if (!basketMap.containsKey(num) || "CABAZ SEMANAL".equalsIgnoreCase(basketMap.get(num))) {
                basketMap.put(num, desc);
            }
        }
        return basketMap.entrySet().stream().map(entry -> {
            Map<String, String> map = new HashMap<>();
            map.put("numeroCabaz", entry.getKey());
            map.put("descricaoCabaz", entry.getValue());
            return map;
        }).collect(Collectors.toList());
    }

    // POST create new store/insignia (Nova Loja)
    @PostMapping("/lojas")
    public ResponseEntity<LojaInsignia> createLoja(@RequestBody LojaInsignia newLoja) {
        Optional<LojaInsignia> existing = lojaInsigniaRepository.findByInsigniaAndLoja(
            newLoja.getInsignia(), newLoja.getLoja()
        );
        if (existing.isPresent()) {
            return ResponseEntity.ok(existing.get());
        }
        LojaInsignia saved = lojaInsigniaRepository.save(newLoja);
        return ResponseEntity.ok(saved);
    }

    // GET progress cards (progresso-lojas)
    @GetMapping("/progresso-lojas")
    public ResponseEntity<List<Map<String, Object>>> getStoreProgress(@RequestParam String semana, Principal principal) {
        String username = principal.getName();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new RuntimeException("User not found"));

        List<Object[]> stats = cabazRecolhaRepository.getStoreProgressStats(semana, user.getId());
        List<Map<String, Object>> result = new ArrayList<>();
        for (Object[] row : stats) {
            Map<String, Object> map = new HashMap<>();
            map.put("insignia", row[0]);
            map.put("loja", row[1]);
            map.put("numeroCabaz", row[2]);
            map.put("descricaoCabaz", row[3]);
            map.put("recolhidos", row[4] != null ? ((Number) row[4]).longValue() : 0L);
            map.put("total", row[5] != null ? ((Number) row[5]).longValue() : 0L);
            map.put("semana", semana);
            // Include concluido helper flag
            long total = row[5] != null ? ((Number) row[5]).longValue() : 0L;
            long recolhidos = row[4] != null ? ((Number) row[4]).longValue() : 0L;
            map.put("concluido", total > 0 && recolhidos >= total);
            result.add(map);
        }
        return ResponseEntity.ok(result);
    }

    // GET progress of a week
    @GetMapping("/progresso")
    public ResponseEntity<Map<String, Object>> getWeekProgress(@RequestParam String semana, Principal principal) {
        String username = principal.getName();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new RuntimeException("User not found"));

        long total = repository.countUniqueArticlesBySemana(semana);
        long collected = cabazRecolhaRepository.countByUserAndSemana(user, semana);
        Map<String, Object> progress = new HashMap<>();
        progress.put("total", total);
        progress.put("collected", collected);
        return ResponseEntity.ok(progress);
    }

    // GET daily collection stats for a week
    @GetMapping("/progresso-diario")
    public ResponseEntity<List<Map<String, Object>>> getDailyProgress(@RequestParam String semana, Principal principal) {
        String username = principal.getName();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new RuntimeException("User not found"));

        List<Object[]> raw = cabazRecolhaRepository.findDailyCollectionStatsBySemanaAndUser(semana, user.getId());
        String[] days = {"Seg", "Ter", "Qua", "Qui", "Sex", "Sab", "Dom"};
        Map<Integer, Long> counts = new HashMap<>();
        for (Object[] row : raw) {
            if (row[0] != null) {
                int dow = ((Number) row[0]).intValue();
                long count = ((Number) row[1]).longValue();
                counts.put(dow, count);
            }
        }
        List<Map<String, Object>> result = new ArrayList<>();
        for (int i = 1; i <= 7; i++) {
            Map<String, Object> map = new HashMap<>();
            map.put("x", days[i - 1]);
            map.put("y", counts.getOrDefault(i, 0L));
            result.add(map);
        }
        return ResponseEntity.ok(result);
    }

    // POST create
    @PostMapping
    public ResponseEntity<CabazSemanal> create(@RequestBody CabazSemanal cabaz, Principal principal) {
        CabazSemanal savedTemplate = repository.save(cabaz);
        return ResponseEntity.ok(savedTemplate);
    }

    // PUT update
    @PutMapping("/{id}")
    public ResponseEntity<CabazSemanalDTO> update(@PathVariable Long id, @RequestBody CabazSemanalDTO updated, Principal principal) {
        String username = principal.getName();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new RuntimeException("User not found"));

        CabazSemanal master = repository.findById(id)
                .orElseThrow(() -> new RuntimeException("Master article not found"));

        // Retrieve the LojaInsignia combination
        LojaInsignia lojaInsignia = lojaInsigniaRepository.findByInsigniaAndLoja(updated.getInsignia(), updated.getLoja())
                .orElseThrow(() -> new RuntimeException("Loja/Insignia combination not found"));

        CabazRecolha saved = saveOrUpdateRecolhaAtomic(user, master.getSemana(), lojaInsignia.getId(), master.getId(), updated, master);

        updated.setId(id);
        updated.setRecolhido(true);
        updated.setPesoVariavel(saved.getPesoVariavel());
        updated.setSemEtiqueta(saved.getSemEtiqueta());
        updated.setCabazSemanalId(saved.getCabazSemanalId());
        updated.setDataRecolha(saved.getDataRecolha());
        updated.setDiaRecolha(saved.getDiaRecolha());

        return ResponseEntity.ok(updated);
    }

    // DELETE
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        if (!repository.existsById(id)) return ResponseEntity.notFound().build();
        repository.deleteById(id);
        return ResponseEntity.noContent().build();
    }

    // DELETE recolhas of a store
    @DeleteMapping("/recolha")
    public ResponseEntity<Void> deleteStoreRecolhas(
            @RequestParam String semana,
            @RequestParam String insignia,
            @RequestParam String loja,
            @RequestParam(required = false) String numeroCabaz,
            Principal principal) {
        String username = principal.getName();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new RuntimeException("User not found"));

        Optional<LojaInsignia> lojaInsigniaOpt = lojaInsigniaRepository.findByInsigniaAndLoja(insignia, loja);
        if (lojaInsigniaOpt.isPresent()) {
            if (numeroCabaz == null || numeroCabaz.trim().isEmpty() || numeroCabaz.equals("null")) {
                cabazRecolhaRepository.deleteByUserAndSemanaAndLojaInsigniaId(user, semana, lojaInsigniaOpt.get().getId());
            } else {
                cabazRecolhaRepository.deleteByUserAndSemanaAndLojaInsigniaIdAndNumeroCabaz(
                        user.getId(), semana, lojaInsigniaOpt.get().getId(), numeroCabaz);
            }
        }
        return ResponseEntity.noContent().build();
    }

    private static class ParsedQty {
        final double value;
        final String unit;
        ParsedQty(double value, String unit) {
            this.value = value;
            this.unit = unit;
        }
    }

    private ParsedQty parseQtyString(String raw, boolean isFraldaContext) {
        if (raw == null || raw.trim().isEmpty()) return null;
        String s = raw.trim().toUpperCase().replace(",", ".");

        // Remove percentages (e.g., 6.36 %, 12 % VOL) so they are not parsed as quantities
        s = s.replaceAll("\\d+(?:\\.\\d+)?\\s*%", " ");

        try {
            // 1. Fraldas / Resguardos / Cuida Bebé: strictly look for quantity before UN (e.g. 40UN, 56 UN, 92UN)
            if (isFraldaContext || s.contains("FRALDA") || s.contains("RESGUARDO") || s.contains("CUIDA BEB")) {
                java.util.regex.Matcher mUn = java.util.regex.Pattern.compile("\\b(\\d+)\\s*(?:UN|UD|UNID|UNIDADES)\\b").matcher(s);
                if (mUn.find()) {
                    return new ParsedQty(Double.parseDouble(mUn.group(1)), "UN");
                }
            }

            // 2. Multipack pattern: NxM Unit, e.g. 6X33CL, 4X20UN, 12X1L
            java.util.regex.Matcher mPack = java.util.regex.Pattern.compile("\\b(\\d+(?:\\.\\d+)?)\\s*[X*]\\s*(\\d+(?:\\.\\d+)?)\\s*([A-Za-z]+)(?:\\d{6,})?\\b").matcher(s);
            while (mPack.find()) {
                String unit = mPack.group(3).trim();
                if (unit.equalsIgnoreCase("CM") || unit.equalsIgnoreCase("MM") || unit.equalsIgnoreCase("M")) {
                    continue; // Skip physical dimensions (e.g. 45*60CM)
                }
                double count = Double.parseDouble(mPack.group(1));
                double val = Double.parseDouble(mPack.group(2));
                ParsedQty norm = normalizeQtyUnit(count * val, unit);
                if (norm != null) return norm;
            }

            // Standalone unit e.g. "AUCHAN KG" or "AUCHAN LT" without explicit number
            if (s.matches(".*\\b(KG|KGS|KILO|KILOS)\\b.*") && !s.matches(".*\\d+\\s*(KG|KGS|KILO|KILOS)\\b.*")) {
                return new ParsedQty(1000.0, "G");
            } else if (s.matches(".*\\b(L|LT|LTR|LITRO|LITROS)\\b.*") && !s.matches(".*\\d+\\s*(L|LT|LTR|LITRO|LITROS)\\b.*")) {
                return new ParsedQty(1000.0, "ML");
            }

            // 3. Standard quantity with unit: number immediately before a valid unit of measure
            // Accommodates trailing CNP numbers like 240ML8232827
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("\\b(\\d+(?:\\.\\d+)?)\\s*([A-Za-z]+)(?:\\d{6,})?\\b").matcher(s);
            while (m.find()) {
                double val = Double.parseDouble(m.group(1));
                String unit = m.group(2).trim();
                ParsedQty norm = normalizeQtyUnit(val, unit);
                if (norm != null) {
                    return norm;
                }
            }

            // 4. Pure numeric quantity with no letters (e.g. "0.3" or "50" from numeric database fields)
            if (s.matches("^\\d+(?:\\.\\d+)?$")) {
                double val = Double.parseDouble(s);
                return new ParsedQty(val, "PURE_NUM");
            }
        } catch (Exception ignored) {}
        return null;
    }

    private ParsedQty normalizeQtyUnit(double val, String unitStr) {
        if (unitStr == null) return null;
        unitStr = unitStr.trim().toUpperCase();

        // Weight -> normalize to Grams (G)
        if (unitStr.equals("KG") || unitStr.equals("KILOS") || unitStr.equals("KILO") || unitStr.equals("KGS")) {
            return new ParsedQty(val * 1000.0, "G");
        } else if (unitStr.equals("G") || unitStr.equals("GR") || unitStr.equals("GRAMAS") || unitStr.equals("GRS") || unitStr.equals("GRAMA")) {
            return new ParsedQty(val, "G");
        } 
        // Volume -> normalize to Milliliters (ML)
        else if (unitStr.equals("L") || unitStr.equals("LT") || unitStr.equals("LITRO") || unitStr.equals("LITROS") || unitStr.equals("LTS")) {
            return new ParsedQty(val * 1000.0, "ML");
        } else if (unitStr.equals("CL")) {
            return new ParsedQty(val * 10.0, "ML");
        } else if (unitStr.equals("DL")) {
            return new ParsedQty(val * 100.0, "ML");
        } else if (unitStr.equals("ML")) {
            return new ParsedQty(val, "ML");
        } 
        // Count -> normalize to UN
        else if (unitStr.equals("UN") || unitStr.equals("UNID") || unitStr.equals("UNIDADE") || unitStr.equals("UNIDADES") || unitStr.equals("UD")
                || unitStr.equals("ROLO") || unitStr.equals("ROLOS")
                || unitStr.equals("DOSES") || unitStr.equals("DOSE") || unitStr.equals("D") || unitStr.equals("LAV") || unitStr.equals("LAVAGENS")
                || unitStr.equals("COMP") || unitStr.equals("COMPRIMIDOS") || unitStr.equals("CAPS") || unitStr.equals("CAPSULAS")
                || unitStr.equals("SAQ") || unitStr.equals("SAQUETAS") || unitStr.contains("CPG") || unitStr.contains("CPP")) {
            return new ParsedQty(val, "UN");
        }
        return null; // Reject non-units (e.g., "UP" from 7UP, brand codes, etc.)
    }

    private final java.util.Map<String, Optional<ArtigoConcorrencia>> acCache = new java.util.concurrent.ConcurrentHashMap<>();

    private boolean isFraldaProduct(CabazSemanal master) {
        if (master != null) {
            String fullDesc = (master.getDescricaoArtigo() != null ? master.getDescricaoArtigo() : "") + " " +
                              (master.getDescricaoCategoria() != null ? master.getDescricaoCategoria() : "") + " " +
                              (master.getDescricaoSubCategoria() != null ? master.getDescricaoSubCategoria() : "");
            String upper = fullDesc.toUpperCase();
            return upper.contains("FRALDA") || upper.contains("CUIDA BEB") || upper.contains("RESGUARDO");
        }
        return false;
    }

    private String getQtdPdString(ArtigoConcorrencia ac, CabazSemanal master) {
        if (ac != null && ac.getQuantidadeLiquidaPd() != null && !ac.getQuantidadeLiquidaPd().trim().isEmpty()) {
            return ac.getQuantidadeLiquidaPd().trim();
        }
        if (master != null && master.getQuantidadeLiquida() != null && !master.getQuantidadeLiquida().trim().isEmpty() && !"1 UN".equalsIgnoreCase(master.getQuantidadeLiquida().trim())) {
            return master.getQuantidadeLiquida().trim();
        }
        if (master != null) {
            return master.getDescricaoArtigo();
        }
        return null;
    }

    private BigDecimal calculateConvertedPrice(BigDecimal price, CabazSemanal master, CabazSemanalDTO item, CabazRecolha recolha) {
        return calculateConvertedPrice(price, master, item, recolha, null);
    }

    private BigDecimal calculateConvertedPrice(BigDecimal price, CabazSemanal master, CabazSemanalDTO item, CabazRecolha recolha, String insigniaFallback) {
        if (price == null || price.compareTo(BigDecimal.ZERO) <= 0) {
            return price;
        }

        try {
            boolean isPesoVariavel = Boolean.TRUE.equals(recolha != null ? recolha.getPesoVariavel() : (item != null ? item.getPesoVariavel() : Boolean.FALSE));

            // Custom quantity entered by shopper (e.g. from weight scale or manual variation)
            String customShopperQty = null;
            if (recolha != null && recolha.getConteudoLiquido() != null && !recolha.getConteudoLiquido().trim().isEmpty()) {
                customShopperQty = recolha.getConteudoLiquido().trim();
            } else if (item != null && item.getConteudoLiquido() != null && !item.getConteudoLiquido().trim().isEmpty()) {
                customShopperQty = item.getConteudoLiquido().trim();
            }

            // Determine brand type: Marca Propria vs Fornecedor
            String tipoMarca = null;
            if (item != null && item.getTipoMarca() != null && !item.getTipoMarca().trim().isEmpty()) {
                tipoMarca = item.getTipoMarca().trim();
            } else if (master != null && master.getTipoMarca() != null && !master.getTipoMarca().trim().isEmpty()) {
                tipoMarca = master.getTipoMarca().trim();
            }

            boolean isMarcaPropria = true;
            if (tipoMarca != null) {
                String tmUpper = tipoMarca.toUpperCase();
                if (tmUpper.contains("FORNECEDOR") || tmUpper.contains("FABRICANTE")) {
                    isMarcaPropria = false;
                }
            }

            // Retrieve ArtigoConcorrencia (preferring exact collected EAN when multiple regional relations exist)
            String insignia = (item != null && item.getInsignia() != null && !item.getInsignia().trim().isEmpty())
                    ? item.getInsignia().trim() : insigniaFallback;
            String codigoArtigo = master != null && master.getCodigoArtigo() != null ? master.getCodigoArtigo().trim() : (item != null ? item.getCodigoArtigo() : null);
            String collectedEan = (item != null && item.getEan() != null && !item.getEan().trim().isEmpty())
                    ? item.getEan().trim() : null;

            ArtigoConcorrencia ac = null;
            List<ArtigoConcorrencia> allAcForInsignia = null;
            if (insignia != null && codigoArtigo != null) {
                String cleanEanKey = collectedEan != null ? collectedEan.replaceFirst("^0+", "") : "";
                String key = insignia.toLowerCase() + "|" + codigoArtigo + "|" + cleanEanKey;
                Optional<ArtigoConcorrencia> acOpt = acCache.computeIfAbsent(key, k -> {
                    try {
                        return artigoConcorrenciaRepository.findByInsigniaIgnoreCaseAndCodigoArtigoPreferringEan(insignia, codigoArtigo, collectedEan);
                    } catch (Exception ex) {
                        return Optional.empty();
                    }
                });
                if (acOpt != null && acOpt.isPresent()) {
                    ac = acOpt.get();
                }
                try {
                    allAcForInsignia = artigoConcorrenciaRepository.findAllByInsigniaIgnoreCaseAndCodigoArtigo(insignia, codigoArtigo);
                } catch (Exception ignored) {}
            }

            // Competitor description
            String concDesc = null;
            if (item != null && item.getDescricaoArtigoConcorrente() != null && !item.getDescricaoArtigoConcorrente().trim().isEmpty()) {
                concDesc = item.getDescricaoArtigoConcorrente().trim();
            } else if (ac != null && ac.getDescricaoArtigoConcorrente() != null) {
                concDesc = ac.getDescricaoArtigoConcorrente().trim();
            }

            // 1. If shopper entered custom quantity (e.g. peso variavel or manual override)
            boolean isCustomQtyDifferentFromCompetitor = false;
            if (customShopperQty != null && ac != null && ac.getQuantidadeLiquida() != null) {
                boolean matchesAnyMappedQty = customShopperQty.equalsIgnoreCase(ac.getQuantidadeLiquida().trim());
                if (!matchesAnyMappedQty && !isPesoVariavel && allAcForInsignia != null && allAcForInsignia.size() > 1) {
                    for (ArtigoConcorrencia sibling : allAcForInsignia) {
                        if (sibling.getQuantidadeLiquida() != null && customShopperQty.equalsIgnoreCase(sibling.getQuantidadeLiquida().trim())) {
                            matchesAnyMappedQty = true;
                            break;
                        }
                    }
                }
                isCustomQtyDifferentFromCompetitor = !matchesAnyMappedQty;
            }

            if ((isPesoVariavel || isCustomQtyDifferentFromCompetitor) && customShopperQty != null) {
                boolean isFralda = isFraldaProduct(master);
                String qtdPdStr = getQtdPdString(ac, master);
                ParsedQty pdQty = parseQtyString(qtdPdStr, isFralda);
                ParsedQty customQty = parseQtyString(customShopperQty, isFralda);
                if (pdQty != null && customQty != null && customQty.value > 0 && pdQty.value > 0) {
                    double vPd = pdQty.value;
                    double vCustom = customQty.value;
                    if (vPd <= 10.0 && vCustom > 20.0 && !pdQty.unit.equals("UN")) {
                        vPd *= 1000.0;
                    } else if (vCustom <= 10.0 && vPd > 20.0 && !customQty.unit.equals("UN")) {
                        vCustom *= 1000.0;
                    }
                    if (Math.abs(vPd - vCustom) > 0.0001) {
                        double ratio = vPd / vCustom;
                        if (ratio >= 0.01 && ratio <= 100.0) {
                            return price.multiply(BigDecimal.valueOf(vPd))
                                        .divide(BigDecimal.valueOf(vCustom), 6, java.math.RoundingMode.HALF_UP)
                                        .setScale(2, java.math.RoundingMode.HALF_UP);
                        }
                    } else {
                        return price;
                    }
                }
            }

            // 2. Standard collection (without custom shopper quantity)
            // Rule: "Apenas os artigos de Marca Propria ou gramagens diferentes e que irao ter conversoes de preços"
            if (ac != null) {
                BigDecimal fator = ac.getFatorConversao();
                boolean isSameGrammage = (fator == null || fator.compareTo(BigDecimal.ONE) == 0);

                if (!isMarcaPropria && isSameGrammage) {
                    // Marca Fornecedor with same grammage -> MUST NOT CONVERT!
                    return price;
                }

                if (fator != null && fator.compareTo(BigDecimal.ZERO) > 0) {
                    if (isMarcaPropria || !isSameGrammage) {
                        return price.multiply(fator).setScale(2, java.math.RoundingMode.HALF_UP);
                    }
                }
            }

            // 3. Fallback: If AC has no factor or is missing
            if (!isMarcaPropria && (concDesc == null || concDesc.isEmpty() || concDesc.equalsIgnoreCase(master != null ? master.getDescricaoArtigo() : ""))) {
                return price;
            }

            boolean isFralda = isFraldaProduct(master);
            String qtdPdStr = getQtdPdString(ac, master);
            ParsedQty pdQty = parseQtyString(qtdPdStr, isFralda);

            String qtdConcStr = ac != null && ac.getQuantidadeLiquida() != null ? ac.getQuantidadeLiquida() : concDesc;
            ParsedQty concQty = parseQtyString(qtdConcStr, isFralda);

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
                    return price;
                }

                if (diffGrammage) {
                    double ratio = vPd / vConc;
                    if (ratio >= 0.01 && ratio <= 100.0) {
                        return price.multiply(BigDecimal.valueOf(vPd))
                                    .divide(BigDecimal.valueOf(vConc), 6, java.math.RoundingMode.HALF_UP)
                                    .setScale(2, java.math.RoundingMode.HALF_UP);
                    }
                }
            }
        } catch (Exception e) {
            // Em caso de qualquer erro de parsing, manter de forma segura o preço original levantado
        }
        return price;
    }

    @PostMapping("/gps-logs")
    public ResponseEntity<Map<String, Object>> syncGpsLogs(@RequestBody List<Map<String, Object>> logs, Principal principal) {
        String authUsername = (principal != null && principal.getName() != null) ? principal.getName() : null;
        int count = 0;
        if (logs != null) {
            for (Map<String, Object> log : logs) {
                try {
                    String username = authUsername;
                    if (username == null || username.trim().isEmpty() || "desconhecido".equalsIgnoreCase(username)) {
                        username = (String) log.get("username");
                    }
                    if (username == null || username.trim().isEmpty()) {
                        username = "desconhecido";
                    }
                    String actionType = (String) log.get("action_type");
                    Double lat = ((Number) log.get("latitude")).doubleValue();
                    Double lng = ((Number) log.get("longitude")).doubleValue();
                    Double acc = log.get("accuracy") != null ? ((Number) log.get("accuracy")).doubleValue() : null;
                    String recordedAtStr = (String) log.get("recorded_at");
                    
                    String sql = "INSERT INTO shoppers_gps_logs (username, action_type, latitude, longitude, accuracy, recorded_at) VALUES (?, ?, ?, ?, ?, ?::timestamp)";
                    jdbcTemplate.update(sql, username, actionType, lat, lng, acc, recordedAtStr);
                    count++;
                } catch (Exception e) {
                    System.err.println("Error inserting GPS log: " + e.getMessage());
                }
            }
        }
        Map<String, Object> response = new HashMap<>();
        response.put("success", true);
        response.put("count", count);
        return ResponseEntity.ok(response);
    }
}