package com.promoscanner.controller;

import com.promoscanner.service.EanMappingService;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.*;

/**
 * Endpoints CRUD reais do Backoffice (protegidos por KeycloakJwtFilter em /api/backoffice/**).
 * Não altera nenhum endpoint existente da app móvel.
 */
@RestController
@RequestMapping("/api/backoffice")
@CrossOrigin(origins = "*")
public class BackofficeTabelasController {

    private final JdbcTemplate jdbc;
    private final EanMappingService eanMappingService;

    @Autowired
    public BackofficeTabelasController(JdbcTemplate jdbc, @Autowired(required = false) EanMappingService eanMappingService) {
        this.jdbc = jdbc;
        this.eanMappingService = eanMappingService;
    }

    public BackofficeTabelasController(JdbcTemplate jdbc) {
        this(jdbc, null);
    }

    @PostConstruct
    public void initMultiRelationSchema() {
        ensureMultiRelationSchema(this.jdbc);
    }

    /**
     * Garante que a tabela artigos_concorrencia suporta múltiplas relações simultâneas
     * (diferentes artigos/EANs da mesma insígnia para o mesmo produto Pingo Doce, ex.: Páturages + PorSi).
     */
    public static void ensureMultiRelationSchema(JdbcTemplate jdbc) {
        if (jdbc == null) return;
        String[] ddls = {
                "ALTER TABLE artigos_concorrencia ADD COLUMN IF NOT EXISTS ean VARCHAR(50)",
                "ALTER TABLE artigos_concorrencia DROP CONSTRAINT IF EXISTS unique_artigo_concorrente",
                "DROP INDEX IF EXISTS unique_artigo_concorrente",
                "DROP INDEX IF EXISTS uq_artigos_concorrencia_artigo_insignia_lower",
                """
                CREATE UNIQUE INDEX IF NOT EXISTS uq_artigos_conc_multi
                ON artigos_concorrencia (
                    LOWER(TRIM(insignia)),
                    TRIM(codigo_artigo),
                    UPPER(TRIM(COALESCE(descricao_artigo_concorrente, ''))),
                    TRIM(COALESCE(ean, ''))
                )
                """
        };
        for (String ddl : ddls) {
            try {
                jdbc.execute(ddl);
            } catch (Exception ignored) {
            }
        }
    }

    // ── SUMMARY (Dashboard) ──────────────────────────────────────────────────
    @GetMapping("/summary")
    public Map<String, Object> summary() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("recolhas", count("SELECT count(*) FROM cabaz_recolha"));
        m.put("cabaz", count("SELECT count(*) FROM cabaz_semanal"));
        m.put("concorrencia", count("SELECT count(*) FROM artigos_concorrencia"));
        m.put("eans", safeCount("SELECT count(*) FROM artigos_ean"));
        m.put("recolhaManual", safeCount("SELECT count(*) FROM recolha_manual"));
        m.put("lojas", count("SELECT count(*) FROM lojas_insignias"));
        m.put("artigosNovos", count("SELECT count(*) FROM artigos_criados_app"));
        List<String> sem = jdbc.queryForList(
                "SELECT MAX(semana) FROM cabaz_semanal WHERE semana IS NOT NULL AND TRIM(semana) <> ''",
                String.class);
        m.put("semanaAtual", sem.isEmpty() ? "" : sem.get(0));
        return m;
    }

    // ── LOJAS & INSÍGNIAS ────────────────────────────────────────────────────
    @GetMapping("/lojas-insignias")
    public List<Map<String, Object>> listLojas() {
        return jdbc.queryForList(
                "SELECT id, insignia, loja FROM lojas_insignias ORDER BY insignia ASC, loja ASC");
    }

    @PostMapping("/lojas-insignias")
    public ResponseEntity<?> createLoja(@RequestBody Map<String, Object> body, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        String ins = str(body.get("insignia"));
        String loja = str(body.get("loja"));
        if (ins == null || ins.isBlank() || loja == null || loja.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Insígnia e loja são obrigatórias."));
        }
        try {
            List<Long> existing = jdbc.queryForList(
                    "SELECT id FROM lojas_insignias WHERE LOWER(TRIM(insignia)) = LOWER(?) AND LOWER(TRIM(loja)) = LOWER(?) LIMIT 1",
                    Long.class, ins, loja);
            Long id;
            if (!existing.isEmpty()) {
                id = existing.get(0);
                jdbc.update("UPDATE lojas_insignias SET insignia = ?, loja = ? WHERE id = ?", ins, loja, id);
            } else {
                id = jdbc.queryForObject(
                        "INSERT INTO lojas_insignias (insignia, loja) VALUES (?, ?) RETURNING id",
                        Long.class, ins, loja);
            }
            return ResponseEntity.ok(Map.of("id", id, "insignia", ins, "loja", loja));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "Essa loja já existe para a insígnia selecionada."));
        }
    }

    @PutMapping("/lojas-insignias/{id}")
    public ResponseEntity<?> updateLoja(@PathVariable Long id, @RequestBody Map<String, Object> body, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        try {
            jdbc.update("UPDATE lojas_insignias SET insignia = ?, loja = ? WHERE id = ?",
                    str(body.get("insignia")), str(body.get("loja")), id);
            return ResponseEntity.ok(Map.of("id", id, "insignia", str(body.get("insignia")), "loja", str(body.get("loja"))));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "Já existe outra loja com esse nome na mesma insígnia."));
        }
    }

    @DeleteMapping("/lojas-insignias/{id}")
    public ResponseEntity<?> deleteLoja(@PathVariable Long id, Authentication auth) {
        if (!isAdmin(auth)) return forbidden();
        try {
            jdbc.update("DELETE FROM lojas_insignias WHERE id = ?", id);
            return ResponseEntity.noContent().build();
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "Não é possível eliminar esta loja porque tem recolhas associadas."));
        }
    }

    // ── CABAZ SEMANAL ────────────────────────────────────────────────────────
    @GetMapping("/cabaz-semanal/semanas")
    public List<String> cabazSemanas() {
        return jdbc.queryForList(
                "SELECT DISTINCT semana FROM cabaz_semanal WHERE semana IS NOT NULL AND TRIM(semana) <> '' ORDER BY semana DESC",
                String.class);
    }

    @GetMapping("/cabaz-semanal")
    public List<Map<String, Object>> listCabaz(@RequestParam(value = "semana", required = false) String semana) {
        String target = semana;
        if (target == null || target.isBlank()) {
            List<String> sems = cabazSemanas();
            target = sems.isEmpty() ? null : sems.get(0);
        }
        String sql = """
                SELECT cs.id,
                       cs.semana,
                       cs.numero_cabaz AS "numeroCabaz",
                       cs.descricao_cabaz AS "descricaoCabaz",
                       cs.codigo_artigo AS "codigoArtigo",
                       cs.descricao_artigo AS "descricaoArtigo",
                       cs.umv,
                       cs.tipo_marca AS "tipoMarca",
                       cs.quantidade_liquida AS "quantidadeLiquida",
                       cs.nome_director AS "nomeDirector",
                       cs.nome_category_manager AS "nomeCategoryManager",
                       cs.codigo_area AS "codigoArea",
                       cs.descricao_area AS "descricaoArea",
                       cs.codigo_divisao AS "codigoDivisao",
                       cs.descricao_divisao AS "descricaoDivisao",
                       cs.codigo_familia AS "codigoFamilia",
                       cs.descricao_familia AS "descricaoFamilia",
                       cs.codigo_categoria AS "codigoCategoria",
                       cs.descricao_categoria AS "descricaoCategoria",
                       cs.codigo_sub_categoria AS "codigoSubCategoria",
                       cs.descricao_sub_categoria AS "descricaoSubCategoria"
                FROM cabaz_semanal cs
                """ + (target != null && !"ALL".equalsIgnoreCase(target)
                ? " WHERE cs.semana = ? ORDER BY cs.numero_cabaz ASC, cs.codigo_artigo ASC LIMIT 20000"
                : " ORDER BY cs.semana DESC, cs.numero_cabaz ASC, cs.codigo_artigo ASC LIMIT 20000");

        return (target != null && !"ALL".equalsIgnoreCase(target))
                ? jdbc.queryForList(sql, target)
                : jdbc.queryForList(sql);
    }

    private String lookupAggCompetitorDescription(String codigoArtigo) {
        if (codigoArtigo == null || codigoArtigo.isBlank()) return "";
        try {
            List<String> rows = jdbc.queryForList("""
                    SELECT COALESCE(STRING_AGG(
                               DISTINCT (
                                   CASE
                                       WHEN UPPER(TRIM(insignia)) IN ('CONTINENTE', 'CNT BOM DIA', 'CNT MODELO') THEN 'Continente'
                                       ELSE TRIM(insignia)
                                   END || ': ' || TRIM(descricao_artigo_concorrente)
                               ),
                               ' | '
                               ORDER BY (
                                   CASE
                                       WHEN UPPER(TRIM(insignia)) IN ('CONTINENTE', 'CNT BOM DIA', 'CNT MODELO') THEN 'Continente'
                                       ELSE TRIM(insignia)
                                   END || ': ' || TRIM(descricao_artigo_concorrente)
                               )
                           ), '')
                    FROM artigos_concorrencia
                    WHERE codigo_artigo = ?
                      AND descricao_artigo_concorrente IS NOT NULL
                      AND TRIM(descricao_artigo_concorrente) <> ''
                    """, String.class, codigoArtigo.trim());
            return rows.isEmpty() || rows.get(0) == null ? "" : rows.get(0);
        } catch (Exception e) {
            return "";
        }
    }

    private Map<String, String> lookupPdArticleInfo(String codigoArtigo) {
        if (codigoArtigo == null || codigoArtigo.isBlank()) return Map.of();
        try {
            List<Map<String, Object>> rows = jdbc.queryForList("""
                    SELECT COALESCE(descricao_artigo, '') AS "descricaoArtigo",
                           COALESCE(quantidade_liquida, '') AS "quantidadeLiquidaPd",
                           COALESCE(umv, '') AS "umvPd"
                    FROM cabaz_semanal
                    WHERE codigo_artigo = ?
                    ORDER BY semana DESC, id DESC
                    LIMIT 1
                    """, codigoArtigo.trim());
            if (rows.isEmpty()) return Map.of();
            Map<String, Object> r = rows.get(0);
            Map<String, String> out = new LinkedHashMap<>();
            out.put("descricaoArtigo", str(r.get("descricaoArtigo")) != null ? str(r.get("descricaoArtigo")) : "");
            out.put("quantidadeLiquidaPd", str(r.get("quantidadeLiquidaPd")) != null ? str(r.get("quantidadeLiquidaPd")) : "");
            out.put("umvPd", str(r.get("umvPd")) != null ? str(r.get("umvPd")) : "");
            return out;
        } catch (Exception e) {
            return Map.of();
        }
    }

    @PostMapping("/cabaz-semanal")
    public ResponseEntity<?> createCabaz(@RequestBody Map<String, Object> b, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        String sem = str(b.get("semana"));
        String numCabaz = str(b.get("numeroCabaz"));
        String cod = str(b.get("codigoArtigo"));
        if (sem == null || sem.isBlank() || cod == null || cod.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Semana e código de artigo são obrigatórios."));
        }
        if (numCabaz == null || numCabaz.isBlank()) numCabaz = "230";
        try {
            List<Long> existing = jdbc.queryForList(
                    "SELECT id FROM cabaz_semanal WHERE semana = ? AND codigo_artigo = ? AND COALESCE(numero_cabaz, '230') = ? LIMIT 1",
                    Long.class, sem, cod, numCabaz);
            Long id;
            if (!existing.isEmpty()) {
                id = existing.get(0);
                jdbc.update(
                        """
                        UPDATE cabaz_semanal
                        SET descricao_cabaz = ?, descricao_artigo = ?, umv = ?, tipo_marca = ?,
                            quantidade_liquida = ?,
                            descricao_area = COALESCE(NULLIF(?, ''), descricao_area),
                            descricao_categoria = COALESCE(NULLIF(?, ''), descricao_categoria)
                        WHERE id = ?
                        """,
                        str(b.get("descricaoCabaz")), str(b.get("descricaoArtigo")), str(b.get("umv")),
                        str(b.get("tipoMarca")), str(b.get("quantidadeLiquida")),
                        str(b.get("descricaoArea")), str(b.get("descricaoCategoria")), id);
            } else {
                id = jdbc.queryForObject(
                        """
                        INSERT INTO cabaz_semanal (
                            semana, numero_cabaz, descricao_cabaz, codigo_artigo, descricao_artigo,
                            umv, tipo_marca, quantidade_liquida, descricao_area, descricao_categoria
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        RETURNING id
                        """,
                        Long.class,
                        sem, numCabaz, str(b.get("descricaoCabaz")),
                        cod, str(b.get("descricaoArtigo")), str(b.get("umv")),
                        str(b.get("tipoMarca")), str(b.get("quantidadeLiquida")),
                        str(b.get("descricaoArea")), str(b.get("descricaoCategoria")));
            }
            Map<String, Object> out = new LinkedHashMap<>(b);
            out.put("id", id);
            return ResponseEntity.ok(out);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "Não foi possível guardar o artigo no cabaz (verifique se já existe nessa semana e cabaz)."));
        }
    }

    @PutMapping("/cabaz-semanal/{id}")
    public ResponseEntity<?> updateCabaz(@PathVariable Long id, @RequestBody Map<String, Object> b, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        try {
            jdbc.update(
                    """
                    UPDATE cabaz_semanal
                    SET semana = ?, numero_cabaz = ?, descricao_cabaz = ?, codigo_artigo = ?,
                        descricao_artigo = ?, umv = ?, tipo_marca = ?, quantidade_liquida = ?,
                        descricao_area = ?, descricao_categoria = ?
                    WHERE id = ?
                    """,
                    str(b.get("semana")), str(b.get("numeroCabaz")), str(b.get("descricaoCabaz")),
                    str(b.get("codigoArtigo")), str(b.get("descricaoArtigo")), str(b.get("umv")),
                    str(b.get("tipoMarca")), str(b.get("quantidadeLiquida")),
                    str(b.get("descricaoArea")), str(b.get("descricaoCategoria")), id);
            Map<String, Object> out = new LinkedHashMap<>(b);
            out.put("id", id);
            return ResponseEntity.ok(out);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "Já existe outro registo com o mesmo código de artigo nessa semana e cabaz."));
        }
    }

    @DeleteMapping("/cabaz-semanal/{id}")
    public ResponseEntity<?> deleteCabaz(@PathVariable Long id, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        try {
            jdbc.update("UPDATE cabaz_recolha SET cabaz_semanal_id = NULL WHERE cabaz_semanal_id = ?", id);
            jdbc.update("DELETE FROM cabaz_semanal WHERE id = ?", id);
            return ResponseEntity.noContent().build();
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "Não foi possível remover o artigo do cabaz semanal."));
        }
    }

    // ── CABAZ RECOLHA ────────────────────────────────────────────────────────
    @GetMapping("/cabaz-recolha/semanas")
    public List<String> recolhaSemanas() {
        return jdbc.queryForList(
                "SELECT DISTINCT semana FROM cabaz_recolha WHERE semana IS NOT NULL AND TRIM(semana) <> '' ORDER BY semana DESC",
                String.class);
    }

    @GetMapping("/cabaz-recolha")
    public List<Map<String, Object>> listRecolhas(
            @RequestParam(value = "semana", required = false) String semana,
            @RequestParam(value = "dateFrom", required = false) String dateFrom,
            @RequestParam(value = "dateTo", required = false) String dateTo) {
        boolean hasDates = (dateFrom != null && !dateFrom.isBlank()) || (dateTo != null && !dateTo.isBlank());
        String target = semana;
        if (!hasDates && (target == null || target.isBlank())) {
            List<String> sems = recolhaSemanas();
            target = sems.isEmpty() ? null : sems.get(0);
        }
        String sql = """
                WITH cs_sem AS (
                    SELECT DISTINCT ON (semana, codigo_artigo)
                           semana,
                           codigo_artigo,
                           descricao_artigo
                    FROM cabaz_semanal
                    WHERE descricao_artigo IS NOT NULL
                      AND TRIM(descricao_artigo) <> ''
                    ORDER BY semana, codigo_artigo, id DESC
                ),
                cs_latest AS (
                    SELECT DISTINCT ON (codigo_artigo)
                           codigo_artigo,
                           descricao_artigo
                    FROM cabaz_semanal
                    WHERE descricao_artigo IS NOT NULL
                      AND TRIM(descricao_artigo) <> ''
                    ORDER BY codigo_artigo, semana DESC, id DESC
                ),
                aca_latest AS (
                    SELECT DISTINCT ON (codigo_artigo)
                           codigo_artigo,
                           descricao_artigo
                    FROM artigos_criados_app
                    WHERE codigo_artigo IS NOT NULL
                      AND descricao_artigo IS NOT NULL
                      AND TRIM(descricao_artigo) <> ''
                    ORDER BY codigo_artigo, id DESC
                )
                SELECT r.id,
                       r.user_id AS "userId",
                       u.username AS "username",
                       r.loja_insignia_id AS "lojaInsigniaId",
                       l.insignia AS "insignia",
                       l.loja AS "loja",
                       r.semana,
                       r.cabaz_semanal_id AS "cabazSemanalId",
                       r.codigo_artigo AS "codigoArtigo",
                       COALESCE(NULLIF(TRIM(cs.descricao_artigo), ''), NULLIF(TRIM(cs_sem.descricao_artigo), ''), NULLIF(TRIM(cs_latest.descricao_artigo), ''), aca_latest.descricao_artigo, '') AS "descricaoArtigo",
                       COALESCE(ac.descricao_artigo_concorrente, '') AS "descricaoArtigoConcorrente",
                       r.preco_regular AS "precoRegular",
                       r.preco_promocao AS "precoPromocao",
                       r.preco_convertido AS "precoConvertido",
                       r.preco_promo_convertido AS "precoPromoConvertido",
                       COALESCE(r.tem_promocao, false) AS "temPromocao",
                       COALESCE(r.recolhido, true) AS "recolhido",
                       COALESCE(r.sem_etiqueta, false) AS "semEtiqueta",
                       COALESCE(r.peso_variavel, false) AS "pesoVariavel",
                       r.data_recolha AS "dataRecolha",
                       r.dia_recolha AS "diaRecolha",
                       r.tipo_marca AS "tipoMarca",
                       r.conteudo_liquido AS "conteudoLiquido",
                       r.umv,
                       r.pack,
                       r.observacoes
                FROM cabaz_recolha r
                LEFT JOIN users u ON u.id = r.user_id
                LEFT JOIN lojas_insignias l ON l.id = r.loja_insignia_id
                LEFT JOIN cabaz_semanal cs ON cs.id = r.cabaz_semanal_id
                                          AND TRIM(COALESCE(cs.codigo_artigo, '')) = TRIM(COALESCE(r.codigo_artigo, ''))
                LEFT JOIN cs_sem ON cs_sem.semana = r.semana AND cs_sem.codigo_artigo = r.codigo_artigo
                LEFT JOIN cs_latest ON cs_latest.codigo_artigo = r.codigo_artigo
                LEFT JOIN aca_latest ON aca_latest.codigo_artigo = r.codigo_artigo
                LEFT JOIN LATERAL (
                    SELECT STRING_AGG(DISTINCT TRIM(ac0.descricao_artigo_concorrente), ' / ' ORDER BY TRIM(ac0.descricao_artigo_concorrente)) AS descricao_artigo_concorrente
                    FROM artigos_concorrencia ac0
                    WHERE ac0.codigo_artigo = r.codigo_artigo
                      AND ac0.descricao_artigo_concorrente IS NOT NULL
                      AND TRIM(ac0.descricao_artigo_concorrente) <> ''
                      AND (
                          LOWER(TRIM(ac0.insignia)) = LOWER(TRIM(l.insignia))
                          OR (
                              NOT EXISTS (
                                  SELECT 1 FROM artigos_concorrencia ac_ex
                                  WHERE ac_ex.codigo_artigo = r.codigo_artigo
                                    AND LOWER(TRIM(ac_ex.insignia)) = LOWER(TRIM(l.insignia))
                                    AND ac_ex.descricao_artigo_concorrente IS NOT NULL
                                    AND TRIM(ac_ex.descricao_artigo_concorrente) <> ''
                              )
                              AND UPPER(TRIM(COALESCE(l.insignia, ''))) IN ('CONTINENTE', 'CNT BOM DIA', 'CNT MODELO')
                              AND UPPER(TRIM(ac0.insignia)) IN ('CONTINENTE', 'CNT BOM DIA', 'CNT MODELO')
                          )
                      )
                ) ac ON TRUE
                """;

        List<String> clauses = new ArrayList<>();
        List<Object> params = new ArrayList<>();
        if (target != null && !target.isBlank() && !"ALL".equalsIgnoreCase(target)) {
            clauses.add("r.semana = ?");
            params.add(target);
        }
        if (dateFrom != null && dateFrom.matches("\\d{4}-\\d{2}-\\d{2}")) {
            clauses.add("r.data_recolha >= CAST(? AS date)");
            params.add(dateFrom);
        }
        if (dateTo != null && dateTo.matches("\\d{4}-\\d{2}-\\d{2}")) {
            clauses.add("r.data_recolha < (CAST(? AS date) + INTERVAL '1 day')");
            params.add(dateTo);
        }
        if (!clauses.isEmpty()) {
            sql += " WHERE " + String.join(" AND ", clauses);
        }
        sql += " ORDER BY r.data_recolha DESC NULLS LAST, r.id DESC LIMIT 25000";

        return params.isEmpty()
                ? jdbc.queryForList(sql)
                : jdbc.queryForList(sql, params.toArray());
    }

    private void logRecolhaAudit(Long id, String acao, Authentication auth, Map<String, Object> before, Map<String, Object> after) {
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
            String user = (auth != null && auth.getName() != null) ? auth.getName() : "desconhecido";
            String sem = before != null && before.get("semana") != null ? before.get("semana").toString() : "";
            String cod = before != null && before.get("codigo_artigo") != null ? before.get("codigo_artigo").toString() : "";
            String ins = before != null && before.get("insignia") != null ? before.get("insignia").toString() : "";
            String loja = before != null && before.get("loja") != null ? before.get("loja").toString() : "";
            jdbc.update(
                    "INSERT INTO cabaz_recolha_audit (recolha_id, semana, codigo_artigo, insignia, loja, acao, editado_por, valores_anteriores, valores_novos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    id, sem, cod, ins, loja, acao, user,
                    before != null ? before.toString() : "",
                    after != null ? after.toString() : "");
        } catch (Exception ignored) {
        }
    }

    private Map<String, Object> fetchRecolhaSnapshot(Long id) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT r.semana, r.codigo_artigo, COALESCE(l.insignia, '') AS insignia, COALESCE(l.loja, '') AS loja,
                       r.preco_regular, r.preco_promocao, r.preco_convertido, r.preco_promo_convertido,
                       r.tem_promocao, r.sem_etiqueta, r.peso_variavel, r.conteudo_liquido, r.pack, r.observacoes
                FROM cabaz_recolha r
                LEFT JOIN lojas_insignias l ON l.id = r.loja_insignia_id
                WHERE r.id = ?
                """, id);
        return rows.isEmpty() ? null : rows.get(0);
    }

    @PostMapping("/cabaz-recolha")
    public ResponseEntity<?> createRecolha(@RequestBody Map<String, Object> b, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        String sem = str(b.get("semana"));
        String cod = str(b.get("codigoArtigo"));
        String ins = str(b.get("insignia"));
        String loja = str(b.get("loja"));
        if (sem == null || sem.isBlank() || cod == null || cod.isBlank()
                || ins == null || ins.isBlank() || loja == null || loja.isBlank()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "Semana, código de artigo, insígnia e loja são obrigatórios."));
        }

        String uname = str(b.get("username"));
        List<Long> uids = (uname != null && !uname.isBlank())
                ? jdbc.queryForList("SELECT id FROM users WHERE LOWER(TRIM(username)) = LOWER(?) LIMIT 1", Long.class, uname)
                : List.of();
        if (uids.isEmpty()) {
            uids = jdbc.queryForList("SELECT id FROM users ORDER BY id ASC LIMIT 1", Long.class);
        }
        if (uids.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Nenhum utilizador encontrado para associar à recolha."));
        }
        Long userId = uids.get(0);

        try {
            List<Long> existingLoja = jdbc.queryForList(
                    "SELECT id FROM lojas_insignias WHERE LOWER(TRIM(insignia)) = LOWER(?) AND LOWER(TRIM(loja)) = LOWER(?) LIMIT 1",
                    Long.class, ins, loja);
            Long lojaId = !existingLoja.isEmpty()
                    ? existingLoja.get(0)
                    : jdbc.queryForObject(
                            "INSERT INTO lojas_insignias (insignia, loja) VALUES (?, ?) RETURNING id",
                            Long.class, ins, loja);

            List<Long> csIds = jdbc.queryForList(
                    "SELECT id FROM cabaz_semanal WHERE semana = ? AND codigo_artigo = ? ORDER BY id ASC LIMIT 1",
                    Long.class, sem, cod);
            Long csId = csIds.isEmpty() ? null : csIds.get(0);

            BigDecimal pReg = dec(b.get("precoRegular"));
            BigDecimal pPromo = dec(b.get("precoPromocao"));
            BigDecimal pConv = dec(b.get("precoConvertido"));
            if (pConv == null) pConv = pReg;
            BigDecimal pPromoConv = dec(b.get("precoPromoConvertido"));
            if (pPromoConv == null) {
                if (pPromo != null && pReg != null && pReg.compareTo(BigDecimal.ZERO) > 0 && pPromo.compareTo(pReg) < 0 && pConv != null) {
                    pPromoConv = pPromo.multiply(pConv).divide(pReg, 2, java.math.RoundingMode.HALF_UP);
                } else {
                    pPromoConv = pConv;
                }
            }

            List<Long> existingRec = csId != null
                    ? jdbc.queryForList(
                            "SELECT id FROM cabaz_recolha WHERE user_id = ? AND loja_insignia_id = ? AND ((semana = ? AND codigo_artigo = ?) OR cabaz_semanal_id = ?) LIMIT 1",
                            Long.class, userId, lojaId, sem, cod, csId)
                    : jdbc.queryForList(
                            "SELECT id FROM cabaz_recolha WHERE user_id = ? AND loja_insignia_id = ? AND semana = ? AND codigo_artigo = ? LIMIT 1",
                            Long.class, userId, lojaId, sem, cod);

            Long id;
            if (!existingRec.isEmpty()) {
                id = existingRec.get(0);
                jdbc.update(
                        """
                        UPDATE cabaz_recolha
                        SET semana = ?, cabaz_semanal_id = COALESCE(?, cabaz_semanal_id), codigo_artigo = ?,
                            preco_regular = ?, preco_promocao = ?, preco_convertido = ?, preco_promo_convertido = ?,
                            tem_promocao = ?, sem_etiqueta = ?, peso_variavel = ?,
                            conteudo_liquido = COALESCE(NULLIF(?, ''), conteudo_liquido),
                            pack = COALESCE(NULLIF(?, ''), pack),
                            observacoes = COALESCE(?, observacoes),
                            data_recolha = NOW()
                        WHERE id = ?
                        """,
                        sem, csId, cod,
                        pReg, pPromo, pConv, pPromoConv,
                        bool(b.get("temPromocao")), bool(b.get("semEtiqueta")), bool(b.get("pesoVariavel")),
                        str(b.get("conteudoLiquido")), str(b.get("pack")), str(b.get("observacoes")), id);
            } else {
                id = jdbc.queryForObject(
                        """
                        INSERT INTO cabaz_recolha (
                            user_id, loja_insignia_id, semana, cabaz_semanal_id, codigo_artigo,
                            preco_regular, preco_promocao, preco_convertido, preco_promo_convertido,
                            tem_promocao, recolhido, sem_etiqueta, peso_variavel,
                            data_recolha, dia_recolha, tipo_marca, conteudo_liquido, umv, pack, observacoes
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, true, ?, ?, NOW(), TO_CHAR(NOW(), 'YYYY-MM-DD'), ?, ?, ?, ?, ?)
                        RETURNING id
                        """,
                        Long.class,
                        userId, lojaId, sem, csId, cod,
                        pReg, pPromo, pConv, pPromoConv,
                        bool(b.get("temPromocao")), bool(b.get("semEtiqueta")), bool(b.get("pesoVariavel")),
                        str(b.get("tipoMarca")), str(b.get("conteudoLiquido")),
                        str(b.get("umv")) != null ? str(b.get("umv")) : "UN",
                        str(b.get("pack")) != null ? str(b.get("pack")) : "UN",
                        str(b.get("observacoes")));
            }

            logRecolhaAudit(id, "CRIAR", auth, Map.of("semana", sem, "codigo_artigo", cod, "insignia", ins, "loja", loja), b);
            Map<String, String> pdInfo = lookupPdArticleInfo(cod);
            List<String> concRows = jdbc.queryForList(
                    "SELECT descricao_artigo_concorrente FROM artigos_concorrencia WHERE codigo_artigo = ? AND LOWER(TRIM(insignia)) = LOWER(?) ORDER BY id ASC",
                    String.class, cod, ins);
            String joinedConc = concRows == null ? "" : String.join(" / ",
                    concRows.stream().filter(s -> s != null && !s.isBlank()).map(String::trim).distinct().toList());

            Map<String, Object> out = new LinkedHashMap<>(b);
            out.put("id", id);
            out.put("userId", userId);
            out.put("lojaInsigniaId", lojaId);
            out.put("cabazSemanalId", csId);
            out.put("precoConvertido", pConv);
            out.put("precoPromoConvertido", pPromoConv);
            out.put("descricaoArtigo", pdInfo.getOrDefault("descricaoArtigo", ""));
            out.put("descricaoArtigoConcorrente", joinedConc);
            return ResponseEntity.ok(out);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "Não foi possível criar a recolha (verifique se já existe uma recolha idêntica)."));
        }
    }

    @PutMapping("/cabaz-recolha/{id}")
    public ResponseEntity<?> updateRecolha(@PathVariable Long id, @RequestBody Map<String, Object> b, Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        Map<String, Object> before = fetchRecolhaSnapshot(id);
        BigDecimal pReg = dec(b.get("precoRegular"));
        BigDecimal pPromo = dec(b.get("precoPromocao"));
        BigDecimal pConv = dec(b.get("precoConvertido"));
        BigDecimal pPromoConv = dec(b.get("precoPromoConvertido"));
        if (pPromoConv == null && pConv != null) {
            if (pPromo != null && pReg != null && pReg.compareTo(BigDecimal.ZERO) > 0 && pPromo.compareTo(pReg) < 0) {
                pPromoConv = pPromo.multiply(pConv).divide(pReg, 2, java.math.RoundingMode.HALF_UP);
            } else {
                pPromoConv = pConv;
            }
        }
        Boolean pv = b.containsKey("pesoVariavel") ? bool(b.get("pesoVariavel")) : null;
        String contLiq = b.containsKey("conteudoLiquido") ? str(b.get("conteudoLiquido")) : null;
        String packVal = b.containsKey("pack") ? str(b.get("pack")) : null;
        String obsVal = b.containsKey("observacoes") ? str(b.get("observacoes")) : null;
        jdbc.update(
                """
                UPDATE cabaz_recolha
                SET preco_regular = ?, preco_promocao = ?, preco_convertido = ?,
                    preco_promo_convertido = ?, tem_promocao = ?, sem_etiqueta = ?,
                    peso_variavel = COALESCE(?, peso_variavel),
                    conteudo_liquido = COALESCE(?, conteudo_liquido),
                    pack = COALESCE(?, pack),
                    observacoes = COALESCE(?, observacoes)
                WHERE id = ?
                """,
                pReg, pPromo, pConv, pPromoConv,
                bool(b.get("temPromocao")), bool(b.get("semEtiqueta")),
                pv, contLiq, packVal, obsVal, id);
        logRecolhaAudit(id, "EDITAR", auth, before, b);
        Map<String, Object> out = new LinkedHashMap<>(b);
        out.put("id", id);
        out.put("precoPromoConvertido", pPromoConv);
        return ResponseEntity.ok(out);
    }

    @DeleteMapping("/cabaz-recolha/{id}")
    public ResponseEntity<?> deleteRecolha(@PathVariable Long id, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        try {
            Map<String, Object> before = fetchRecolhaSnapshot(id);
            jdbc.update("DELETE FROM cabaz_recolha WHERE id = ?", id);
            logRecolhaAudit(id, "ELIMINAR", auth, before, null);
            return ResponseEntity.noContent().build();
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "Não foi possível eliminar a recolha."));
        }
    }

    // ── ARTIGOS CONCORRÊNCIA ─────────────────────────────────────────────────
    @GetMapping("/artigos-concorrencia")
    public List<Map<String, Object>> listConcorrencia(
            @RequestParam(value = "insignia", required = false) String insignia) {
        String sql = """
                WITH cs_latest AS (
                    SELECT DISTINCT ON (codigo_artigo)
                           codigo_artigo,
                           descricao_artigo,
                           quantidade_liquida,
                           umv
                    FROM cabaz_semanal
                    WHERE codigo_artigo IS NOT NULL
                      AND TRIM(codigo_artigo) <> ''
                    ORDER BY codigo_artigo, semana DESC, id DESC
                )
                SELECT ac.id,
                       ac.insignia,
                       ac.codigo_artigo AS "codigoArtigo",
                       COALESCE(cs_latest.descricao_artigo, '') AS "descricaoArtigo",
                       ac.descricao_artigo_concorrente AS "descricaoArtigoConcorrente",
                       COALESCE(
                           NULLIF(TRIM(ac.ean), ''),
                           (SELECT STRING_AGG(DISTINCT ae.ean, ', ' ORDER BY ae.ean)
                            FROM artigos_ean ae
                            WHERE ae.codigo_artigo = ac.codigo_artigo
                              AND LOWER(TRIM(ae.insignia)) = LOWER(TRIM(ac.insignia))),
                           ''
                       ) AS "ean",
                       ac.quantidade_liquida AS "quantidadeLiquida",
                       COALESCE(NULLIF(TRIM(ac.quantidade_liquida_pd), ''), cs_latest.quantidade_liquida, '') AS "quantidadeLiquidaPd",
                       COALESCE(cs_latest.umv, '') AS "umvPd",
                       ac.fator_conversao AS "fatorConversao",
                       COALESCE(ac.peso_variavel_permitido, false) AS "pesoVariavelPermitido"
                FROM artigos_concorrencia ac
                LEFT JOIN cs_latest ON cs_latest.codigo_artigo = ac.codigo_artigo
                """ + (insignia != null && !insignia.isBlank() && !"ALL".equalsIgnoreCase(insignia)
                ? " WHERE ac.insignia = ? ORDER BY ac.codigo_artigo ASC, ac.insignia ASC, ac.id ASC LIMIT 25000"
                : " ORDER BY ac.codigo_artigo ASC, ac.insignia ASC, ac.id ASC LIMIT 25000");

        return (insignia != null && !insignia.isBlank() && !"ALL".equalsIgnoreCase(insignia))
                ? jdbc.queryForList(sql, insignia)
                : jdbc.queryForList(sql);
    }

    static final List<String> MAINLAND_CONTINENTE_INSIGNIAS = List.of("Continente", "Cnt Bom Dia", "Cnt Modelo");

    static boolean isMainlandContinente(String insignia) {
        if (insignia == null) return false;
        String u = insignia.trim().toUpperCase(Locale.ROOT);
        if (u.contains("MADEIRA")) return false;
        return u.equals("CONTINENTE") || u.equals("CNT BOM DIA") || u.equals("CNT MODELO");
    }

    private void propagateMainlandConcorrencia(
            String primaryInsignia,
            String cod,
            String descConc,
            String ean,
            String qtdConc,
            String qtdPd,
            BigDecimal fator,
            boolean pvPermitido,
            boolean manterRelacoes) {
        if (!isMainlandContinente(primaryInsignia)) {
            return;
        }
        String normDesc = descConc == null ? "" : descConc.trim();
        String normEan = ean == null ? "" : ean.trim();
        for (String sib : MAINLAND_CONTINENTE_INSIGNIAS) {
            if (sib.equalsIgnoreCase(primaryInsignia.trim())) continue;
            if (!manterRelacoes) {
                jdbc.update(
                        "DELETE FROM artigos_concorrencia WHERE LOWER(TRIM(insignia)) = LOWER(?) AND codigo_artigo = ?",
                        sib, cod);
                if (!normEan.isEmpty()) {
                    jdbc.update(
                            "DELETE FROM artigos_ean WHERE LOWER(TRIM(insignia)) = LOWER(?) AND codigo_artigo = ?",
                            sib, cod);
                }
            }
            int updated = jdbc.update(
                    """
                    UPDATE artigos_concorrencia
                    SET descricao_artigo_concorrente = ?, ean = COALESCE(NULLIF(?, ''), ean),
                        quantidade_liquida = ?, quantidade_liquida_pd = ?,
                        fator_conversao = ?, peso_variavel_permitido = ?
                    WHERE LOWER(TRIM(insignia)) = LOWER(?)
                      AND codigo_artigo = ?
                      AND (
                          UPPER(TRIM(COALESCE(descricao_artigo_concorrente, ''))) = UPPER(TRIM(?))
                          OR (? <> '' AND TRIM(COALESCE(ean, '')) = ?)
                      )
                    """,
                    descConc, normEan, qtdConc, qtdPd, fator, pvPermitido,
                    sib, cod, normDesc, normEan, normEan);
            if (updated == 0) {
                jdbc.update(
                        """
                        INSERT INTO artigos_concorrencia (
                            insignia, codigo_artigo, descricao_artigo_concorrente, ean,
                            quantidade_liquida, quantidade_liquida_pd, fator_conversao, peso_variavel_permitido
                        ) VALUES (?, ?, ?, NULLIF(?, ''), ?, ?, ?, ?)
                        """,
                        sib, cod, descConc, normEan, qtdConc, qtdPd, fator, pvPermitido);
            }
            if (!normEan.isEmpty()) {
                jdbc.update(
                        "INSERT INTO artigos_ean (codigo_artigo, ean, insignia) VALUES (?, ?, ?) ON CONFLICT (codigo_artigo, ean, insignia) DO NOTHING",
                        cod, normEan, sib);
            }
        }
    }

    @PostMapping("/artigos-concorrencia")
    public ResponseEntity<?> createConcorrencia(@RequestBody Map<String, Object> b, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        String ins = str(b.get("insignia"));
        String cod = BackofficeEansController.normalizeArticleCode(b.get("codigoArtigo"));
        if (ins == null || ins.isBlank() || cod == null || cod.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Insígnia e código de artigo são obrigatórios."));
        }
        ensureMultiRelationSchema(jdbc);

        String descConc = str(b.get("descricaoArtigoConcorrente"));
        String normDesc = descConc == null ? "" : descConc.trim();
        String ean = BackofficeEansController.normalizeEan(b.get("ean"));
        String qtdConc = str(b.get("quantidadeLiquida"));
        BigDecimal fator = dec(b.get("fatorConversao"));
        boolean pv = bool(b.get("pesoVariavelPermitido"));
        boolean manterRelacoes = !b.containsKey("manterRelacoesAnteriores")
                || b.get("manterRelacoesAnteriores") == null
                || bool(b.get("manterRelacoesAnteriores"));

        if (!ean.isEmpty()) {
            List<String> conflicts = jdbc.queryForList(
                    """
                    SELECT DISTINCT codigo_artigo FROM artigos_ean
                    WHERE ean = ?
                      AND LOWER(TRIM(insignia)) = LOWER(?)
                      AND codigo_artigo <> ?
                    """,
                    String.class, ean, ins, cod);
            if (!conflicts.isEmpty()) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                        "error", "O EAN " + ean + " já está associado ao artigo " + conflicts.get(0) + " na insígnia " + ins + "."));
            }
        }

        Map<String, String> pdInfo = lookupPdArticleInfo(cod);
        String qtdPd = str(b.get("quantidadeLiquidaPd"));
        if ((qtdPd == null || qtdPd.isBlank()) && pdInfo.containsKey("quantidadeLiquidaPd")) {
            qtdPd = pdInfo.get("quantidadeLiquidaPd");
        }

        if (!manterRelacoes) {
            jdbc.update(
                    "DELETE FROM artigos_concorrencia WHERE LOWER(TRIM(insignia)) = LOWER(?) AND codigo_artigo = ?",
                    ins, cod);
            if (!ean.isEmpty()) {
                jdbc.update(
                        "DELETE FROM artigos_ean WHERE LOWER(TRIM(insignia)) = LOWER(?) AND codigo_artigo = ?",
                        ins, cod);
            }
        }

        List<Long> existingIds = jdbc.queryForList(
                """
                SELECT id FROM artigos_concorrencia
                WHERE LOWER(TRIM(insignia)) = LOWER(?)
                  AND codigo_artigo = ?
                  AND (
                      UPPER(TRIM(COALESCE(descricao_artigo_concorrente, ''))) = UPPER(TRIM(?))
                      OR (? <> '' AND TRIM(COALESCE(ean, '')) = ?)
                  )
                ORDER BY id ASC
                LIMIT 1
                """,
                Long.class, ins, cod, normDesc, ean, ean);

        Long id;
        if (!existingIds.isEmpty()) {
            id = existingIds.get(0);
            jdbc.update(
                    """
                    UPDATE artigos_concorrencia
                    SET insignia = ?, descricao_artigo_concorrente = ?,
                        ean = COALESCE(NULLIF(?, ''), ean),
                        quantidade_liquida = ?, quantidade_liquida_pd = ?,
                        fator_conversao = ?, peso_variavel_permitido = ?
                    WHERE id = ?
                    """,
                    ins, descConc, ean, qtdConc, qtdPd, fator, pv, id);
        } else {
            id = jdbc.queryForObject(
                    """
                    INSERT INTO artigos_concorrencia (
                        insignia, codigo_artigo, descricao_artigo_concorrente, ean,
                        quantidade_liquida, quantidade_liquida_pd, fator_conversao, peso_variavel_permitido
                    ) VALUES (?, ?, ?, NULLIF(?, ''), ?, ?, ?, ?) RETURNING id
                    """,
                    Long.class,
                    ins, cod, descConc, ean,
                    qtdConc, qtdPd,
                    fator, pv);
        }

        if (!ean.isEmpty()) {
            jdbc.update(
                    "INSERT INTO artigos_ean (codigo_artigo, ean, insignia) VALUES (?, ?, ?) ON CONFLICT (codigo_artigo, ean, insignia) DO NOTHING",
                    cod, ean, ins);
        }

        if (bool(b.get("propagarContinente")) && isMainlandContinente(ins)) {
            propagateMainlandConcorrencia(ins, cod, descConc, ean, qtdConc, qtdPd, fator, pv, manterRelacoes);
        }
        if (!ean.isEmpty() && eanMappingService != null) {
            eanMappingService.reloadCache();
        }

        Map<String, Object> out = new LinkedHashMap<>(b);
        out.put("id", id);
        out.put("codigoArtigo", cod);
        out.put("ean", ean);
        out.put("manterRelacoesAnteriores", manterRelacoes);
        out.put("descricaoArtigo", pdInfo.getOrDefault("descricaoArtigo", str(b.get("descricaoArtigo")) != null ? str(b.get("descricaoArtigo")) : ""));
        out.put("umvPd", pdInfo.getOrDefault("umvPd", ""));
        if (qtdPd != null) out.put("quantidadeLiquidaPd", qtdPd);
        return ResponseEntity.ok(out);
    }

    @PutMapping("/artigos-concorrencia/{id}")
    public ResponseEntity<?> updateConcorrencia(@PathVariable Long id, @RequestBody Map<String, Object> b, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        String ins = str(b.get("insignia"));
        String cod = str(b.get("codigoArtigo"));
        String descConc = str(b.get("descricaoArtigoConcorrente"));
        String ean = b.containsKey("ean") ? BackofficeEansController.normalizeEan(b.get("ean")) : null;
        String qtdConc = str(b.get("quantidadeLiquida"));
        String qtdPd = str(b.get("quantidadeLiquidaPd"));
        BigDecimal fator = dec(b.get("fatorConversao"));
        boolean pv = bool(b.get("pesoVariavelPermitido"));
        Map<String, String> pdInfo = lookupPdArticleInfo(cod);
        try {
            if (ean != null) {
                jdbc.update(
                        """
                        UPDATE artigos_concorrencia
                        SET insignia = ?, codigo_artigo = ?, descricao_artigo_concorrente = ?,
                            ean = NULLIF(?, ''),
                            quantidade_liquida = ?, quantidade_liquida_pd = ?,
                            fator_conversao = ?, peso_variavel_permitido = ?
                        WHERE id = ?
                        """,
                        ins, cod, descConc, ean,
                        qtdConc, qtdPd,
                        fator, pv, id);
                if (!ean.isEmpty()) {
                    jdbc.update(
                            "INSERT INTO artigos_ean (codigo_artigo, ean, insignia) VALUES (?, ?, ?) ON CONFLICT (codigo_artigo, ean, insignia) DO NOTHING",
                            cod, ean, ins);
                    if (eanMappingService != null) {
                        eanMappingService.reloadCache();
                    }
                }
            } else {
                jdbc.update(
                        """
                        UPDATE artigos_concorrencia
                        SET insignia = ?, codigo_artigo = ?, descricao_artigo_concorrente = ?,
                            quantidade_liquida = ?, quantidade_liquida_pd = ?,
                            fator_conversao = ?, peso_variavel_permitido = ?
                        WHERE id = ?
                        """,
                        ins, cod, descConc,
                        qtdConc, qtdPd,
                        fator, pv, id);
            }
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "Já existe outro mapeamento idêntico para o artigo " + cod + " na insígnia " + ins + "."));
        }
        if (bool(b.get("propagarContinente")) && isMainlandContinente(ins)) {
            propagateMainlandConcorrencia(ins, cod, descConc, ean, qtdConc, qtdPd, fator, pv, true);
        }
        Map<String, Object> out = new LinkedHashMap<>(b);
        out.put("id", id);
        if (ean != null) out.put("ean", ean);
        out.put("descricaoArtigo", pdInfo.getOrDefault("descricaoArtigo", str(b.get("descricaoArtigo")) != null ? str(b.get("descricaoArtigo")) : ""));
        out.put("umvPd", pdInfo.getOrDefault("umvPd", ""));
        return ResponseEntity.ok(out);
    }

    @DeleteMapping("/artigos-concorrencia/{id}")
    public ResponseEntity<?> deleteConcorrencia(@PathVariable Long id, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        jdbc.update("DELETE FROM artigos_concorrencia WHERE id = ?", id);
        return ResponseEntity.noContent().build();
    }

    // ── HELPERS ──────────────────────────────────────────────────────────────
    private long count(String sql) {
        Long v = jdbc.queryForObject(sql, Long.class);
        return v == null ? 0L : v;
    }

    private long safeCount(String sql) {
        try {
            return count(sql);
        } catch (Exception e) {
            return 0L;
        }
    }

    private String str(Object o) {
        return o == null ? null : o.toString().trim();
    }

    private BigDecimal dec(Object o) {
        if (o == null || o.toString().isBlank()) return null;
        try {
            return new BigDecimal(o.toString().trim().replace(",", "."));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private boolean bool(Object o) {
        if (o instanceof Boolean b) return b;
        return o != null && "true".equalsIgnoreCase(o.toString().trim());
    }

    private ResponseEntity<?> forbidden() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Sem permissão"));
    }

    private boolean canWrite(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) return false;
        for (GrantedAuthority ga : auth.getAuthorities()) {
            String r = ga.getAuthority();
            if ("ROLE_ADMIN".equalsIgnoreCase(r) || "ADMIN".equalsIgnoreCase(r)
                    || "ROLE_OPERATOR".equalsIgnoreCase(r) || "OPERATOR".equalsIgnoreCase(r)) {
                return true;
            }
        }
        return false;
    }

    private boolean isAdmin(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) return false;
        for (GrantedAuthority ga : auth.getAuthorities()) {
            String r = ga.getAuthority();
            if ("ROLE_ADMIN".equalsIgnoreCase(r) || "ADMIN".equalsIgnoreCase(r)) {
                return true;
            }
        }
        return false;
    }

    @GetMapping("/notificacoes-recolhas")
    public List<Map<String, Object>> listNotificacoesRecolhas() {
        String sql = """
                SELECT MAX(r.id) AS "maxId",
                       COALESCE(u.username, 'shopper') AS "username",
                       COALESCE(l.insignia, '') AS "insignia",
                       COALESCE(l.loja, '') AS "loja",
                       r.semana AS "semana",
                       COUNT(*) AS "count",
                       MAX(r.data_recolha) AS "lastAt"
                FROM cabaz_recolha r
                LEFT JOIN users u ON u.id = r.user_id
                LEFT JOIN lojas_insignias l ON l.id = r.loja_insignia_id
                WHERE r.data_recolha IS NOT NULL
                GROUP BY u.username, l.insignia, l.loja, r.semana, DATE_TRUNC('hour', r.data_recolha)
                ORDER BY MAX(r.data_recolha) DESC, MAX(r.id) DESC
                LIMIT 15
                """;
        return jdbc.queryForList(sql);
    }
}
