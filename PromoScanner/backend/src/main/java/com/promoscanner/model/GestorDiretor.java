package com.promoscanner.model;

import java.util.ArrayList;
import java.util.List;

import jakarta.persistence.*;

@Entity
@Table(name = "gestor_diretor")
public class GestorDiretor {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToMany(mappedBy = "gestorDiretor",
               cascade = CascadeType.ALL,
               orphanRemoval = true)
    private List<CabazSemanal> cabazes = new ArrayList<>();

    @Column(name = "nome_diretor")
    private String nome_diretor;

    @Column(name = "nome_category_manager")
    private String nome_category_manager;

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getNomeDiretor() {
        return nome_diretor;
    }

    public void setNomeDiretor(String nome_diretor) {
        this.nome_diretor = nome_diretor;
    }

    public String getNomeCategoryManager() {
        return nome_category_manager;
    }

    public void setNomeCategoryManager(String nome_category_manager) {
        this.nome_category_manager = nome_category_manager;
    }

}
