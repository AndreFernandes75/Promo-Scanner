package com.promoscanner.repository;

import com.promoscanner.model.ArtigoCriadoApp;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ArtigoCriadoAppRepository extends JpaRepository<ArtigoCriadoApp, Long> {
    List<ArtigoCriadoApp> findBySemanaOrderByDataCriacaoDesc(String semana);
    List<ArtigoCriadoApp> findByEan(String ean);
    List<ArtigoCriadoApp> findByValidadoFalseOrderByDataCriacaoDesc();
}
