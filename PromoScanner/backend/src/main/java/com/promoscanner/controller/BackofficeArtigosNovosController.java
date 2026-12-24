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

    private void reconcileAlreadyMappedArtigosNovos() {
        try {
            // 1. Auto-aprovar artigos criados na App cujo EAN já foi carregado em artigos_ean (respeitando isolamento Continente Madeira)
            jdbcTemplate.update(
                    """
                    UPDATE artigos_criados_app aca
                    SET validado = true,
                        codigo_artigo = matched.codigo_artigo
                    FROM (
                        SELECT DISTINCT ON (aca0.id)
                               aca0.id AS aca_id,
                               ae.codigo_artigo
                        FROM artigos_criados_app aca0
                        JOIN artigos_ean ae ON TRIM(ae.ean) = TRIM(aca0.ean)
                        WHERE COALESCE(aca0.validado, false) = false
                          AND aca0.ean IS NOT NULL AND TRIM(aca0.ean) <> ''
                          AND ae.codigo_artigo IS NOT NULL AND TRIM(ae.codigo_artigo) <> ''
                          AND (
                              LOWER(TRIM(ae.insignia)) = LOWER(TRIM(COALESCE(aca0.insignia, '')))
                              OR LOWER(TRIM(ae.insignia)) = 'geral'
                              OR (
                                  UPPER(TRIM(COALESCE(aca0.insignia, ''))) IN ('CONTINENTE', 'CNT BOM DIA', 'CNT MODELO')
                                  AND UPPER(TRIM(ae.insignia)) IN ('CONTINENTE', 'CNT BOM DIA', 'CNT MODELO')
                              )
                          )
                        ORDER BY aca0.id,
                                 CASE
                                     WHEN LOWER(TRIM(ae.insignia)) = LOWER(TRIM(COALESCE(aca0.insignia, ''))) THEN 0
                                     WHEN LOWER(TRIM(ae.insignia)) = 'geral' THEN 2
                                     ELSE 1
                                 END,
                                 ae.id DESC
                    ) matched
                    WHERE aca.id = matched.aca_id
                    """
            );

            // 2. Auto-aprovar artigos criados na App cuja descrição concorrente + insígnia já consta em artigos_concorrencia
            jdbcTemplate.update(
                    """
                    UPDATE artigos_criados_app aca
                    SET validado = true,
                        codigo_artigo = matched.codigo_artigo
                    FROM (
                        SELECT DISTINCT ON (aca0.id)
                               aca0.id AS aca_id,
                               ac.codigo_artigo
                        FROM artigos_criados_app aca0
                        JOIN artigos_concorrencia ac
                          ON UPPER(TRIM(ac.descricao_artigo_concorrente)) = UPPER(TRIM(aca0.descricao_artigo))
                        WHERE COALESCE(aca0.validado, false) = false
                          AND aca0.descricao_artigo IS NOT NULL AND TRIM(aca0.descricao_artigo) <> ''
                          AND ac.codigo_artigo IS NOT NULL AND TRIM(ac.codigo_artigo) <> ''
                          AND (
                              LOWER(TRIM(ac.insignia)) = LOWER(TRIM(COALESCE(aca0.insignia, '')))
                              OR (
                                  UPPER(TRIM(COALESCE(aca0.insignia, ''))) IN ('CONTINENTE', 'CNT BOM DIA', 'CNT MODELO')
                                  AND UPPER(TRIM(ac.insignia)) IN ('CONTINENTE', 'CNT BOM DIA', 'CNT MODELO')
                              )
                          )
                        ORDER BY aca0.id, ac.id DESC
                    ) matched
                    WHERE aca.id = matched.aca_id
                    """
            );
        } catch (Exception ignored) {
            // Segura em testes unitários com mocks de JdbcTemplate
        }
    }

    @GetMapping
    public ResponseEntity<?> listar(@RequestParam(value = "semana", required = false) String semana) {
        reconcileAlreadyMappedArtigosNovos();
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

    static final String DDL_MAPEAMENTOS = """
            CREATE TABLE IF NOT EXISTS mapeamentos_manuais (
                id BIGSERIAL PRIMARY KEY,
                artigo_novo_id BIGINT,
                codigo_artigo VARCHAR(50) NOT NULL,
                ean VARCHAR(50) NOT NULL,
                insignia VARCHAR(100) NOT NULL,
                descricao_concorrente TEXT,
                fator_conversao DOUBLE PRECISION NOT NULL DEFAULT 1.0,
                peso_variavel_permitido BOOLEAN NOT NULL DEFAULT FALSE,
                manter_relacoes_anteriores BOOLEAN NOT NULL DEFAULT TRUE,
                semana_origem VARCHAR(6),
                semana_destino VARCHAR(6),
                estado VARCHAR(20) NOT NULL DEFAULT 'PENDENTE',
                semana_aplicada VARCHAR(6),
                criado_por VARCHAR(150),
                criado_em TIMESTAMP NOT NULL DEFAULT NOW(),
                UNIQUE (ean, insignia)
            )
            """;

    /**
     * Tabela do cabaz da semana atual para o utilizador escolher o artigo a relacionar.
     * Se for indicada a insígnia, indica se o artigo já tem relação com essa insígnia e devolve os detalhes das relações existentes.
     */
    @GetMapping("/cabaz-atual")
    public ResponseEntity<?> cabazAtual(@RequestParam(value = "insignia", required = false) String insignia,
                                        Authentication auth) {
        if (!canMap(auth)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Sem permissão para mapear artigos novos"));
        }
        String semanaAtual = resolveSemanaAtual();
        String ins = insignia == null ? "" : insignia.trim();
        List<Map<String, Object>> rawItems = jdbcTemplate.queryForList(
                """
                SELECT cs.codigo_artigo, MAX(cs.descricao_artigo) AS descricao_artigo,
                       MAX(cs.tipo_marca) AS tipo_marca, MAX(cs.umv) AS umv,
                       MAX(cs.quantidade_liquida) AS quantidade_liquida,
                       STRING_AGG(DISTINCT cs.numero_cabaz || ' ' || COALESCE(cs.descricao_cabaz, ''), ' | ') AS cabazes,
                       EXISTS (SELECT 1 FROM artigos_concorrencia ac
                               WHERE ac.codigo_artigo = cs.codigo_artigo
                                 AND UPPER(TRIM(ac.insignia)) = UPPER(?)) AS tem_relacao
                FROM cabaz_semanal cs
                WHERE cs.semana = ? AND cs.codigo_artigo IS NOT NULL
                GROUP BY cs.codigo_artigo
                ORDER BY MAX(cs.descricao_artigo)
                """,
                ins, semanaAtual);

        Map<String, List<Map<String, Object>>> relsByCode = new HashMap<>();
        if (!ins.isEmpty()) {
            try {
                BackofficeTabelasController.ensureMultiRelationSchema(jdbcTemplate);
                List<Map<String, Object>> relRows = jdbcTemplate.queryForList(
                        """
                        SELECT ac.id,
                               ac.codigo_artigo,
                               COALESCE(ac.descricao_artigo_concorrente, '') AS descricao_concorrente,
                               COALESCE(ac.quantidade_liquida, '') AS quantidade_liquida,
                               ac.fator_conversao,
                               COALESCE(
                                   NULLIF(TRIM(ac.ean), ''),
                                   (SELECT STRING_AGG(DISTINCT ae.ean, ', ' ORDER BY ae.ean)
                                    FROM artigos_ean ae
                                    WHERE ae.codigo_artigo = ac.codigo_artigo
                                      AND UPPER(TRIM(ae.insignia)) = UPPER(TRIM(ac.insignia))),
                                   ''
                               ) AS eans
                        FROM artigos_concorrencia ac
                        WHERE UPPER(TRIM(ac.insignia)) = UPPER(?)
                        ORDER BY ac.codigo_artigo, ac.id ASC
                        """,
                        ins);
                for (Map<String, Object> rr : relRows) {
                    String c = rr.get("codigo_artigo") == null ? "" : rr.get("codigo_artigo").toString().trim();
                    if (c.isEmpty()) continue;
                    Map<String, Object> relObj = new LinkedHashMap<>();
                    relObj.put("id", rr.get("id"));
                    relObj.put("descricaoConcorrente", rr.get("descricao_concorrente"));
                    relObj.put("quantidadeLiquida", rr.get("quantidade_liquida"));
                    relObj.put("fatorConversao", rr.get("fator_conversao"));
                    relObj.put("eans", rr.get("eans"));
                    relObj.put("pendente", false);
                    relsByCode.computeIfAbsent(c, k -> new ArrayList<>()).add(relObj);
                }
                List<Map<String, Object>> pendRows = jdbcTemplate.queryForList(
                        """
                        SELECT id, codigo_artigo, COALESCE(descricao_concorrente, '') AS descricao_concorrente,
                               COALESCE(ean, '') AS ean, fator_conversao
                        FROM mapeamentos_manuais
                        WHERE estado = 'PENDENTE'
                          AND UPPER(TRIM(insignia)) = UPPER(?)
                        ORDER BY codigo_artigo, id ASC
                        """,
                        ins);
                for (Map<String, Object> pr : pendRows) {
                    String c = pr.get("codigo_artigo") == null ? "" : pr.get("codigo_artigo").toString().trim();
                    if (c.isEmpty()) continue;
                    Map<String, Object> relObj = new LinkedHashMap<>();
                    relObj.put("id", pr.get("id"));
                    relObj.put("descricaoConcorrente", pr.get("descricao_concorrente"));
                    relObj.put("quantidadeLiquida", "");
                    relObj.put("fatorConversao", pr.get("fator_conversao"));
                    relObj.put("eans", pr.get("ean"));
                    relObj.put("pendente", true);
                    relsByCode.computeIfAbsent(c, k -> new ArrayList<>()).add(relObj);
                }
            } catch (Exception ignored) {
            }
        }

        List<Map<String, Object>> items = new ArrayList<>(rawItems.size());
        for (Map<String, Object> row : rawItems) {
            Map<String, Object> m = new LinkedHashMap<>(row);
            String c = row.get("codigo_artigo") == null ? "" : row.get("codigo_artigo").toString().trim();
            List<Map<String, Object>> rels = relsByCode.getOrDefault(c, List.of());
            m.put("relacoes_existentes", rels);
            if (!rels.isEmpty()) {
                m.put("tem_relacao", true);
            }
            items.add(m);
        }
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("semana", semanaAtual);
        response.put("proximaSemana", computeProximaSemana(semanaAtual));
        response.put("total", items.size());
        response.put("items", items);
        return ResponseEntity.ok(response);
    }

    /**
     * Aprova um artigo novo relacionando o EAN levantado com um artigo do cabaz atual,
     * só para a insígnia levantada. A relação só entra em vigor na semana seguinte
     * (aplicada pela importação semanal a partir de mapeamentos_manuais); não altera
     * artigos_ean / artigos_concorrencia da semana atual.
     */
    @PostMapping("/{id}/mapear")
    @Transactional
    public ResponseEntity<?> mapear(@PathVariable("id") Long id,
                                    @RequestBody(required = false) Map<String, Object> body,
                                    Authentication auth) {
        if (!canMap(auth)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Sem permissão para mapear artigos novos"));
        }
        if (body == null || !Boolean.TRUE.equals(body.get("confirmacao"))) {
            return ResponseEntity.badRequest().body(Map.of("error", "É obrigatório confirmar o mapeamento"));
        }
        String codigo = body.get("codigoArtigo") == null ? "" : body.get("codigoArtigo").toString().trim();
        if (codigo.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Indique o artigo do cabaz (codigoArtigo)"));
        }
        double fator = 1.0;
        if (body.get("fatorConversao") != null && !body.get("fatorConversao").toString().isBlank()) {
            try {
                fator = Double.parseDouble(body.get("fatorConversao").toString().replace(',', '.'));
            } catch (NumberFormatException e) {
                return ResponseEntity.badRequest().body(Map.of("error", "Fator de conversão inválido"));
            }
            if (fator <= 0) {
                return ResponseEntity.badRequest().body(Map.of("error", "Fator de conversão tem de ser > 0"));
            }
        }
        boolean pesoVariavel = Boolean.TRUE.equals(body.get("pesoVariavel"));
        boolean manterRelacoes = body.get("manterRelacoesAnteriores") == null
                || Boolean.TRUE.equals(body.get("manterRelacoesAnteriores"))
                || "true".equalsIgnoreCase(String.valueOf(body.get("manterRelacoesAnteriores")));

        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                """
                SELECT id, ean, descricao_artigo, insignia, tipo_marca, conteudo_liquido, umv, validado
                FROM artigos_criados_app WHERE id = ?
                """,
                id);
        if (rows.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Artigo novo não encontrado"));
        }
        Map<String, Object> art = rows.get(0);
        if (Boolean.TRUE.equals(art.get("validado"))) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Este artigo novo já foi aprovado"));
        }
        String ean = art.get("ean") == null ? "" : art.get("ean").toString().trim();
        String insignia = art.get("insignia") == null ? "" : art.get("insignia").toString().trim();
        if (ean.isBlank() || insignia.isBlank()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "O artigo novo tem de ter EAN e insígnia para ser mapeado"));
        }

        String semanaAtual = resolveSemanaAtual();
        String semanaDestino = computeProximaSemana(semanaAtual);
        List<String> descCabaz = jdbcTemplate.queryForList(
                "SELECT descricao_artigo FROM cabaz_semanal WHERE semana = ? AND codigo_artigo = ? LIMIT 1",
                String.class, semanaAtual, codigo);
        if (descCabaz.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "O artigo " + codigo + " não existe no cabaz da semana " + semanaAtual));
        }

        List<String> eanNoutroArtigo = jdbcTemplate.queryForList(
                """
                SELECT codigo_artigo FROM artigos_ean
                WHERE ean = ? AND UPPER(TRIM(insignia)) = UPPER(?) AND codigo_artigo <> ?
                LIMIT 1
                """,
                String.class, ean, insignia, codigo);
        if (!eanNoutroArtigo.isEmpty()) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error",
                    "O EAN " + ean + " já está relacionado com o artigo " + eanNoutroArtigo.get(0)
                            + " na insígnia " + insignia));
        }

        jdbcTemplate.execute(DDL_MAPEAMENTOS);
        try {
            jdbcTemplate.execute("ALTER TABLE mapeamentos_manuais ADD COLUMN IF NOT EXISTS manter_relacoes_anteriores BOOLEAN NOT NULL DEFAULT TRUE");
        } catch (Exception ignored) {
        }
        List<String> mapeadoNoutro = jdbcTemplate.queryForList(
                "SELECT codigo_artigo FROM mapeamentos_manuais WHERE ean = ? AND UPPER(insignia) = UPPER(?) LIMIT 1",
                String.class, ean, insignia);
        if (!mapeadoNoutro.isEmpty()) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error",
                    "O EAN " + ean + " já foi mapeado para o artigo " + mapeadoNoutro.get(0)
                            + " na insígnia " + insignia));
        }

        String user = auth.getName();
        String descConc = art.get("descricao_artigo") == null ? "" : art.get("descricao_artigo").toString();
        jdbcTemplate.update(
                """
                INSERT INTO mapeamentos_manuais (artigo_novo_id, codigo_artigo, ean, insignia, descricao_concorrente,
                    fator_conversao, peso_variavel_permitido, manter_relacoes_anteriores, semana_origem, semana_destino, estado, criado_por)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDENTE', ?)
                """,
                id, codigo, ean, insignia, descConc, fator, pesoVariavel, manterRelacoes, semanaAtual, semanaDestino, user);
        jdbcTemplate.update("UPDATE artigos_criados_app SET validado = true, codigo_artigo = ? WHERE id = ?", codigo, id);

        ArtigosNovosExcelService.IntegracaoResult xlsxRes = excelService != null
                ? excelService.gerarVersoesMapeamento(new ArtigosNovosExcelService.MapeamentoInput(
                        codigo,
                        descCabaz.get(0),
                        ean,
                        descConc,
                        insignia,
                        art.get("tipo_marca") == null ? "" : art.get("tipo_marca").toString(),
                        art.get("umv") == null ? "UN" : art.get("umv").toString(),
                        art.get("conteudo_liquido") == null ? "" : art.get("conteudo_liquido").toString(),
                        fator))
                : new ArtigosNovosExcelService.IntegracaoResult(List.of(), List.of());

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("status", "mapped");
        result.put("artigoNovoId", id);
        result.put("codigoArtigo", codigo);
        result.put("descricaoArtigo", descCabaz.get(0));
        result.put("ean", ean);
        result.put("insignia", insignia);
        result.put("manterRelacoesAnteriores", manterRelacoes);
        result.put("semanaDestino", semanaDestino);
        result.put("ficheirosGerados", xlsxRes.ficheirosGerados());
        result.put("avisos", xlsxRes.avisos());
        return ResponseEntity.ok(result);
    }

    /** Todos os utilizadores do portal (admin, operator, viewer) podem mapear artigos novos. */
    static boolean canMap(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) {
            return false;
        }
        for (GrantedAuthority ga : auth.getAuthorities()) {
            String role = ga.getAuthority() == null ? "" : ga.getAuthority().toUpperCase(Locale.ROOT);
            if (role.startsWith("ROLE_")) {
                role = role.substring(5);
            }
            if (role.equals("ADMIN") || role.equals("OPERATOR") || role.equals("VIEWER")) {
                return true;
            }
        }
        return false;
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
