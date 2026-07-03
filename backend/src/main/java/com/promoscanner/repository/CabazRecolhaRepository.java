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
            
    long countByUserAndSemana(User user, String semana);
    
    long countByUserAndSemanaAndLojaInsigniaId(User user, String semana, Long lojaInsigniaId);

    @org.springframework.transaction.annotation.Transactional
    void deleteByUserAndSemanaAndLojaInsigniaId(User user, String semana, Long lojaInsigniaId);

    @Query(value = "SELECT EXTRACT(ISODOW FROM data_recolha) as dow, COUNT(*) as cnt " +
                   "FROM cabaz_recolha " +
                   "WHERE semana = :semana AND user_id = :userId AND data_recolha IS NOT NULL " +
                   "GROUP BY EXTRACT(ISODOW FROM data_recolha)", nativeQuery = true)
    List<Object[]> findDailyCollectionStatsBySemanaAndUser(@Param("semana") String semana, @Param("userId") Long userId);
}
