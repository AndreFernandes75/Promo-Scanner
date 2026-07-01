package com.promoscanner.repository;

import com.promoscanner.model.ArtigoConcorrencia;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface ArtigoConcorrenciaRepository extends JpaRepository<ArtigoConcorrencia, Long> {
}
