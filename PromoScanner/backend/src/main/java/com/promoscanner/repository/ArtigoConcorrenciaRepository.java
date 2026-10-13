package com.promoscanner.repository;

import com.promoscanner.model.ArtigoConcorrencia;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface ArtigoConcorrenciaRepository extends JpaRepository<ArtigoConcorrencia, Long> {
    Optional<ArtigoConcorrencia> findByInsigniaAndCodigoArtigo(String insignia, String codigoArtigo);
}
