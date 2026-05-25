package com.promoscanner.controller;

import com.promoscanner.model.CabazSemanal;
import com.promoscanner.repository.CabazSemanalRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/cabaz")
@CrossOrigin(origins = "*")
public class CabazSemanalController {

    @Autowired
    private CabazSemanalRepository repository;

    // GET all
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