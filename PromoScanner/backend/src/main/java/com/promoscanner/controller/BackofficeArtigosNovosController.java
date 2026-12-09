package com.promoscanner.controller;

import com.promoscanner.service.ArtigosNovosExcelService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.time.temporal.WeekFields;
import java.util.*;

/**
 * Endpoints exclusivos do Backoffice para gestão e aprovação de Artigos Novos
 * (tabela artigos_criados_app -> aprovação para cabaz_semanal da semana seguinte).
 */
@RestController
@RequestMapping("/api/backoffice/artigos-novos")
@CrossOrigin(origins = "*")
public class BackofficeArtigosNovosController {

    private final JdbcTemplate jdbcTemplate;
    private final ArtigosNovosExcelService excelService;

    @Autowired
    public BackofficeArtigosNovosController(JdbcTemplate jdbcTemplate,
                                            ArtigosNovosExcelService excelService) {
        this.jdbcTemplate = jdbcTemplate;
        this.excelService = excelService;
    }

    BackofficeArtigosNovosController(JdbcTemplate jdbcTemplate) {
        this(jdbcTemplate, null);
    }

    @GetMapping
    public ResponseEntity<?> listar(@RequestParam(value = "semana", required = false) String semana) {
        String semanaAtual = resolveSemanaAtual();
        String proximaSemana = computeProximaSemana(semanaAtual);

        List<String> semanasDisponiveis = jdbcTemplate.queryForList(
                "SELECT DISTINCT semana FROM artigos_criados_app WHERE semana IS NOT NULL AND TRIM(semana) <> '' ORDER BY semana DESC",
                String.class);

        List<Map<String, Object>> items;
        if (semana != null && !semana.isBlank() && !"ALL".equalsIgnoreCase(semana.trim())) {
            items = jdbcTemplate.queryForList(
                    """
                    SELECT id, user_id, username, ean, codigo_artigo, descricao_artigo, semana,
                           insignia, loja, tipo_marca, conteudo_liquido, umv, pack,
                           preco_regular, preco_promocao, tem_promocao, sem_etiqueta, validado, data_criacao
                    FROM artigos_criados_app
                    WHERE semana = ?
                    ORDER BY data_criacao DESC, id DESC
                    """,
                    semana.trim());
        } else {
            items = jdbcTemplate.queryForList(
                    """
                    SELECT id, user_id, username, ean, codigo_artigo, descricao_artigo, semana,
                           insignia, loja, tipo_marca, conteudo_liquido, umv, pack,
                           preco_regular, preco_promocao, tem_promocao, sem_etiqueta, validado, data_criacao
                    FROM artigos_criados_app
                    ORDER BY data_criacao DESC, id DESC
                    """);
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("semanaAtual", semanaAtual);
        response.put("proximaSemana", proximaSemana);
        response.put("semanasDisponiveis", semanasDisponiveis);
        response.put("total", items.size());
        response.put("items", items);
        return ResponseEntity.ok(response);
    }

    @PostMapping("/aprovar")
    @Transactional
    public ResponseEntity<?> aprovar(@RequestBody(required = false) Map<String, Object> body,
                                     Authentication auth) {
        if (!canWrite(auth)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Sem permissão para aprovar artigos novos"));
        }
        if (body == null || !(body.get("ids") instanceof List<?> rawIds) || rawIds.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "Indique pelo menos um artigo (ids) para aprovar"));
        }

        List<Long> ids = new ArrayList<>();
        for (Object o : rawIds) {
            if (o instanceof Number n) {
                ids.add(n.longValue());
            } else if (o != null) {
                try {
                    ids.add(Long.parseLong(o.toString().trim()));
                } catch (NumberFormatException ignored) {
                }
            }
        }
        if (ids.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "IDs inválidos"));
        }

        String semanaAtual = resolveSemanaAtual();
        String semanaDestino = body.get("semanaDestino") != null && !body.get("semanaDestino").toString().isBlank()
                ? body.get("semanaDestino").toString().trim()
                : computeProximaSemana(semanaAtual);
        String numeroCabaz = body.get("numeroCabaz") != null && !body.get("numeroCabaz").toString().isBlank()
                ? body.get("numeroCabaz").toString().trim()
                : "230";
        String descricaoCabaz = body.get("descricaoCabaz") != null && !body.get("descricaoCabaz").toString().isBlank()
                ? body.get("descricaoCabaz").toString().trim()
                : "CENTRAL TOTAL";

        int aprovados = 0;
        int adicionadosCabaz = 0;
        int jaExistiam = 0;
        List<ArtigosNovosExcelService.ArtigoAprovadoInput> paraXlsx = new ArrayList<>();
        Map<Long, String> codigosGerados = new LinkedHashMap<>();

        Set<String> usedCodes = new HashSet<>();
        usedCodes.addAll(jdbcTemplate.queryForList(
                "SELECT DISTINCT codigo_artigo FROM cabaz_semanal WHERE codigo_artigo IS NOT NULL", String.class));
        usedCodes.addAll(jdbcTemplate.queryForList(
                "SELECT DISTINCT codigo_artigo FROM artigos_criados_app WHERE codigo_artigo IS NOT NULL", String.class));
        if (excelService != null) {
            usedCodes.addAll(excelService.collectExistingCodesFromXlsx());
        }

        for (Long id : ids) {
            List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                    """
                    SELECT id, ean, codigo_artigo, descricao_artigo, insignia, loja,
                           tipo_marca, conteudo_liquido, umv, preco_regular, preco_promocao, tem_promocao
                    FROM artigos_criados_app
                    WHERE id = ?
                    """,
                    id);
            if (rows.isEmpty()) {
                continue;
            }
            Map<String, Object> art = rows.get(0);
            String existingCode = art.get("codigo_artigo") == null ? "" : art.get("codigo_artigo").toString().trim();
            String codigo;
            if (!existingCode.isBlank() && !existingCode.startsWith("APP-")) {
                codigo = existingCode;
            } else if (excelService != null) {
                codigo = excelService.generateUniqueRandomCode(usedCodes);
            } else {
                codigo = "APP-" + id;
            }
            codigosGerados.put(id, codigo);

            jdbcTemplate.update("UPDATE artigos_criados_app SET validado = true, codigo_artigo = ? WHERE id = ?", codigo, id);
            aprovados++;

            int inserted = jdbcTemplate.update(
                    """
                    INSERT INTO cabaz_semanal (
                        semana, codigo_artigo, descricao_artigo, umv, tipo_marca,
                        quantidade_liquida, numero_cabaz, descricao_cabaz,
                        loja, insignia, preco_regular, preco_promocao, tem_promocao,
                        recolhido, ean, conteudo_liquido
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, false, ?, ?)
                    ON CONFLICT (semana, codigo_artigo, numero_cabaz) DO NOTHING
                    """,
                    semanaDestino,
                    codigo,
                    art.get("descricao_artigo"),
                    art.get("umv"),
                    art.get("tipo_marca"),
                    art.get("conteudo_liquido"),
                    numeroCabaz,
                    descricaoCabaz,
                    art.get("loja"),
                    art.get("insignia"),
                    art.get("preco_regular"),
                    art.get("preco_promocao"),
                    Boolean.TRUE.equals(art.get("tem_promocao")),
                    art.get("ean"),
                    art.get("conteudo_liquido"));

            if (inserted > 0) {
                adicionadosCabaz++;
            } else {
                jaExistiam++;
            }

            paraXlsx.add(new ArtigosNovosExcelService.ArtigoAprovadoInput(
                    id,
                    codigo,
                    art.get("descricao_artigo") != null ? art.get("descricao_artigo").toString() : "",
                    art.get("ean") != null ? art.get("ean").toString() : "",
                    art.get("insignia") != null ? art.get("insignia").toString() : "",
                    art.get("tipo_marca") != null ? art.get("tipo_marca").toString() : "",
                    art.get("umv") != null ? art.get("umv").toString() : "UN",
                    art.get("conteudo_liquido") != null ? art.get("conteudo_liquido").toString() : "",
                    numeroCabaz,
                    descricaoCabaz
            ));
        }

        ArtigosNovosExcelService.IntegracaoResult xlsxRes = excelService != null
                ? excelService.gerarVersoesXlsx(paraXlsx)
                : new ArtigosNovosExcelService.IntegracaoResult(List.of(), List.of());

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("status", "approved");
        result.put("semanaDestino", semanaDestino);
        result.put("numeroCabaz", numeroCabaz);
        result.put("descricaoCabaz", descricaoCabaz);
        result.put("aprovados", aprovados);
        result.put("adicionadosCabaz", adicionadosCabaz);
        result.put("jaExistiam", jaExistiam);
        result.put("codigosGerados", codigosGerados);
        result.put("ficheirosGerados", xlsxRes.ficheirosGerados());
        result.put("avisos", xlsxRes.avisos());
        return ResponseEntity.ok(result);
    }

    String resolveSemanaAtual() {
        List<String> rows = jdbcTemplate.queryForList(
                "SELECT MAX(semana) FROM cabaz_semanal WHERE semana IS NOT NULL AND TRIM(semana) <> ''",
                String.class);
        if (!rows.isEmpty() && rows.get(0) != null && !rows.get(0).isBlank()) {
            return rows.get(0).trim();
        }
        LocalDate now = LocalDate.now();
        int year = now.get(WeekFields.ISO.weekBasedYear());
        int week = now.get(WeekFields.ISO.weekOfWeekBasedYear());
        return String.format("%04d%02d", year, week);
    }

    static String computeProximaSemana(String semanaAtual) {
        if (semanaAtual != null && semanaAtual.matches("\\d{6}")) {
            int year = Integer.parseInt(semanaAtual.substring(0, 4));
            int week = Integer.parseInt(semanaAtual.substring(4, 6));
            if (week >= 52) {
                return String.format("%04d01", year + 1);
            }
            return String.format("%04d%02d", year, week + 1);
        }
        return semanaAtual == null ? "" : semanaAtual;
    }

    private boolean canWrite(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) {
            return false;
        }
        for (GrantedAuthority ga : auth.getAuthorities()) {
            String role = ga.getAuthority();
            if ("ROLE_ADMIN".equalsIgnoreCase(role)
                    || "ADMIN".equalsIgnoreCase(role)
                    || "ROLE_OPERATOR".equalsIgnoreCase(role)
                    || "OPERATOR".equalsIgnoreCase(role)) {
                return true;
            }
        }
        return false;
    }
}
