package com.promoscanner.controller;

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

    public BackofficeTabelasController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // ── SUMMARY (Dashboard) ──────────────────────────────────────────────────
    @GetMapping("/summary")
    public Map<String, Object> summary() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("recolhas", count("SELECT count(*) FROM cabaz_recolha"));
        m.put("cabaz", count("SELECT count(*) FROM cabaz_semanal"));
        m.put("concorrencia", count("SELECT count(*) FROM artigos_concorrencia"));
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
        Long id = jdbc.queryForObject(
                "INSERT INTO lojas_insignias (insignia, loja) VALUES (?, ?) RETURNING id",
                Long.class,
                str(body.get("insignia")),
                str(body.get("loja")));
        return ResponseEntity.ok(Map.of("id", id, "insignia", str(body.get("insignia")), "loja", str(body.get("loja"))));
    }

    @PutMapping("/lojas-insignias/{id}")
    public ResponseEntity<?> updateLoja(@PathVariable Long id, @RequestBody Map<String, Object> body, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        jdbc.update("UPDATE lojas_insignias SET insignia = ?, loja = ? WHERE id = ?",
                str(body.get("insignia")), str(body.get("loja")), id);
        return ResponseEntity.ok(Map.of("id", id, "insignia", str(body.get("insignia")), "loja", str(body.get("loja"))));
    }

    @DeleteMapping("/lojas-insignias/{id}")
    public ResponseEntity<?> deleteLoja(@PathVariable Long id, Authentication auth) {
        if (!isAdmin(auth)) return forbidden();
        jdbc.update("DELETE FROM lojas_insignias WHERE id = ?", id);
        return ResponseEntity.noContent().build();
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
                SELECT id,
                       semana,
                       numero_cabaz AS "numeroCabaz",
                       descricao_cabaz AS "descricaoCabaz",
                       codigo_artigo AS "codigoArtigo",
                       descricao_artigo AS "descricaoArtigo",
                       umv,
                       tipo_marca AS "tipoMarca",
                       quantidade_liquida AS "quantidadeLiquida",
                       nome_director AS "nomeDirector",
                       nome_category_manager AS "nomeCategoryManager",
                       codigo_area AS "codigoArea",
                       descricao_area AS "descricaoArea",
                       codigo_divisao AS "codigoDivisao",
                       descricao_divisao AS "descricaoDivisao",
                       codigo_familia AS "codigoFamilia",
                       descricao_familia AS "descricaoFamilia",
                       codigo_categoria AS "codigoCategoria",
                       descricao_categoria AS "descricaoCategoria",
                       codigo_sub_categoria AS "codigoSubCategoria",
                       descricao_sub_categoria AS "descricaoSubCategoria"
                FROM cabaz_semanal
                """ + (target != null && !"ALL".equalsIgnoreCase(target)
                ? " WHERE semana = ? ORDER BY numero_cabaz ASC, codigo_artigo ASC LIMIT 5000"
                : " ORDER BY semana DESC, numero_cabaz ASC, codigo_artigo ASC LIMIT 5000");

        return (target != null && !"ALL".equalsIgnoreCase(target))
                ? jdbc.queryForList(sql, target)
                : jdbc.queryForList(sql);
    }

    @PostMapping("/cabaz-semanal")
    public ResponseEntity<?> createCabaz(@RequestBody Map<String, Object> b, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        Long id = jdbc.queryForObject(
                """
                INSERT INTO cabaz_semanal (
                    semana, numero_cabaz, descricao_cabaz, codigo_artigo, descricao_artigo,
                    umv, tipo_marca, quantidade_liquida, descricao_area, descricao_categoria
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
                """,
                Long.class,
                str(b.get("semana")), str(b.get("numeroCabaz")), str(b.get("descricaoCabaz")),
                str(b.get("codigoArtigo")), str(b.get("descricaoArtigo")), str(b.get("umv")),
                str(b.get("tipoMarca")), str(b.get("quantidadeLiquida")),
                str(b.get("descricaoArea")), str(b.get("descricaoCategoria")));
        Map<String, Object> out = new LinkedHashMap<>(b);
        out.put("id", id);
        return ResponseEntity.ok(out);
    }

    @PutMapping("/cabaz-semanal/{id}")
    public ResponseEntity<?> updateCabaz(@PathVariable Long id, @RequestBody Map<String, Object> b, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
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
    }

    @DeleteMapping("/cabaz-semanal/{id}")
    public ResponseEntity<?> deleteCabaz(@PathVariable Long id, Authentication auth) {
        if (!isAdmin(auth)) return forbidden();
        jdbc.update("DELETE FROM cabaz_semanal WHERE id = ?", id);
        return ResponseEntity.noContent().build();
    }

    // ── CABAZ RECOLHA ────────────────────────────────────────────────────────
    @GetMapping("/cabaz-recolha/semanas")
    public List<String> recolhaSemanas() {
        return jdbc.queryForList(
                "SELECT DISTINCT semana FROM cabaz_recolha WHERE semana IS NOT NULL AND TRIM(semana) <> '' ORDER BY semana DESC",
                String.class);
    }

    @GetMapping("/cabaz-recolha")
    public List<Map<String, Object>> listRecolhas(@RequestParam(value = "semana", required = false) String semana) {
        String target = semana;
        if (target == null || target.isBlank()) {
            List<String> sems = recolhaSemanas();
            target = sems.isEmpty() ? null : sems.get(0);
        }
        String sql = """
                SELECT r.id,
                       r.user_id AS "userId",
                       u.username AS "username",
                       r.loja_insignia_id AS "lojaInsigniaId",
                       l.insignia AS "insignia",
                       l.loja AS "loja",
                       r.semana,
                       r.cabaz_semanal_id AS "cabazSemanalId",
                       r.codigo_artigo AS "codigoArtigo",
                       cs.descricao_artigo AS "descricaoArtigo",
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
                """ + (target != null && !"ALL".equalsIgnoreCase(target)
                ? " WHERE r.semana = ? ORDER BY r.data_recolha DESC NULLS LAST, r.id DESC LIMIT 5000"
                : " ORDER BY r.data_recolha DESC NULLS LAST, r.id DESC LIMIT 5000");

        return (target != null && !"ALL".equalsIgnoreCase(target))
                ? jdbc.queryForList(sql, target)
                : jdbc.queryForList(sql);
    }

    @PutMapping("/cabaz-recolha/{id}")
    public ResponseEntity<?> updateRecolha(@PathVariable Long id, @RequestBody Map<String, Object> b, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        jdbc.update(
                """
                UPDATE cabaz_recolha
                SET preco_regular = ?, preco_promocao = ?, preco_convertido = ?,
                    preco_promo_convertido = ?, tem_promocao = ?, sem_etiqueta = ?,
                    pack = ?, observacoes = ?
                WHERE id = ?
                """,
                dec(b.get("precoRegular")), dec(b.get("precoPromocao")),
                dec(b.get("precoConvertido")), dec(b.get("precoPromoConvertido")),
                bool(b.get("temPromocao")), bool(b.get("semEtiqueta")),
                str(b.get("pack")), str(b.get("observacoes")), id);
        Map<String, Object> out = new LinkedHashMap<>(b);
        out.put("id", id);
        return ResponseEntity.ok(out);
    }

    @DeleteMapping("/cabaz-recolha/{id}")
    public ResponseEntity<?> deleteRecolha(@PathVariable Long id, Authentication auth) {
        if (!isAdmin(auth)) return forbidden();
        jdbc.update("DELETE FROM cabaz_recolha WHERE id = ?", id);
        return ResponseEntity.noContent().build();
    }

    // ── ARTIGOS CONCORRÊNCIA ─────────────────────────────────────────────────
    @GetMapping("/artigos-concorrencia")
    public List<Map<String, Object>> listConcorrencia(
            @RequestParam(value = "insignia", required = false) String insignia) {
        String sql = """
                SELECT id,
                       insignia,
                       codigo_artigo AS "codigoArtigo",
                       descricao_artigo_concorrente AS "descricaoArtigoConcorrente",
                       quantidade_liquida AS "quantidadeLiquida",
                       quantidade_liquida_pd AS "quantidadeLiquidaPd",
                       fator_conversao AS "fatorConversao",
                       COALESCE(peso_variavel_permitido, false) AS "pesoVariavelPermitido"
                FROM artigos_concorrencia
                """ + (insignia != null && !insignia.isBlank() && !"ALL".equalsIgnoreCase(insignia)
                ? " WHERE insignia = ? ORDER BY codigo_artigo ASC, insignia ASC LIMIT 7000"
                : " ORDER BY codigo_artigo ASC, insignia ASC LIMIT 7000");

        return (insignia != null && !insignia.isBlank() && !"ALL".equalsIgnoreCase(insignia))
                ? jdbc.queryForList(sql, insignia)
                : jdbc.queryForList(sql);
    }

    @PostMapping("/artigos-concorrencia")
    public ResponseEntity<?> createConcorrencia(@RequestBody Map<String, Object> b, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        Long id = jdbc.queryForObject(
                """
                INSERT INTO artigos_concorrencia (
                    insignia, codigo_artigo, descricao_artigo_concorrente,
                    quantidade_liquida, quantidade_liquida_pd, fator_conversao, peso_variavel_permitido
                ) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
                """,
                Long.class,
                str(b.get("insignia")), str(b.get("codigoArtigo")), str(b.get("descricaoArtigoConcorrente")),
                str(b.get("quantidadeLiquida")), str(b.get("quantidadeLiquidaPd")),
                dec(b.get("fatorConversao")), bool(b.get("pesoVariavelPermitido")));
        Map<String, Object> out = new LinkedHashMap<>(b);
        out.put("id", id);
        return ResponseEntity.ok(out);
    }

    @PutMapping("/artigos-concorrencia/{id}")
    public ResponseEntity<?> updateConcorrencia(@PathVariable Long id, @RequestBody Map<String, Object> b, Authentication auth) {
        if (!canWrite(auth)) return forbidden();
        jdbc.update(
                """
                UPDATE artigos_concorrencia
                SET insignia = ?, codigo_artigo = ?, descricao_artigo_concorrente = ?,
                    quantidade_liquida = ?, quantidade_liquida_pd = ?,
                    fator_conversao = ?, peso_variavel_permitido = ?
                WHERE id = ?
                """,
                str(b.get("insignia")), str(b.get("codigoArtigo")), str(b.get("descricaoArtigoConcorrente")),
                str(b.get("quantidadeLiquida")), str(b.get("quantidadeLiquidaPd")),
                dec(b.get("fatorConversao")), bool(b.get("pesoVariavelPermitido")), id);
        Map<String, Object> out = new LinkedHashMap<>(b);
        out.put("id", id);
        return ResponseEntity.ok(out);
    }

    @DeleteMapping("/artigos-concorrencia/{id}")
    public ResponseEntity<?> deleteConcorrencia(@PathVariable Long id, Authentication auth) {
        if (!isAdmin(auth)) return forbidden();
        jdbc.update("DELETE FROM artigos_concorrencia WHERE id = ?", id);
        return ResponseEntity.noContent().build();
    }

    // ── HELPERS ──────────────────────────────────────────────────────────────
    private long count(String sql) {
        Long v = jdbc.queryForObject(sql, Long.class);
        return v == null ? 0L : v;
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
}
