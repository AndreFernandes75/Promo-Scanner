package com.promoscanner.repository;

import com.promoscanner.model.ArtigoConcorrencia;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Repository
public interface ArtigoConcorrenciaRepository extends JpaRepository<ArtigoConcorrencia, Long> {

    @Query("SELECT a FROM ArtigoConcorrencia a WHERE a.insignia = :insignia AND a.codigoArtigo = :codigoArtigo ORDER BY a.id DESC")
    List<ArtigoConcorrencia> findAllByInsigniaAndCodigoArtigo(@Param("insignia") String insignia, @Param("codigoArtigo") String codigoArtigo);

    @Query("SELECT a FROM ArtigoConcorrencia a WHERE LOWER(TRIM(a.insignia)) = LOWER(TRIM(:insignia)) AND TRIM(a.codigoArtigo) = TRIM(:codigoArtigo) ORDER BY a.id DESC")
    List<ArtigoConcorrencia> findAllByInsigniaIgnoreCaseAndCodigoArtigo(@Param("insignia") String insignia, @Param("codigoArtigo") String codigoArtigo);

    default Optional<ArtigoConcorrencia> findByInsigniaAndCodigoArtigo(String insignia, String codigoArtigo) {
        return mergeMultiRelations(findAllByInsigniaAndCodigoArtigo(insignia, codigoArtigo));
    }

    default Optional<ArtigoConcorrencia> findByInsigniaIgnoreCaseAndCodigoArtigo(String insignia, String codigoArtigo) {
        return mergeMultiRelations(findAllByInsigniaIgnoreCaseAndCodigoArtigo(insignia, codigoArtigo));
    }

    default Optional<ArtigoConcorrencia> findByInsigniaIgnoreCaseAndCodigoArtigoPreferringEan(String insignia, String codigoArtigo, String ean) {
        List<ArtigoConcorrencia> list = findAllByInsigniaIgnoreCaseAndCodigoArtigo(insignia, codigoArtigo);
        if (list == null || list.isEmpty()) return Optional.empty();
        if (ean != null && !ean.trim().isEmpty()) {
            String rawTarget = ean.trim();
            String cleanTarget = rawTarget.replaceFirst("^0+", "");
            for (ArtigoConcorrencia candidate : list) {
                if (candidate.getEan() != null && !candidate.getEan().trim().isEmpty()) {
                    String rawCand = candidate.getEan().trim();
                    String cleanCand = rawCand.replaceFirst("^0+", "");
                    if (rawCand.equals(rawTarget) || (!cleanCand.isEmpty() && cleanCand.equals(cleanTarget))) {
                        return Optional.of(candidate);
                    }
                }
            }
        }
        return mergeMultiRelations(list);
    }

    private static Optional<ArtigoConcorrencia> mergeMultiRelations(List<ArtigoConcorrencia> list) {
        if (list == null || list.isEmpty()) return Optional.empty();
        if (list.size() == 1) return Optional.of(list.get(0));
        ArtigoConcorrencia primary = list.get(0);
        ArtigoConcorrencia copy = new ArtigoConcorrencia();
        copy.setId(primary.getId());
        copy.setInsignia(primary.getInsignia());
        copy.setCodigoArtigo(primary.getCodigoArtigo());
        copy.setEan(primary.getEan());
        copy.setQuantidadeLiquida(primary.getQuantidadeLiquida());
        copy.setQuantidadeLiquidaPd(primary.getQuantidadeLiquidaPd());
        copy.setFatorConversao(primary.getFatorConversao());
        copy.setPesoVariavelPermitido(list.stream().anyMatch(ArtigoConcorrencia::getPesoVariavelPermitido));
        String combinedDesc = list.stream()
                .map(ArtigoConcorrencia::getDescricaoArtigoConcorrente)
                .filter(d -> d != null && !d.trim().isEmpty())
                .map(String::trim)
                .distinct()
                .collect(Collectors.joining(" / "));
        copy.setDescricaoArtigoConcorrente(combinedDesc);
        return Optional.of(copy);
    }
}
