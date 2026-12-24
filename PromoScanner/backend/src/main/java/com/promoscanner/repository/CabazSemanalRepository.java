package com.promoscanner.repository;

import com.promoscanner.model.CabazSemanal;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface CabazSemanalRepository extends JpaRepository<CabazSemanal, Long> {

    @Query("SELECT DISTINCT c.semana FROM CabazSemanal c ORDER BY c.semana ASC")
    List<String> findDistinctSemanas();

    @Query(value = "SELECT c.id, c.semana, c.nome_director, c.nome_category_manager, " +
                   "       c.codigo_area, c.descricao_area, c.codigo_divisao, c.descricao_divisao, " +
                   "       c.codigo_familia, c.descricao_familia, c.codigo_categoria, c.descricao_categoria, " +
                   "       c.codigo_sub_categoria, c.descricao_sub_categoria, c.codigo_artigo, c.descricao_artigo, " +
                   "       c.umv as umv_pingo_doce, c.tipo_marca as tipo_marca_pingo_doce, " +
                   "       ac.descricao_artigo_concorrente, " +
                   "       r.preco_regular, r.preco_promocao, r.tem_promocao, " +
                   "       COALESCE(NULLIF(r.tipo_marca, ''), NULLIF(c.tipo_marca, '')) as tipo_marca, " +
                   "       COALESCE(NULLIF(r.umv, ''), NULLIF(c.umv, '')) as umv, " +
                   "       COALESCE(NULLIF(r.conteudo_liquido, ''), NULLIF(ac.quantidade_liquida, ''), NULLIF(c.quantidade_liquida, '')) as conteudo_liquido, " +
                   "       r.observacoes, r.data_recolha, r.dia_recolha, " +
                   "       COALESCE(r.recolhido, false) as recolhido, " +
                   "       c.numero_cabaz, c.descricao_cabaz, " +
                   "       r.peso_variavel, r.cabaz_semanal_id, " +
                   "       phb.preco_medio_prateleira, phb.historico_reg, phb.historico_promo, " +
                   "       r.sem_etiqueta, r.preco_convertido, r.preco_promo_convertido, " +
                   "       CASE WHEN c.descricao_divisao = 'PADARIA/PASTELARIA' OR c.descricao_familia ILIKE '%PADARIA%' THEN true ELSE COALESCE(ac.peso_variavel_permitido, false) END as peso_variavel_permitido, " +
                   "       COALESCE(NULLIF(r.pack, ''), 'UN') as pack, " +
                   "       ac.alternativas_concorrente, " +
                   "       ae_agg.eans_concorrente " +
                   "FROM cabaz_semanal c " +
                   "LEFT JOIN LATERAL (" +
                   "    SELECT STRING_AGG(DISTINCT TRIM(ac0.descricao_artigo_concorrente), ' / ') FILTER (WHERE ac0.descricao_artigo_concorrente IS NOT NULL AND TRIM(ac0.descricao_artigo_concorrente) <> '') AS descricao_artigo_concorrente, " +
                   "           MAX(NULLIF(TRIM(ac0.quantidade_liquida), '')) AS quantidade_liquida, " +
                   "           BOOL_OR(COALESCE(ac0.peso_variavel_permitido, false)) AS peso_variavel_permitido, " +
                   "           COALESCE(CAST(jsonb_agg(jsonb_build_object('id', ac0.id, 'ean', COALESCE(TRIM(ac0.ean), ''), 'descricao', COALESCE(TRIM(ac0.descricao_artigo_concorrente), ''), 'quantidadeLiquida', COALESCE(TRIM(ac0.quantidade_liquida), ''), 'fatorConversao', ac0.fator_conversao)) FILTER (WHERE (ac0.descricao_artigo_concorrente IS NOT NULL AND TRIM(ac0.descricao_artigo_concorrente) <> '') OR (ac0.ean IS NOT NULL AND TRIM(ac0.ean) <> '')) AS text), '[]') AS alternativas_concorrente " +
                   "    FROM artigos_concorrencia ac0 " +
                   "    WHERE ac0.codigo_artigo = c.codigo_artigo AND LOWER(TRIM(ac0.insignia)) = LOWER(TRIM(:insignia)) " +
                   ") ac ON TRUE " +
                   "LEFT JOIN LATERAL (" +
                   "    SELECT STRING_AGG(DISTINCT TRIM(ae0.ean), ',') FILTER (WHERE ae0.ean IS NOT NULL AND TRIM(ae0.ean) <> '') AS eans_concorrente " +
                   "    FROM artigos_ean ae0 " +
                   "    WHERE ae0.codigo_artigo = c.codigo_artigo " +
                   "      AND (LOWER(TRIM(ae0.insignia)) = LOWER(TRIM(:insignia)) OR (LOWER(TRIM(:insignia)) IN ('continente', 'cnt bom dia', 'cnt modelo') AND LOWER(TRIM(ae0.insignia)) IN ('continente', 'cnt bom dia', 'cnt modelo'))) " +
                   ") ae_agg ON TRUE " +
                   "LEFT JOIN cabaz_recolha r ON c.id = r.cabaz_semanal_id " +
                   "                         AND r.user_id = :userId " +
                   "                         AND r.semana = :semana " +
                   "                         AND r.loja_insignia_id = :lojaInsigniaId " +
                   "LEFT JOIN precos_historicos_base phb ON c.codigo_artigo = phb.codigo_artigo " +
                   "                                 AND LOWER(TRIM(phb.insignia)) = LOWER(TRIM(:insignia)) " +
                   "WHERE c.semana = :semana " +
                   "  AND (:numeroCabaz IS NULL OR :numeroCabaz = '' OR :numeroCabaz = 'null' OR c.numero_cabaz = :numeroCabaz) " +
                   "  AND (:codigoArtigo IS NULL OR :codigoArtigo = '' OR c.codigo_artigo = :codigoArtigo) " +
                   "  AND (:query IS NULL OR :query = '' " +
                   "  OR LOWER(c.descricao_sub_categoria) LIKE LOWER(CONCAT('%', :query, '%')) " +
                   "  OR LOWER(c.descricao_categoria) LIKE LOWER(CONCAT('%', :query, '%')) " +
                   "  OR LOWER(c.descricao_familia) LIKE LOWER(CONCAT('%', :query, '%')) " +
                   "  OR LOWER(c.descricao_artigo) LIKE LOWER(CONCAT('%', :query, '%')) " +
                   "  OR LOWER(COALESCE(ac.descricao_artigo_concorrente, '')) LIKE LOWER(CONCAT('%', :query, '%')) " +
                   "  OR COALESCE(ae_agg.eans_concorrente, '') LIKE CONCAT('%', :query, '%')) " +
                   "  AND (:recolhido IS NULL OR COALESCE(r.recolhido, false) = :recolhido) " +
                   "  AND ((COALESCE(c.descricao_sub_categoria, '') NOT IN ('CRIADO_APP', 'Artigos Criados') AND COALESCE(c.descricao_area, '') != 'Outros') OR r.id IS NOT NULL)",
           countQuery = "SELECT COUNT(c.id) " +
                        "FROM cabaz_semanal c " +
                        "LEFT JOIN cabaz_recolha r ON c.id = r.cabaz_semanal_id " +
                        "                         AND r.user_id = :userId " +
                        "                         AND r.semana = :semana " +
                        "                         AND r.loja_insignia_id = :lojaInsigniaId " +
                   "LEFT JOIN precos_historicos_base phb ON c.codigo_artigo = phb.codigo_artigo " +
                   "                                 AND LOWER(TRIM(phb.insignia)) = LOWER(TRIM(:insignia)) " +
                        "WHERE c.semana = :semana " +
                        "  AND (:numeroCabaz IS NULL OR :numeroCabaz = '' OR :numeroCabaz = 'null' OR c.numero_cabaz = :numeroCabaz) " +
                        "  AND (:codigoArtigo IS NULL OR :codigoArtigo = '' OR c.codigo_artigo = :codigoArtigo) " +
                        "  AND (:recolhido IS NULL OR COALESCE(r.recolhido, false) = :recolhido) " +
                        "  AND ((COALESCE(c.descricao_sub_categoria, '') NOT IN ('CRIADO_APP', 'Artigos Criados') AND COALESCE(c.descricao_area, '') != 'Outros') OR r.id IS NOT NULL)",
           nativeQuery = true)
    Page<Object[]> searchUniqueArticles(
        @Param("semana") String semana,
        @Param("insignia") String insignia,
        @Param("lojaInsigniaId") Long lojaInsigniaId,
        @Param("userId") Long userId,
        @Param("recolhido") Boolean recolhido,
        @Param("query") String query,
        @Param("numeroCabaz") String numeroCabaz,
        @Param("codigoArtigo") String codigoArtigo,
        Pageable pageable
    );

    @Query(value = "SELECT c.id, c.semana, c.nome_director, c.nome_category_manager, " +
                   "       c.codigo_area, c.descricao_area, c.codigo_divisao, c.descricao_divisao, " +
                   "       c.codigo_familia, c.descricao_familia, c.codigo_categoria, c.descricao_categoria, " +
                   "       c.codigo_sub_categoria, c.descricao_sub_categoria, c.codigo_artigo, c.descricao_artigo, " +
                   "       c.umv as umv_pingo_doce, c.tipo_marca as tipo_marca_pingo_doce, " +
                   "       ac.descricao_artigo_concorrente, " +
                   "       r.preco_regular, r.preco_promocao, r.tem_promocao, " +
                   "       COALESCE(NULLIF(r.tipo_marca, ''), NULLIF(c.tipo_marca, '')) as tipo_marca, " +
                   "       COALESCE(NULLIF(r.umv, ''), NULLIF(c.umv, '')) as umv, " +
                   "       COALESCE(NULLIF(r.conteudo_liquido, ''), NULLIF(ac.quantidade_liquida, ''), NULLIF(c.quantidade_liquida, '')) as conteudo_liquido, " +
                   "       r.observacoes, r.data_recolha, r.dia_recolha, " +
                   "       COALESCE(r.recolhido, false) as recolhido, " +
                   "       c.numero_cabaz, c.descricao_cabaz, " +
                   "       r.peso_variavel, r.cabaz_semanal_id, " +
                   "       phb.preco_medio_prateleira, phb.historico_reg, phb.historico_promo, " +
                   "       r.sem_etiqueta, r.preco_convertido, r.preco_promo_convertido, " +
                   "       CASE WHEN c.descricao_divisao = 'PADARIA/PASTELARIA' OR c.descricao_familia ILIKE '%PADARIA%' THEN true ELSE COALESCE(ac.peso_variavel_permitido, false) END as peso_variavel_permitido, " +
                   "       COALESCE(NULLIF(r.pack, ''), 'UN') as pack, " +
                   "       ac.alternativas_concorrente, " +
                   "       ae_agg.eans_concorrente " +
                   "FROM cabaz_semanal c " +
                   "LEFT JOIN LATERAL (" +
                   "    SELECT STRING_AGG(DISTINCT TRIM(ac0.descricao_artigo_concorrente), ' / ') FILTER (WHERE ac0.descricao_artigo_concorrente IS NOT NULL AND TRIM(ac0.descricao_artigo_concorrente) <> '') AS descricao_artigo_concorrente, " +
                   "           MAX(NULLIF(TRIM(ac0.quantidade_liquida), '')) AS quantidade_liquida, " +
                   "           BOOL_OR(COALESCE(ac0.peso_variavel_permitido, false)) AS peso_variavel_permitido, " +
                   "           COALESCE(CAST(jsonb_agg(jsonb_build_object('id', ac0.id, 'ean', COALESCE(TRIM(ac0.ean), ''), 'descricao', COALESCE(TRIM(ac0.descricao_artigo_concorrente), ''), 'quantidadeLiquida', COALESCE(TRIM(ac0.quantidade_liquida), ''), 'fatorConversao', ac0.fator_conversao)) FILTER (WHERE (ac0.descricao_artigo_concorrente IS NOT NULL AND TRIM(ac0.descricao_artigo_concorrente) <> '') OR (ac0.ean IS NOT NULL AND TRIM(ac0.ean) <> '')) AS text), '[]') AS alternativas_concorrente " +
                   "    FROM artigos_concorrencia ac0 " +
                   "    WHERE ac0.codigo_artigo = c.codigo_artigo AND LOWER(TRIM(ac0.insignia)) = LOWER(TRIM(:insignia)) " +
                   ") ac ON TRUE " +
                   "LEFT JOIN LATERAL (" +
                   "    SELECT STRING_AGG(DISTINCT TRIM(ae0.ean), ',') FILTER (WHERE ae0.ean IS NOT NULL AND TRIM(ae0.ean) <> '') AS eans_concorrente " +
                   "    FROM artigos_ean ae0 " +
                   "    WHERE ae0.codigo_artigo = c.codigo_artigo " +
                   "      AND (LOWER(TRIM(ae0.insignia)) = LOWER(TRIM(:insignia)) OR (LOWER(TRIM(:insignia)) IN ('continente', 'cnt bom dia', 'cnt modelo') AND LOWER(TRIM(ae0.insignia)) IN ('continente', 'cnt bom dia', 'cnt modelo'))) " +
                   ") ae_agg ON TRUE " +
                   "LEFT JOIN cabaz_recolha r ON c.id = r.cabaz_semanal_id " +
                   "                         AND r.user_id = :userId " +
                   "                         AND r.semana = :semana " +
                   "                         AND r.loja_insignia_id = :lojaInsigniaId " +
                   "LEFT JOIN precos_historicos_base phb ON c.codigo_artigo = phb.codigo_artigo " +
                   "                                 AND LOWER(TRIM(phb.insignia)) = LOWER(TRIM(:insignia)) " +
                   "WHERE c.semana = :semana " +
                   "  AND (:numeroCabaz IS NULL OR :numeroCabaz = '' OR :numeroCabaz = 'null' OR c.numero_cabaz = :numeroCabaz) " +
                   "  AND (:codigoArtigo IS NULL OR :codigoArtigo = '' OR c.codigo_artigo = :codigoArtigo) " +
                   "  AND (:recolhido IS NULL OR COALESCE(r.recolhido, false) = :recolhido) " +
                   "  AND ((COALESCE(c.descricao_sub_categoria, '') NOT IN ('CRIADO_APP', 'Artigos Criados') AND COALESCE(c.descricao_area, '') != 'Outros') OR r.id IS NOT NULL)",
           countQuery = "SELECT COUNT(c.id) " +
                        "FROM cabaz_semanal c " +
                        "LEFT JOIN cabaz_recolha r ON c.id = r.cabaz_semanal_id " +
                        "                         AND r.user_id = :userId " +
                        "                         AND r.semana = :semana " +
                        "                         AND r.loja_insignia_id = :lojaInsigniaId " +
                   "LEFT JOIN precos_historicos_base phb ON c.codigo_artigo = phb.codigo_artigo " +
                   "                                 AND LOWER(TRIM(phb.insignia)) = LOWER(TRIM(:insignia)) " +
                        "WHERE c.semana = :semana " +
                        "  AND (:numeroCabaz IS NULL OR :numeroCabaz = '' OR :numeroCabaz = 'null' OR c.numero_cabaz = :numeroCabaz) " +
                        "  AND (:codigoArtigo IS NULL OR :codigoArtigo = '' OR c.codigo_artigo = :codigoArtigo) " +
                        "  AND (:recolhido IS NULL OR COALESCE(r.recolhido, false) = :recolhido) " +
                        "  AND ((COALESCE(c.descricao_sub_categoria, '') NOT IN ('CRIADO_APP', 'Artigos Criados') AND COALESCE(c.descricao_area, '') != 'Outros') OR r.id IS NOT NULL)",
           nativeQuery = true)
    Page<Object[]> getArticlesWithoutQuery(
        @Param("semana") String semana,
        @Param("insignia") String insignia,
        @Param("lojaInsigniaId") Long lojaInsigniaId,
        @Param("userId") Long userId,
        @Param("recolhido") Boolean recolhido,
        @Param("numeroCabaz") String numeroCabaz,
        @Param("codigoArtigo") String codigoArtigo,
        Pageable pageable
    );

    @Query("SELECT COUNT(c) FROM CabazSemanal c WHERE c.semana = :semana AND c.numeroCabaz = :numeroCabaz AND (COALESCE(c.descricaoSubCategoria, '') NOT IN ('CRIADO_APP', 'Artigos Criados') AND COALESCE(c.descricaoArea, '') != 'Outros')")
    long countBySemana(@Param("semana") String semana, @Param("numeroCabaz") String numeroCabaz);

    @Query("SELECT COUNT(c) FROM CabazSemanal c WHERE c.semana = :semana AND c.numeroCabaz = :numeroCabaz AND (COALESCE(c.descricaoSubCategoria, '') NOT IN ('CRIADO_APP', 'Artigos Criados') AND COALESCE(c.descricaoArea, '') != 'Outros')")
    long countUniqueArticlesBySemanaAndNumeroCabaz(@Param("semana") String semana, @Param("numeroCabaz") String numeroCabaz);

    @Query("SELECT COUNT(c) FROM CabazSemanal c WHERE c.semana = :semana AND (COALESCE(c.descricaoSubCategoria, '') NOT IN ('CRIADO_APP', 'Artigos Criados') AND COALESCE(c.descricaoArea, '') != 'Outros')")
    long countUniqueArticlesBySemana(@Param("semana") String semana);

    @Query("SELECT DISTINCT c.numeroCabaz, c.descricaoCabaz FROM CabazSemanal c WHERE c.semana = :semana ORDER BY c.descricaoCabaz ASC")
    List<Object[]> findDistinctBasketsBySemana(@Param("semana") String semana);

    @Query("SELECT c FROM CabazSemanal c WHERE c.codigoArtigo = :codigoArtigo ORDER BY c.id DESC")
    List<CabazSemanal> findByCodigoArtigo(@Param("codigoArtigo") String codigoArtigo);

    List<CabazSemanal> findBySemanaAndCodigoArtigo(String semana, String codigoArtigo);

    List<CabazSemanal> findBySemanaAndNumeroCabazAndCodigoArtigo(String semana, String numeroCabaz, String codigoArtigo);

    List<CabazSemanal> findByDescricaoAreaContainingIgnoreCase(String descricaoArea);
    List<CabazSemanal> findByDescricaoCategoriaContainingIgnoreCase(String descricaoCategoria);
    List<CabazSemanal> findByNomeCategoryManagerIgnoreCase(String nomeCategoryManager);
}