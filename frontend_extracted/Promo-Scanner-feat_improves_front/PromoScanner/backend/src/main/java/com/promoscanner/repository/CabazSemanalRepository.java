package com.promoscanner.repository;

import com.promoscanner.model.CabazSemanal;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface CabazSemanalRepository extends JpaRepository<CabazSemanal, Long> {
    List<CabazSemanal> findAllBy();
}