package com.promoscanner.service;

import com.promoscanner.model.ArtigosEan;
import com.promoscanner.repository.ArtigosEanRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class EanMappingService {

    @Autowired
    private ArtigosEanRepository repository;

    // Fast in-memory lookup cache to prevent N+1 queries during downloads
    private final Map<String, String> eanToArtigo = new ConcurrentHashMap<>();
    private final Map<String, String> artigoToEan = new ConcurrentHashMap<>();
    private final Map<String, String> artigoInsigniaToEan = new ConcurrentHashMap<>();
    private volatile boolean initialized = false;

    private void ensureInitialized() {
        if (!initialized) {
            synchronized (this) {
                if (!initialized) {
                    try {
                        List<ArtigosEan> all = repository.findAll();
                        for (ArtigosEan entry : all) {
                            String normEan = digitsOnly(entry.getEan());
                            String normArt = digitsOnly(entry.getCodigoArtigo());
                            String normIns = normalizeInsignia(entry.getInsignia());
                            if (!normEan.isEmpty() && !normArt.isEmpty()) {
                                eanToArtigo.put(normEan, normArt);
                                if ("geral".equals(normIns) || !artigoToEan.containsKey(normArt)) {
                                    artigoToEan.put(normArt, normEan);
                                }
                                if (!normIns.isEmpty()) {
                                    artigoInsigniaToEan.put(normArt + "#" + normIns, normEan);
                                }
                            }
                        }
                        initialized = true;
                    } catch (Exception e) {
                        System.err.println("Error initializing EAN mapping cache: " + e.getMessage());
                    }
                }
            }
        }
    }

    public void reloadCache() {
        synchronized (this) {
            eanToArtigo.clear();
            artigoToEan.clear();
            artigoInsigniaToEan.clear();
            initialized = false;
            ensureInitialized();
        }
    }

    public Optional<String> mapEanToArtigo(String rawEan) {
        ensureInitialized();
        String normalizedEan = digitsOnly(rawEan);
        if (normalizedEan.isEmpty()) {
            return Optional.empty();
        }

        String mapped = eanToArtigo.get(normalizedEan);
        if (mapped == null && normalizedEan.startsWith("0")) {
            mapped = eanToArtigo.get(normalizedEan.replaceFirst("^0+", ""));
        }
        
        return Optional.ofNullable(mapped);
    }

    public Optional<String> findEanForArtigoAndInsignia(String rawArtigo, String rawInsignia) {
        ensureInitialized();
        String normalizedArtigo = digitsOnly(rawArtigo);
        if (normalizedArtigo.isEmpty()) {
            return Optional.empty();
        }

        String normalizedInsignia = normalizeInsignia(rawInsignia);
        if (!normalizedInsignia.isEmpty()) {
            String mapped = lookupArtigoInsignia(normalizedArtigo, normalizedInsignia);
            if (mapped != null) {
                return Optional.of(mapped);
            }
            // Mainland Continente group fallback (strictly excluding Continente Madeira)
            if (isMainlandContinenteNormalized(normalizedInsignia)) {
                for (String sib : List.of("continente", "cntbomdia", "cntmodelo")) {
                    if (!sib.equals(normalizedInsignia)) {
                        mapped = lookupArtigoInsignia(normalizedArtigo, sib);
                        if (mapped != null) {
                            return Optional.of(mapped);
                        }
                    }
                }
            }
            // Fallback strictly to 'Geral' (multimarca) so private-label / Madeira EANs never leak across insignias
            String geralEan = lookupArtigoInsignia(normalizedArtigo, "geral");
            return Optional.ofNullable(geralEan);
        }

        return findEanForArtigo(rawArtigo);
    }

    private String lookupArtigoInsignia(String normalizedArtigo, String normalizedInsignia) {
        String mapped = artigoInsigniaToEan.get(normalizedArtigo + "#" + normalizedInsignia);
        if (mapped == null && normalizedArtigo.startsWith("0")) {
            mapped = artigoInsigniaToEan.get(normalizedArtigo.replaceFirst("^0+", "") + "#" + normalizedInsignia);
        }
        return mapped;
    }

    static boolean isMainlandContinenteNormalized(String normIns) {
        return "continente".equals(normIns)
                || "cntbomdia".equals(normIns)
                || "cntmodelo".equals(normIns);
    }

    public Optional<String> findEanForArtigo(String rawArtigo) {
        ensureInitialized();
        String normalizedArtigo = digitsOnly(rawArtigo);
        if (normalizedArtigo.isEmpty()) {
            return Optional.empty();
        }

        String mapped = artigoToEan.get(normalizedArtigo);
        if (mapped == null && normalizedArtigo.startsWith("0")) {
            mapped = artigoToEan.get(normalizedArtigo.replaceFirst("^0+", ""));
        }
        
        return Optional.ofNullable(mapped);
    }

    private String digitsOnly(String raw) {
        if (raw == null) {
            return "";
        }
        return raw.replaceAll("[^0-9]", "").trim();
    }

    private String normalizeInsignia(String raw) {
        if (raw == null) {
            return "";
        }
        return raw.trim().toLowerCase().replaceAll("[^a-z0-9]", "");
    }
}
