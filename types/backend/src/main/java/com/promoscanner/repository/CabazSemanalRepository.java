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

    @Query("SELECT DISTINCT c.semana FROM CabazSemanal c ORDER BY c.semana DESC")
    List<String> findDistinctSemanas();

    @Query("SELECT DISTINCT c.insignia, c.loja FROM CabazSemanal c WHERE c.semana = :semana ORDER BY c.insignia, c.loja")
    List<Object[]> findDistinctInsigniasAndLojasBySemana(@Param("semana") String semana);

    @Query("SELECT c FROM CabazSemanal c WHERE c.semana = :semana AND c.insignia = :insignia AND c.loja = :loja " +
           "AND (:recolhido IS NULL OR c.recolhido = :recolhido) " +
           "AND (:query IS NULL OR :query = '' OR LOWER(c.descricaoSubCategoria) LIKE LOWER(CONCAT('%', :query, '%')) " +
           "OR LOWER(c.descricaoCategoria) LIKE LOWER(CONCAT('%', :query, '%')) " +
           "OR LOWER(c.descricaoFamilia) LIKE LOWER(CONCAT('%', :query, '%')))")
    Page<CabazSemanal> searchArticles(
        @Param("semana") String semana,
        @Param("insignia") String insignia,
        @Param("loja") String loja,
        @Param("recolhido") Boolean recolhido,
        @Param("query") String query,
        Pageable pageable
    );

    @Query("SELECT COUNT(c) FROM CabazSemanal c WHERE c.semana = :semana AND c.insignia = :insignia AND c.loja = :loja")
    long countBySemanaAndInsigniaAndLoja(@Param("semana") String semana, @Param("insignia") String insignia, @Param("loja") String loja);

    @Query("SELECT COUNT(c) FROM CabazSemanal c WHERE c.semana = :semana AND c.insignia = :insignia AND c.loja = :loja AND c.recolhido = true")
    long countRecolhidosBySemanaAndInsigniaAndLoja(@Param("semana") String semana, @Param("insignia") String insignia, @Param("loja") String loja);

    @Query("SELECT COUNT(DISTINCT c.descricaoArtigo) FROM CabazSemanal c WHERE c.semana = :semana")
    long countBySemana(@Param("semana") String semana);

    @Query("SELECT COUNT(DISTINCT c.descricaoArtigo) FROM CabazSemanal c WHERE c.semana = :semana AND c.recolhido = true")
    long countRecolhidosBySemana(@Param("semana") String semana);

    @Query("SELECT c FROM CabazSemanal c WHERE c.ean = :ean ORDER BY c.id DESC")
    List<CabazSemanal> findByEan(@Param("ean") String ean);

    @Query(value = "SELECT EXTRACT(ISODOW FROM data_recolha) as dow, COUNT(*) as cnt " +
                   "FROM cabaz_semanal " +
                   "WHERE semana = :semana AND recolhido = true AND data_recolha IS NOT NULL " +
                   "GROUP BY EXTRACT(ISODOW FROM data_recolha)", nativeQuery = true)
    List<Object[]> findDailyCollectionStatsBySemana(@Param("semana") String semana);

    List<CabazSemanal> findByDescricaoAreaContainingIgnoreCase(String descricaoArea);
    List<CabazSemanal> findByDescricaoCategoriaContainingIgnoreCase(String descricaoCategoria);
    List<CabazSemanal> findByNomeCategoryManagerIgnoreCase(String nomeCategoryManager);
}