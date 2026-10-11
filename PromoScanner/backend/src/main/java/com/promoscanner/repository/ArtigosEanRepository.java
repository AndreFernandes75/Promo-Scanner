package com.promoscanner.repository;

import com.promoscanner.model.ArtigosEan;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface ArtigosEanRepository extends JpaRepository<ArtigosEan, Long> {
    Optional<ArtigosEan> findFirstByEan(String ean);
    Optional<ArtigosEan> findFirstByCodigoArtigo(String codigoArtigo);
    Optional<ArtigosEan> findByCodigoArtigoAndEanAndInsignia(String codigoArtigo, String ean, String insignia);
}
