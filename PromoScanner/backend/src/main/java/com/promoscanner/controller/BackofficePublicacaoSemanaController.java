package com.promoscanner.controller;

import com.promoscanner.service.EanMappingService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * Preparação e Publicação Semanal da App a partir do Portal Backoffice (100% em DEV):
 * - Clonar cabaz da semana atual para a semana seguinte (W -> W+1)
 * - Pré-validação / Dry-Run com delta de artigos, paridade Continente vs isolamento Continente Madeira,
 *   Recolha Manual, Mapeamentos Manuais pendentes e cobertura de EANs
 * - Publicação atómica em DEV com criação de tabelas de backup, reloadCache() e Rollback em 1 clique.
 * Não toca em PROD nem altera nenhuma rota existente da App móvel.
 */
@RestController
@RequestMapping("/api/backoffice/publicar-semana")
@CrossOrigin(origins = "*")
public class BackofficePublicacaoSemanaController {

    private static final DateTimeFormatter TAG_TS_FMT =
            DateTimeFormatter.ofPattern("yyyyMMddHHmmss").withZone(ZoneOffset.UTC);

    static final Set<String> ALLOWED_ROLLOUT_USERS = Set.of(
            "admin",
            "dev",
            "andre",
            "andre.fernandes",
            "admin@promoscanner.local",
            "dev@levelsource.pt",
            "andre.fernandes@levelsource.pt"
    );

    static boolean isRolloutAuthorizedUser(Authentication auth) {
        if (auth == null || !auth.isAuthenticated() || auth.getName() == null) {
            return false;
        }
        String principal = auth.getName().trim().toLowerCase(Locale.ROOT);
        return ALLOWED_ROLLOUT_USERS.contains(principal);
    }

    public static final String DDL_ROLLOUT_AUDIT = """
            CREATE TABLE IF NOT EXISTS app_rollout_audit (
                id BIGSERIAL PRIMARY KEY,
                semana_base VARCHAR(10),
                semana_destino VARCHAR(10) NOT NULL,
                backup_tag VARCHAR(40) NOT NULL,
                ambiente VARCHAR(20) NOT NULL DEFAULT 'DEV',
                estado VARCHAR(20) NOT NULL DEFAULT 'PUBLICADO',
                total_cabaz INTEGER NOT NULL DEFAULT 0,
                total_concorrencia INTEGER NOT NULL DEFAULT 0,
                total_eans INTEGER NOT NULL DEFAULT 0,
                mapeamentos_aplicados INTEGER NOT NULL DEFAULT 0,
                manuais_injetados INTEGER NOT NULL DEFAULT 0,
                executado_por VARCHAR(150) NOT NULL,
                executado_em TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                revertido_em TIMESTAMP WITH TIME ZONE,
                revertido_por VARCHAR(150)
            )
            """;

    private final JdbcTemplate jdbc;
    private final EanMappingService eanMappingService;
    private final BackofficeRecolhaManualController recolhaManualController;

    @Autowired
    public BackofficePublicacaoSemanaController(
            JdbcTemplate jdbc,
            EanMappingService eanMappingService,
            BackofficeRecolhaManualController recolhaManualController) {
        this.jdbc = jdbc;
        this.eanMappingService = eanMappingService;
        this.recolhaManualController = recolhaManualController;
    }

    BackofficePublicacaoSemanaController(JdbcTemplate jdbc, EanMappingService eanMappingService) {
        this(jdbc, eanMappingService, new BackofficeRecolhaManualController(jdbc));
    }

    @PostMapping("/clonar-cabaz")
    @Transactional
    public ResponseEntity<?> clonarCabaz(
            @RequestBody(required = false) Map<String, Object> body,
            Authentication auth) {
        if (!isRolloutAuthorizedUser(auth)) {
            return forbidden("Acesso restrito para clonar o cabaz da próxima semana.");
        }
        String semanaOrigem = body != null && body.get("semanaOrigem") != null && !body.get("semanaOrigem").toString().isBlank()
                ? body.get("semanaOrigem").toString().trim()
                : resolveLatestWeek();
        if (semanaOrigem.isEmpty() || !semanaOrigem.matches("\\d{6}")) {
            return ResponseEntity.badRequest().body(Map.of("error", "Semana de origem inválida (formato esperado: YYYYWW)."));
        }
        String semanaDestino = body != null && body.get("semanaDestino") != null && !body.get("semanaDestino").toString().isBlank()
                ? body.get("semanaDestino").toString().trim()
                : computeProximaSemana(semanaOrigem);
        if (!semanaDestino.matches("\\d{6}") || semanaDestino.equals(semanaOrigem)) {
            return ResponseEntity.badRequest().body(Map.of("error", "Semana de destino inválida (deve ser YYYYWW e diferente da origem)."));
        }

        int copiados = copyCabazRows(semanaOrigem, semanaDestino);
        long totalDestino = countLong("SELECT COUNT(*) FROM cabaz_semanal WHERE semana = ?", semanaDestino);

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("status", "cloned");
        resp.put("semanaOrigem", semanaOrigem);
        resp.put("semanaDestino", semanaDestino);
        resp.put("copiados", copiados);
        resp.put("totalSemanaDestino", totalDestino);
        return ResponseEntity.ok(resp);
    }

    @GetMapping("/preview")
    public ResponseEntity<?> preview(
            @RequestParam(value = "semanaBase", required = false) String semanaBaseParam,
            @RequestParam(value = "semanaDestino", required = false) String semanaDestinoParam,
            Authentication auth) {
        if (!isRolloutAuthorizedUser(auth)) {
            return forbidden("Acesso restrito ao painel de publicação semanal.");
        }
        jdbc.execute(DDL_ROLLOUT_AUDIT);
        jdbc.execute(BackofficeArtigosNovosController.DDL_MAPEAMENTOS);
        if (recolhaManualController != null) {
            recolhaManualController.ensureTableAndSeedIfEmpty();
        } else {
            jdbc.execute(BackofficeRecolhaManualController.DDL_RECOLHA_MANUAL);
        }

        List<String> semanasExistentes = jdbc.queryForList(
                "SELECT DISTINCT semana FROM cabaz_semanal WHERE semana IS NOT NULL AND TRIM(semana) <> '' ORDER BY semana DESC",
                String.class);
        String latest = semanasExistentes.isEmpty() ? "202652" : semanasExistentes.get(0);

        String semanaDestino;
        String semanaBase;
        if (semanaDestinoParam != null && semanaDestinoParam.matches("\\d{6}")) {
            semanaDestino = semanaDestinoParam;
            if (semanaBaseParam != null && semanaBaseParam.matches("\\d{6}")) {
                semanaBase = semanaBaseParam;
            } else {
                semanaBase = semanasExistentes.stream()
                        .filter(s -> s.compareTo(semanaDestino) < 0)
                        .findFirst()
                        .orElse(latest);
            }
        } else {
            // Se a última semana já não tem recolhas (já foi clonada para W+1), usa-a como destino
            long recolhasLatest = countLong("SELECT COUNT(*) FROM cabaz_recolha WHERE semana = ?", latest);
            if (recolhasLatest == 0 && semanasExistentes.size() >= 2) {
                semanaDestino = latest;
                semanaBase = semanasExistentes.get(1);
            } else {
                semanaBase = (semanaBaseParam != null && semanaBaseParam.matches("\\d{6}")) ? semanaBaseParam : latest;
                semanaDestino = computeProximaSemana(semanaBase);
            }
        }

        long totalCabazDestino = countLong(
                """
                SELECT COUNT(*) FROM cabaz_semanal
                WHERE semana = ?
                  AND COALESCE(descricao_sub_categoria, '') NOT IN ('CRIADO_APP', 'Artigos Criados')
                  AND COALESCE(descricao_area, '') <> 'Outros'
                """,
                semanaDestino);
        long totalCabazBase = countLong(
                """
                SELECT COUNT(*) FROM cabaz_semanal
                WHERE semana = ?
                  AND COALESCE(descricao_sub_categoria, '') NOT IN ('CRIADO_APP', 'Artigos Criados')
                  AND COALESCE(descricao_area, '') <> 'Outros'
                """,
                semanaBase);

        String semanaReferenciaCabaz = totalCabazDestino > 0 ? semanaDestino : semanaBase;

        List<Map<String, Object>> cabazesBreakdown = jdbc.queryForList(
                """
                SELECT COALESCE(numero_cabaz, '230') AS "numeroCabaz",
                       COALESCE(MAX(descricao_cabaz), '') AS "descricaoCabaz",
                       COUNT(*) AS "total"
                FROM cabaz_semanal
                WHERE semana = ?
                  AND COALESCE(descricao_sub_categoria, '') NOT IN ('CRIADO_APP', 'Artigos Criados')
                  AND COALESCE(descricao_area, '') <> 'Outros'
                GROUP BY COALESCE(numero_cabaz, '230')
                ORDER BY COALESCE(numero_cabaz, '230') ASC
                """,
                semanaReferenciaCabaz);

        long novosVsBase = totalCabazDestino > 0
                ? countLong(
                """
                SELECT COUNT(DISTINCT d.codigo_artigo)
                FROM cabaz_semanal d
                WHERE d.semana = ?
                  AND COALESCE(d.descricao_sub_categoria, '') NOT IN ('CRIADO_APP', 'Artigos Criados')
                  AND NOT EXISTS (
                      SELECT 1 FROM cabaz_semanal b
                      WHERE b.semana = ? AND b.codigo_artigo = d.codigo_artigo
                  )
                """,
                semanaDestino, semanaBase)
                : 0L;

        long removidosVsBase = totalCabazDestino > 0
                ? countLong(
                """
                SELECT COUNT(DISTINCT b.codigo_artigo)
                FROM cabaz_semanal b
                WHERE b.semana = ?
                  AND COALESCE(b.descricao_sub_categoria, '') NOT IN ('CRIADO_APP', 'Artigos Criados')
                  AND NOT EXISTS (
                      SELECT 1 FROM cabaz_semanal d
                      WHERE d.semana = ? AND d.codigo_artigo = b.codigo_artigo
                  )
                """,
                semanaBase, semanaDestino)
                : 0L;

        long mapeamentosPendentes = countLong(
                "SELECT COUNT(*) FROM mapeamentos_manuais WHERE estado = 'PENDENTE'");

        long cntCount = countLong("SELECT COUNT(*) FROM artigos_concorrencia WHERE insignia = 'Continente'");
        long cbdCount = countLong("SELECT COUNT(*) FROM artigos_concorrencia WHERE insignia = 'Cnt Bom Dia'");
        long cmdCount = countLong("SELECT COUNT(*) FROM artigos_concorrencia WHERE insignia = 'Cnt Modelo'");
        long madCount = countLong("SELECT COUNT(*) FROM artigos_concorrencia WHERE insignia = 'Continente Madeira'");
        boolean paridadeContinenteOk = (cntCount == cbdCount) && (cntCount == cmdCount);

        long relacoesAtivas = countLong(
                """
                SELECT COUNT(*)
                FROM artigos_concorrencia ac
                WHERE EXISTS (
                    SELECT 1 FROM cabaz_semanal cs
                    WHERE cs.semana = ? AND cs.codigo_artigo = ac.codigo_artigo
                )
                """,
                semanaReferenciaCabaz);

        long recolhaManualArtigos = countLong("SELECT COUNT(*) FROM recolha_manual");
        long recolhaManualMadeira = countLong("SELECT COUNT(*) FROM recolha_manual WHERE cnt_madeira = TRUE");

        long eansGerais = countLong(
                "SELECT COUNT(*) FROM artigos_ean WHERE LOWER(TRIM(COALESCE(insignia, 'Geral'))) = 'geral'");
        long eansConcorrentes = countLong(
                "SELECT COUNT(*) FROM artigos_ean WHERE LOWER(TRIM(COALESCE(insignia, 'Geral'))) <> 'geral'");
        long eansMadeira = countLong(
                "SELECT COUNT(*) FROM artigos_ean WHERE LOWER(TRIM(COALESCE(insignia, ''))) = 'continente madeira'");

        long artigosSemCobertura = countLong(
                """
                SELECT COUNT(DISTINCT cs.codigo_artigo)
                FROM cabaz_semanal cs
                WHERE cs.semana = ?
                  AND cs.codigo_artigo IS NOT NULL
                  AND COALESCE(cs.descricao_sub_categoria, '') NOT IN ('CRIADO_APP', 'Artigos Criados')
                  AND COALESCE(cs.descricao_area, '') <> 'Outros'
                  AND NOT EXISTS (SELECT 1 FROM artigos_ean e WHERE e.codigo_artigo = cs.codigo_artigo)
                  AND NOT EXISTS (SELECT 1 FROM recolha_manual rm WHERE rm.codigo_artigo = cs.codigo_artigo)
                """,
                semanaReferenciaCabaz);

        List<Map<String, Object>> historico = jdbc.queryForList(
                """
                SELECT id,
                       semana_base AS "semanaBase",
                       semana_destino AS "semanaDestino",
                       backup_tag AS "backupTag",
                       ambiente,
                       estado,
                       total_cabaz AS "totalCabaz",
                       total_concorrencia AS "totalConcorrencia",
                       total_eans AS "totalEans",
                       mapeamentos_aplicados AS "mapeamentosAplicados",
                       manuais_injetados AS "manuaisInjetados",
                       executado_por AS "executadoPor",
                       executado_em AS "executadoEm",
                       revertido_em AS "revertidoEm",
                       COALESCE(revertido_por, '') AS "revertidoPor"
                FROM app_rollout_audit
                ORDER BY id DESC
                LIMIT 10
                """);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ambiente", "DEV");
        out.put("semanaBase", semanaBase);
        out.put("semanaDestino", semanaDestino);
        out.put("semanasExistentes", semanasExistentes);
        out.put("cabazDestinoPronto", totalCabazDestino > 0);
        out.put("totalCabazBase", totalCabazBase);
        out.put("totalCabazDestino", totalCabazDestino);
        out.put("novosVsBase", novosVsBase);
        out.put("removidosVsBase", removidosVsBase);
        out.put("cabazes", cabazesBreakdown);
        out.put("mapeamentosPendentes", mapeamentosPendentes);
        out.put("relacoesAtivas", relacoesAtivas);
        out.put("paridadeContinenteOk", paridadeContinenteOk);
        out.put("continenteCount", cntCount);
        out.put("cntBomDiaCount", cbdCount);
        out.put("cntModeloCount", cmdCount);
        out.put("continenteMadeiraCount", madCount);
        out.put("recolhaManualArtigos", recolhaManualArtigos);
        out.put("recolhaManualMadeira", recolhaManualMadeira);
        out.put("eansGerais", eansGerais);
        out.put("eansConcorrentes", eansConcorrentes);
        out.put("eansMadeira", eansMadeira);
        out.put("artigosSemCobertura", artigosSemCobertura);
        out.put("historico", historico);
        return ResponseEntity.ok(out);
    }

    @PostMapping("/executar")
    @Transactional
    public ResponseEntity<?> executarPublicacaoDev(
            @RequestBody(required = false) Map<String, Object> body,
            Authentication auth) {
        if (!isRolloutAuthorizedUser(auth) || !BackofficeEansController.isAdmin(auth)) {
            return forbidden("Acesso restrito para executar a publicação semanal.");
        }
        jdbc.execute(DDL_ROLLOUT_AUDIT);
        jdbc.execute(BackofficeArtigosNovosController.DDL_MAPEAMENTOS);
        jdbc.execute(BackofficeRecolhaManualController.DDL_RECOLHA_MANUAL);
        BackofficeTabelasController.ensureMultiRelationSchema(jdbc);

        String semanaBase = body != null && body.get("semanaBase") != null && !body.get("semanaBase").toString().isBlank()
                ? body.get("semanaBase").toString().trim()
                : resolveLatestWeek();
        if (!semanaBase.matches("\\d{6}")) {
            return ResponseEntity.badRequest().body(Map.of("error", "semanaBase inválida (YYYYWW)."));
        }
        String semanaDestino = body != null && body.get("semanaDestino") != null && !body.get("semanaDestino").toString().isBlank()
                ? body.get("semanaDestino").toString().trim()
                : computeProximaSemana(semanaBase);
        if (!semanaDestino.matches("\\d{6}")) {
            return ResponseEntity.badRequest().body(Map.of("error", "semanaDestino inválida (YYYYWW)."));
        }
        boolean clonarSeVazio = body == null || !Boolean.FALSE.equals(body.get("clonarSeVazio"));

        String backupTag = semanaDestino + "_" + TAG_TS_FMT.format(Instant.now());
        if (!backupTag.matches("\\d{6}_\\d{14}")) {
            throw new IllegalStateException("Tag de backup inválida");
        }

        // 1. Backups integrais em DEV antes de qualquer mutação
        jdbc.execute("CREATE TABLE cabaz_semanal_bkp_" + backupTag + " AS SELECT * FROM cabaz_semanal WHERE semana = '" + semanaDestino + "'");
        jdbc.execute("CREATE TABLE artigos_concorrencia_bkp_" + backupTag + " AS SELECT * FROM artigos_concorrencia");
        jdbc.execute("CREATE TABLE artigos_ean_bkp_" + backupTag + " AS SELECT * FROM artigos_ean");

        // 2. Garantir cabaz da semanaDestino (clona da semanaBase se ainda estiver vazio)
        long countDestino = countLong("SELECT COUNT(*) FROM cabaz_semanal WHERE semana = ?", semanaDestino);
        int clonados = 0;
        if (countDestino == 0 && clonarSeVazio && !semanaDestino.equals(semanaBase)) {
            clonados = copyCabazRows(semanaBase, semanaDestino);
            countDestino = countLong("SELECT COUNT(*) FROM cabaz_semanal WHERE semana = ?", semanaDestino);
        }
        if (countDestino == 0) {
            throw new IllegalArgumentException("A semana de destino " + semanaDestino + " não tem artigos no cabaz semanal.");
        }

        // 3. Aplicar mapeamentos_manuais pendentes (isolando Continente Madeira)
        int mapeamentosAplicados = applyPendingMapeamentos(semanaDestino);

        // 4. Garantir paridade Continente / Cnt Bom Dia / Cnt Modelo (sem nunca tocar em Continente Madeira)
        syncMainlandContinenteParity();

        // 5. Injetar matriz recolha_manual em artigos_concorrencia (ON CONFLICT DO NOTHING, cnt_madeira isolado)
        int manuaisInjetados = applyRecolhaManualToConcorrencia(semanaDestino);

        // 6. Atualizar precos_historicos_base a partir das recolhas de semanaBase
        int historicosAtualizados = updatePriceHistoryFromWeek(semanaBase);

        // 7. Recarregar cache de EANs em memória no Backend DEV sem downtime
        if (eanMappingService != null) {
            eanMappingService.reloadCache();
        }

        int totalCabazFinal = (int) countLong("SELECT COUNT(*) FROM cabaz_semanal WHERE semana = ?", semanaDestino);
        int totalConcFinal = (int) countLong("SELECT COUNT(*) FROM artigos_concorrencia");
        int totalEansFinal = (int) countLong("SELECT COUNT(*) FROM artigos_ean");
        String user = auth.getName() != null ? auth.getName() : "admin";

        Long auditId = jdbc.queryForObject(
                """
                INSERT INTO app_rollout_audit (
                    semana_base, semana_destino, backup_tag, ambiente, estado,
                    total_cabaz, total_concorrencia, total_eans,
                    mapeamentos_aplicados, manuais_injetados, executado_por
                ) VALUES (?, ?, ?, 'DEV', 'PUBLICADO', ?, ?, ?, ?, ?, ?)
                RETURNING id
                """,
                Long.class,
                semanaBase, semanaDestino, backupTag,
                totalCabazFinal, totalConcFinal, totalEansFinal,
                mapeamentosAplicados, manuaisInjetados, user);

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("status", "published_dev");
        resp.put("auditId", auditId);
        resp.put("ambiente", "DEV");
        resp.put("semanaBase", semanaBase);
        resp.put("semanaDestino", semanaDestino);
        resp.put("backupTag", backupTag);
        resp.put("clonados", clonados);
        resp.put("totalCabaz", totalCabazFinal);
        resp.put("totalConcorrencia", totalConcFinal);
        resp.put("totalEans", totalEansFinal);
        resp.put("mapeamentosAplicados", mapeamentosAplicados);
        resp.put("manuaisInjetados", manuaisInjetados);
        resp.put("historicosAtualizados", historicosAtualizados);
        return ResponseEntity.ok(resp);
    }

    @PostMapping("/rollback/{auditId}")
    @Transactional
    public ResponseEntity<?> rollbackPublicacaoDev(
            @PathVariable Long auditId,
            Authentication auth) {
        if (!isRolloutAuthorizedUser(auth) || !BackofficeEansController.isAdmin(auth)) {
            return forbidden("Acesso restrito para reverter uma publicação semanal.");
        }
        jdbc.execute(DDL_ROLLOUT_AUDIT);
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, semana_destino, backup_tag, estado FROM app_rollout_audit WHERE id = ?",
                auditId);
        if (rows.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Registo de auditoria não encontrado."));
        }
        Map<String, Object> audit = rows.get(0);
        String estado = String.valueOf(audit.get("estado"));
        if ("REVERTIDO".equalsIgnoreCase(estado)) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Esta publicação já foi revertida anteriormente."));
        }
        String tag = String.valueOf(audit.get("backup_tag"));
        String semanaDestino = String.valueOf(audit.get("semana_destino"));
        if (!tag.matches("\\d{6}_\\d{14}")) {
            return ResponseEntity.badRequest().body(Map.of("error", "Tag de backup inválida."));
        }

        String bkpCabaz = "cabaz_semanal_bkp_" + tag;
        String bkpConc = "artigos_concorrencia_bkp_" + tag;
        String bkpEan = "artigos_ean_bkp_" + tag;
        if (!tableExists(bkpCabaz) || !tableExists(bkpConc) || !tableExists(bkpEan)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", "Tabelas de backup " + tag + " não encontradas na base de dados DEV."));
        }

        jdbc.update("DELETE FROM cabaz_semanal WHERE semana = ?", semanaDestino);
        jdbc.execute("""
                INSERT INTO cabaz_semanal (
                    semana, nome_director, nome_category_manager,
                    codigo_area, descricao_area, codigo_divisao, descricao_divisao,
                    codigo_familia, descricao_familia, codigo_categoria, descricao_categoria,
                    codigo_sub_categoria, descricao_sub_categoria, codigo_artigo, descricao_artigo,
                    umv, tipo_marca, quantidade_liquida, numero_cabaz, descricao_cabaz
                )
                SELECT semana, nome_director, nome_category_manager,
                       codigo_area, descricao_area, codigo_divisao, descricao_divisao,
                       codigo_familia, descricao_familia, codigo_categoria, descricao_categoria,
                       codigo_sub_categoria, descricao_sub_categoria, codigo_artigo, descricao_artigo,
                       umv, tipo_marca, quantidade_liquida, numero_cabaz, descricao_cabaz
                FROM\s""" + bkpCabaz + " ON CONFLICT (semana, codigo_artigo, numero_cabaz) DO NOTHING");

        jdbc.execute("DELETE FROM artigos_concorrencia");
        jdbc.execute("""
                INSERT INTO artigos_concorrencia (
                    insignia, codigo_artigo, descricao_artigo_concorrente,
                    quantidade_liquida, quantidade_liquida_pd, fator_conversao, peso_variavel_permitido
                )
                SELECT insignia, codigo_artigo, descricao_artigo_concorrente,
                       quantidade_liquida, quantidade_liquida_pd, fator_conversao, peso_variavel_permitido
                FROM\s""" + bkpConc + " ON CONFLICT DO NOTHING");

        jdbc.execute("DELETE FROM artigos_ean");
        jdbc.execute("""
                INSERT INTO artigos_ean (codigo_artigo, ean, insignia)
                SELECT codigo_artigo, ean, insignia
                FROM\s""" + bkpEan + " ON CONFLICT (codigo_artigo, ean, insignia) DO NOTHING");

        if (eanMappingService != null) {
            eanMappingService.reloadCache();
        }

        String user = auth.getName() != null ? auth.getName() : "admin";
        jdbc.update(
                "UPDATE app_rollout_audit SET estado = 'REVERTIDO', revertido_em = NOW(), revertido_por = ? WHERE id = ?",
                user, auditId);

        return ResponseEntity.ok(Map.of(
                "status", "rolled_back",
                "auditId", auditId,
                "semanaDestino", semanaDestino,
                "backupTag", tag
        ));
    }

    private int copyCabazRows(String semanaOrigem, String semanaDestino) {
        return jdbc.update(
                """
                INSERT INTO cabaz_semanal (
                    semana, nome_director, nome_category_manager,
                    codigo_area, descricao_area, codigo_divisao, descricao_divisao,
                    codigo_familia, descricao_familia, codigo_categoria, descricao_categoria,
                    codigo_sub_categoria, descricao_sub_categoria, codigo_artigo, descricao_artigo,
                    umv, tipo_marca, quantidade_liquida, numero_cabaz, descricao_cabaz
                )
                SELECT ?, nome_director, nome_category_manager,
                       codigo_area, descricao_area, codigo_divisao, descricao_divisao,
                       codigo_familia, descricao_familia, codigo_categoria, descricao_categoria,
                       codigo_sub_categoria, descricao_sub_categoria, codigo_artigo, descricao_artigo,
                       umv, tipo_marca, quantidade_liquida, numero_cabaz, descricao_cabaz
                FROM cabaz_semanal
                WHERE semana = ?
                  AND COALESCE(descricao_sub_categoria, '') NOT IN ('CRIADO_APP', 'Artigos Criados')
                  AND COALESCE(descricao_area, '') <> 'Outros'
                ON CONFLICT (semana, codigo_artigo, numero_cabaz) DO NOTHING
                """,
                semanaDestino, semanaOrigem);
    }

    private int applyPendingMapeamentos(String semanaDestino) {
        try {
            jdbc.execute("ALTER TABLE mapeamentos_manuais ADD COLUMN IF NOT EXISTS manter_relacoes_anteriores BOOLEAN NOT NULL DEFAULT TRUE");
        } catch (Exception ignored) {
        }
        List<Map<String, Object>> pendentes = jdbc.queryForList(
                """
                SELECT id, codigo_artigo, ean, insignia, descricao_concorrente, fator_conversao,
                       peso_variavel_permitido, COALESCE(manter_relacoes_anteriores, true) AS manter_relacoes_anteriores
                FROM mapeamentos_manuais
                WHERE estado = 'PENDENTE'
                ORDER BY id ASC
                """);
        int applied = 0;
        for (Map<String, Object> m : pendentes) {
            Long id = ((Number) m.get("id")).longValue();
            String cod = BackofficeEansController.normalizeArticleCode(m.get("codigo_artigo"));
            String ean = BackofficeEansController.normalizeEan(m.get("ean"));
            String rawIns = BackofficeEansController.normalizeInsigniaLabel(m.get("insignia"));
            String descConc = m.get("descricao_concorrente") == null ? "" : m.get("descricao_concorrente").toString().trim();
            double fator = m.get("fator_conversao") instanceof Number n ? n.doubleValue() : 1.0;
            boolean pv = Boolean.TRUE.equals(m.get("peso_variavel_permitido"));
            boolean manterRelacoes = m.get("manter_relacoes_anteriores") == null
                    || Boolean.TRUE.equals(m.get("manter_relacoes_anteriores"));

            List<String> targets = BackofficeTabelasController.isMainlandContinente(rawIns)
                    ? BackofficeTabelasController.MAINLAND_CONTINENTE_INSIGNIAS
                    : List.of(rawIns);

            for (String targetIns : targets) {
                if (!manterRelacoes) {
                    jdbc.update(
                            "DELETE FROM artigos_concorrencia WHERE LOWER(TRIM(insignia)) = LOWER(?) AND codigo_artigo = ?",
                            targetIns, cod);
                    if (!ean.isEmpty()) {
                        jdbc.update(
                                "DELETE FROM artigos_ean WHERE LOWER(TRIM(insignia)) = LOWER(?) AND codigo_artigo = ?",
                                targetIns, cod);
                    }
                }
                if (!ean.isEmpty()) {
                    jdbc.update(
                            """
                            INSERT INTO artigos_ean (codigo_artigo, ean, insignia)
                            VALUES (?, ?, ?)
                            ON CONFLICT (codigo_artigo, ean, insignia) DO NOTHING
                            """,
                            cod, ean, targetIns);
                }
                int updated = jdbc.update(
                        """
                        UPDATE artigos_concorrencia
                        SET descricao_artigo_concorrente = COALESCE(NULLIF(?, ''), descricao_artigo_concorrente),
                            ean = COALESCE(NULLIF(?, ''), ean),
                            fator_conversao = ?,
                            peso_variavel_permitido = ?
                        WHERE LOWER(TRIM(insignia)) = LOWER(?)
                          AND codigo_artigo = ?
                          AND (
                              UPPER(TRIM(COALESCE(descricao_artigo_concorrente, ''))) = UPPER(TRIM(?))
                              OR (? <> '' AND TRIM(COALESCE(ean, '')) = ?)
                          )
                        """,
                        descConc, ean, fator, pv, targetIns, cod, descConc, ean, ean);
                if (updated == 0) {
                    jdbc.update(
                            """
                            INSERT INTO artigos_concorrencia (
                                insignia, codigo_artigo, descricao_artigo_concorrente, ean, fator_conversao, peso_variavel_permitido
                            ) VALUES (?, ?, ?, NULLIF(?, ''), ?, ?)
                            ON CONFLICT DO NOTHING
                            """,
                            targetIns, cod, descConc, ean, fator, pv);
                }
            }
            jdbc.update(
                    "UPDATE mapeamentos_manuais SET estado = 'APLICADO', semana_aplicada = ? WHERE id = ?",
                    semanaDestino, id);
            applied++;
        }
        return applied;
    }

    private void syncMainlandContinenteParity() {
        for (String sib : List.of("Cnt Bom Dia", "Cnt Modelo")) {
            jdbc.update(
                    """
                    INSERT INTO artigos_concorrencia (
                        insignia, codigo_artigo, descricao_artigo_concorrente, ean,
                        quantidade_liquida, quantidade_liquida_pd, fator_conversao, peso_variavel_permitido
                    )
                    SELECT ?, c.codigo_artigo, c.descricao_artigo_concorrente, c.ean,
                           c.quantidade_liquida, c.quantidade_liquida_pd, c.fator_conversao, c.peso_variavel_permitido
                    FROM artigos_concorrencia c
                    WHERE c.insignia = 'Continente'
                    ON CONFLICT DO NOTHING
                    """,
                    sib);
            jdbc.update(
                    """
                    INSERT INTO artigos_ean (codigo_artigo, ean, insignia)
                    SELECT e.codigo_artigo, e.ean, ?
                    FROM artigos_ean e
                    WHERE e.insignia = 'Continente'
                    ON CONFLICT (codigo_artigo, ean, insignia) DO NOTHING
                    """,
                    sib);
        }
    }

    private int applyRecolhaManualToConcorrencia(String semanaDestino) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT rm.codigo_artigo,
                       COALESCE(NULLIF(TRIM(cs.descricao_artigo), ''), COALESCE(rm.descricao_fallback, '')) AS descricao,
                       rm.cnt, rm.cnt_madeira, rm.mercadona, rm.lidl, rm.aldi, rm.auchan, rm.intermarche
                FROM recolha_manual rm
                JOIN (
                    SELECT DISTINCT ON (codigo_artigo) codigo_artigo, descricao_artigo
                    FROM cabaz_semanal
                    WHERE semana = ?
                    ORDER BY codigo_artigo, id DESC
                ) cs ON cs.codigo_artigo = rm.codigo_artigo
                """,
                semanaDestino);

        int injected = 0;
        for (Map<String, Object> r : rows) {
            String cod = String.valueOf(r.get("codigo_artigo")).trim();
            String desc = r.get("descricao") == null ? "" : r.get("descricao").toString().trim();
            List<String> targets = new ArrayList<>();
            // Continente continental estritamente separado de Continente Madeira
            if (Boolean.TRUE.equals(r.get("cnt"))) {
                targets.addAll(BackofficeTabelasController.MAINLAND_CONTINENTE_INSIGNIAS);
            }
            if (Boolean.TRUE.equals(r.get("cnt_madeira"))) {
                targets.add("Continente Madeira");
            }
            if (Boolean.TRUE.equals(r.get("mercadona"))) targets.add("Mercadona");
            if (Boolean.TRUE.equals(r.get("lidl"))) targets.add("Lidl");
            if (Boolean.TRUE.equals(r.get("aldi"))) targets.add("Aldi");
            if (Boolean.TRUE.equals(r.get("auchan"))) targets.add("Auchan");
            if (Boolean.TRUE.equals(r.get("intermarche"))) targets.add("Intermarché");

            for (String ins : targets) {
                injected += jdbc.update(
                        """
                        INSERT INTO artigos_concorrencia (insignia, codigo_artigo, descricao_artigo_concorrente)
                        SELECT v.ins, v.cod, v.dsc
                        FROM (VALUES (?, ?, ?)) AS v(ins, cod, dsc)
                        WHERE NOT EXISTS (
                            SELECT 1 FROM artigos_concorrencia ac
                            WHERE LOWER(TRIM(ac.insignia)) = LOWER(TRIM(v.ins))
                              AND ac.codigo_artigo = v.cod
                        )
                        ON CONFLICT DO NOTHING
                        """,
                        ins, cod, desc);
            }
        }
        return injected;
    }

    private int updatePriceHistoryFromWeek(String semanaBase) {
        try {
            return jdbc.update(
                    """
                    WITH agg AS (
                        SELECT cr.codigo_artigo,
                               li.insignia,
                               ROUND(AVG(cr.preco_regular)::numeric, 2) AS avg_reg,
                               ROUND(COALESCE(AVG(NULLIF(cr.preco_promocao, 0)), AVG(cr.preco_regular))::numeric, 2) AS avg_promo
                        FROM cabaz_recolha cr
                        JOIN lojas_insignias li ON li.id = cr.loja_insignia_id
                        WHERE cr.semana = ?
                          AND cr.preco_regular IS NOT NULL
                          AND cr.preco_regular > 0
                        GROUP BY cr.codigo_artigo, li.insignia
                    )
                    INSERT INTO precos_historicos_base (
                        codigo_artigo, insignia, preco_medio_prateleira, historico_reg, historico_promo, data_atualizacao
                    )
                    SELECT a.codigo_artigo,
                           a.insignia,
                           a.avg_reg,
                           '[' || a.avg_reg::text || ']',
                           '[' || a.avg_promo::text || ']',
                           NOW()
                    FROM agg a
                    ON CONFLICT (codigo_artigo, insignia) DO UPDATE SET
                        preco_medio_prateleira = EXCLUDED.preco_medio_prateleira,
                        data_atualizacao = NOW()
                    """,
                    semanaBase);
        } catch (Exception e) {
            return 0;
        }
    }

    private boolean tableExists(String tableName) {
        List<String> reg = jdbc.queryForList("SELECT to_regclass(?)::text", String.class, "public." + tableName);
        return !reg.isEmpty() && reg.get(0) != null && !reg.get(0).isBlank();
    }

    private String resolveLatestWeek() {
        List<String> sems = jdbc.queryForList(
                "SELECT MAX(semana) FROM cabaz_semanal WHERE semana IS NOT NULL AND TRIM(semana) <> ''",
                String.class);
        return sems.isEmpty() || sems.get(0) == null ? "" : sems.get(0).trim();
    }

    static String computeProximaSemana(String semanaAtual) {
        return BackofficeArtigosNovosController.computeProximaSemana(semanaAtual);
    }

    private long countLong(String sql, Object... args) {
        Long val = args.length == 0
                ? jdbc.queryForObject(sql, Long.class)
                : jdbc.queryForObject(sql, Long.class, args);
        return val == null ? 0L : val;
    }

    private ResponseEntity<?> forbidden(String msg) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", msg));
    }
}
