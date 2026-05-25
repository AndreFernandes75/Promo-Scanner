package com.promoscanner.controller;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;
import com.promoscanner.model.Insignia;
import com.promoscanner.repository.InsigniaRepository;

@RestController
@RequestMapping("/api/insignia")
@CrossOrigin(origins = "*")
public class InsigniaController {

    @Autowired
    private InsigniaRepository repository;

    @GetMapping
    public List<Insignia> getAll() {
        return repository.findAll();
    }

    @GetMapping("/{nome}")
    public List<Insignia> getDescricoesByNome(@PathVariable String nome) {
        return repository.findByNome(nome);
    }

}
