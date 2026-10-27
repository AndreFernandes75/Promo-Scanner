package com.promoscanner.repository;

import com.promoscanner.model.ArtigoConcorrencia;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface ArtigoConcorrenciaRepository extends JpaRepository<ArtigoConcorrencia, Long> {
    Optional<ArtigoConcorrencia> findByInsigniaAndCodigoArtigo(String insignia, String codigoArtigo);

    @org.springframework.data.jpa.repository.Query("SELECT a FROM ArtigoConcorrencia a WHERE LOWER(TRIM(a.insignia)) = LOWER(TRIM(:insignia)) AND TRIM(a.codigoArtigo) = TRIM(:codigoArtigo)")
    Optional<ArtigoConcorrencia> findByInsigniaIgnoreCaseAndCodigoArtigo(@org.springframework.data.repository.query.Param("insignia") String insignia, @org.springframework.data.repository.query.Param("codigoArtigo") String codigoArtigo);
}
