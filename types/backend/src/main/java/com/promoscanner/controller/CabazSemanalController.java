package com.promoscanner.controller;

import com.promoscanner.model.CabazSemanal;
import com.promoscanner.repository.CabazSemanalRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/cabaz")
@CrossOrigin(origins = "*")
public class CabazSemanalController {

    @Autowired
    private CabazSemanalRepository repository;

    // GET all distinct weeks
    @GetMapping("/semanas")
    public List<String> getSemanas() {
        return repository.findDistinctSemanas();
    }

    // GET distinct insignias and stores for a week
    @GetMapping("/lojas-insignias")
    public List<Map<String, String>> getLojasAndInsignias(@RequestParam String semana) {
        List<Object[]> rawList = repository.findDistinctInsigniasAndLojasBySemana(semana);
        return rawList.stream().map(row -> {
            Map<String, String> map = new HashMap<>();
            map.put("insignia", (String) row[0]);
            map.put("loja", (String) row[1]);
            return map;
        }).collect(Collectors.toList());
    }

    // GET search articles with pagination and progress statistics
    @GetMapping("/search")
    public ResponseEntity<Map<String, Object>> search(
            @RequestParam String semana,
            @RequestParam String insignia,
            @RequestParam String loja,
            @RequestParam(required = false) Boolean recolhido,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size,
            @RequestParam(defaultValue = "descricaoSubCategoria") String sortBy,
            @RequestParam(defaultValue = "asc") String sortDir) {

        Sort sort = sortDir.equalsIgnoreCase("desc") 
                ? Sort.by(sortBy).descending() 
                : Sort.by(sortBy).ascending();
        Pageable pageable = PageRequest.of(page, size, sort);

        Page<CabazSemanal> pageResult = repository.searchArticles(semana, insignia, loja, recolhido, q, pageable);

        long totalStoreItems = repository.countBySemanaAndInsigniaAndLoja(semana, insignia, loja);
        long collectedStoreItems = repository.countRecolhidosBySemanaAndInsigniaAndLoja(semana, insignia, loja);

        Map<String, Object> response = new HashMap<>();
        response.put("content", pageResult.getContent());
        response.put("currentPage", pageResult.getNumber());
        response.put("totalElements", pageResult.getTotalElements());
        response.put("totalPages", pageResult.getTotalPages());
        response.put("totalStoreItems", totalStoreItems);
        response.put("collectedStoreItems", collectedStoreItems);

        return ResponseEntity.ok(response);
    }

    // POST bulk update (sync offline collections)
    @PostMapping("/bulk")
    public ResponseEntity<List<CabazSemanal>> bulkUpdate(@RequestBody List<CabazSemanal> updates) {
        for (CabazSemanal item : updates) {
            if (item.getId() != null && item.getId() < 0) {
                item.setId(null); // Reset negative temp ID to null to trigger INSERT
            }
            if (Boolean.TRUE.equals(item.getRecolhido())) {
                if (item.getDataRecolha() == null) {
                    item.setDataRecolha(LocalDateTime.now());
                }
            } else {
                item.setRecolhido(false);
                item.setDataRecolha(null);
            }
        }
        List<CabazSemanal> saved = repository.saveAll(updates);
        return ResponseEntity.ok(saved);
    }

    // GET by EAN (barcode)
    @GetMapping("/ean/{ean}")
    public ResponseEntity<CabazSemanal> getByEan(@PathVariable String ean) {
        List<CabazSemanal> list = repository.findByEan(ean);
        if (!list.isEmpty()) {
            return ResponseEntity.ok(list.get(0));
        }
        return ResponseEntity.notFound().build();
    }

    // GET all (Legacy support)
    @GetMapping
    public List<CabazSemanal> getAll() {
        return repository.findAll();
    }

    // GET by id
    @GetMapping("/{id}")
    public ResponseEntity<CabazSemanal> getById(@PathVariable Long id) {
        return repository.findById(id)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    // GET search by area (Legacy support)
    @GetMapping("/search/area")
    public List<CabazSemanal> searchByArea(@RequestParam String q) {
        return repository.findByDescricaoAreaContainingIgnoreCase(q);
    }

    // GET search by category (Legacy support)
    @GetMapping("/search/categoria")
    public List<CabazSemanal> searchByCategoria(@RequestParam String q) {
        return repository.findByDescricaoCategoriaContainingIgnoreCase(q);
    }

    // GET by category manager (Legacy support)
    @GetMapping("/search/manager")
    public List<CabazSemanal> searchByManager(@RequestParam String q) {
        return repository.findByNomeCategoryManagerIgnoreCase(q);
    }

    // GET progress of a week
    @GetMapping("/progresso")
    public ResponseEntity<Map<String, Object>> getWeekProgress(@RequestParam String semana) {
        long total = repository.countBySemana(semana);
        long collected = repository.countRecolhidosBySemana(semana);
        Map<String, Object> progress = new HashMap<>();
        progress.put("total", total);
        progress.put("collected", collected);
        return ResponseEntity.ok(progress);
    }

    // GET daily collection stats for a week
    @GetMapping("/progresso-diario")
    public ResponseEntity<List<Map<String, Object>>> getDailyProgress(@RequestParam String semana) {
        List<Object[]> raw = repository.findDailyCollectionStatsBySemana(semana);
        String[] days = {"Seg", "Ter", "Qua", "Qui", "Sex", "Sab", "Dom"};
        Map<Integer, Long> counts = new HashMap<>();
        for (Object[] row : raw) {
            if (row[0] != null) {
                int dow = ((Number) row[0]).intValue();
                long count = ((Number) row[1]).longValue();
                counts.put(dow, count);
            }
        }
        List<Map<String, Object>> result = new ArrayList<>();
        for (int i = 1; i <= 7; i++) {
            Map<String, Object> map = new HashMap<>();
            map.put("x", days[i - 1]);
            map.put("y", counts.getOrDefault(i, 0L));
            result.add(map);
        }
        return ResponseEntity.ok(result);
    }

    // POST create
    @PostMapping
    public CabazSemanal create(@RequestBody CabazSemanal cabaz) {
        return repository.save(cabaz);
    }

    // PUT update
    @PutMapping("/{id}")
    public ResponseEntity<CabazSemanal> update(@PathVariable Long id, @RequestBody CabazSemanal updated) {
        return repository.findById(id).map(existing -> {
            updated.setId(id);
            if (Boolean.TRUE.equals(updated.getRecolhido()) && updated.getDataRecolha() == null) {
                updated.setDataRecolha(LocalDateTime.now());
            }
            return ResponseEntity.ok(repository.save(updated));
        }).orElse(ResponseEntity.notFound().build());
    }

    // DELETE
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        if (!repository.existsById(id)) return ResponseEntity.notFound().build();
        repository.deleteById(id);
        return ResponseEntity.noContent().build();
    }
}