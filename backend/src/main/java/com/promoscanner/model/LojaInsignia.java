package com.promoscanner.model;

import jakarta.persistence.*;

@Entity
@Table(name = "lojas_insignias", uniqueConstraints = {
    @UniqueConstraint(columnNames = {"semana", "insignia", "loja"})
})
public class LojaInsignia {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "semana", nullable = false)
    private String semana;

    @Column(name = "insignia", nullable = false)
    private String insignia;

    @Column(name = "loja", nullable = false)
    private String loja;

    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getSemana() { return semana; }
    public void setSemana(String semana) { this.semana = semana; }

    public String getInsignia() { return insignia; }
    public void setInsignia(String insignia) { this.insignia = insignia; }

    public String getLoja() { return loja; }
    public void setLoja(String loja) { this.loja = loja; }
}
