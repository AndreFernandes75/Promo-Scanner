package com.promoscanner.repository;

import com.promoscanner.model.CabazRecolha;
import com.promoscanner.model.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CabazRecolhaRepository extends JpaRepository<CabazRecolha, Long> {
    List<CabazRecolha> findByUserAndSemanaAndLojaInsigniaId(User user, String semana, Long lojaInsigniaId);
    
    Optional<CabazRecolha> findByUserAndSemanaAndLojaInsigniaIdAndCodigoArtigo(
            User user, String semana, Long lojaInsigniaId, String codigoArtigo);

    Optional<CabazRecolha> findByUserAndSemanaAndLojaInsigniaIdAndCabazSemanalId(
            User user, String semana, Long lojaInsigniaId, Long cabazSemanalId);
            
    long countByUserAndSemana(User user, String semana);
    
    long countByUserAndSemanaAndLojaInsigniaId(User user, String semana, Long lojaInsigniaId);

    @Query("SELECT COUNT(r) FROM CabazRecolha r WHERE r.user.id = :userId AND r.semana = :semana AND r.lojaInsigniaId = :lojaInsigniaId " +
           "AND EXISTS (SELECT 1 FROM CabazSemanal cs WHERE cs.id = r.cabazSemanalId AND cs.semana = r.semana AND cs.numeroCabaz = :numeroCabaz)")
    long countByUserAndSemanaAndLojaInsigniaIdAndNumeroCabaz(
            @Param("userId") Long userId, 
            @Param("semana") String semana, 
            @Param("lojaInsigniaId") Long lojaInsigniaId, 
            @Param("numeroCabaz") String numeroCabaz);

    @org.springframework.transaction.annotation.Transactional
    void deleteByUserAndSemanaAndLojaInsigniaId(User user, String semana, Long lojaInsigniaId);

    @org.springframework.transaction.annotation.Transactional
    @org.springframework.data.jpa.repository.Modifying
    @Query("DELETE FROM CabazRecolha r WHERE r.user.id = :userId AND r.semana = :semana AND r.lojaInsigniaId = :lojaInsigniaId " +
           "AND EXISTS (SELECT 1 FROM CabazSemanal cs WHERE cs.id = r.cabazSemanalId AND cs.semana = r.semana AND cs.numeroCabaz = :numeroCabaz)")
    void deleteByUserAndSemanaAndLojaInsigniaIdAndNumeroCabaz(
            @Param("userId") Long userId, 
            @Param("semana") String semana, 
            @Param("lojaInsigniaId") Long lojaInsigniaId, 
            @Param("numeroCabaz") String numeroCabaz);

    @Query(value = "SELECT EXTRACT(ISODOW FROM data_recolha) as dow, COUNT(*) as cnt " +
                   "FROM cabaz_recolha " +
                   "WHERE semana = :semana AND user_id = :userId AND data_recolha IS NOT NULL " +
                   "GROUP BY EXTRACT(ISODOW FROM data_recolha)", nativeQuery = true)
    List<Object[]> findDailyCollectionStatsBySemanaAndUser(@Param("semana") String semana, @Param("userId") Long userId);

    @Query(value = "SELECT li.insignia, li.loja, c.numero_cabaz, c.descricao_cabaz, " +
                   "       COUNT(r.id) as recolhidos, " +
                   "       (SELECT COUNT(cs.id) FROM cabaz_semanal cs WHERE cs.semana = :semana AND cs.numero_cabaz = c.numero_cabaz) as total " +
                   "FROM cabaz_recolha r " +
                   "JOIN lojas_insignias li ON r.loja_insignia_id = li.id " +
                   "JOIN cabaz_semanal c ON r.cabaz_semanal_id = c.id " +
                   "WHERE r.user_id = :userId AND r.semana = :semana " +
                   "GROUP BY li.insignia, li.loja, c.numero_cabaz, c.descricao_cabaz", nativeQuery = true)
    List<Object[]> getStoreProgressStats(@Param("semana") String semana, @Param("userId") Long userId);
}
