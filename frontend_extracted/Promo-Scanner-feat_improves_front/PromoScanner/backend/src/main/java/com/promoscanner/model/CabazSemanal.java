package com.promoscanner.model;

import jakarta.persistence.*;

@Entity
@Table(name = "cabaz_semanal")
public class CabazSemanal {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne
    @JoinColumn(name = "idgestor_diretor")
    private GestorDiretor gestorDiretor;

    @ManyToOne
    @JoinColumn(name = "idartigo")
    private Artigo artigo;

    @ManyToOne
    @JoinColumn(name = "idsemana")
    private Semana semana;

    @ManyToOne
    @JoinColumn(name = "idloja")
    private Loja loja;

    @ManyToOne
    @JoinColumn(name = "idinsignia")
    private Insignia insignia;

    @Column(name = "pvp_prateleira")
    private Float pvp_prateleira;

    @Column(name = "pvp_promo")
    private Float pvp_promo;

    @Column(name = "observacoes")
    private String observacoes;

    @Column(name = "promo")
    private Boolean promo;

    // Getters and Setters
    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public Float getPvpPrateleira() {
        return pvp_prateleira;
    }

    public void setPvpPrateleira(Float pvp_prateleira) {
        this.pvp_prateleira = pvp_prateleira;
    }

    public Float getPvpPromo() {
        return pvp_promo;
    }

    public void setPvpPromo(Float pvp_promo) {
        this.pvp_promo = pvp_promo;
    }

    public String getObservacoes() {
        return observacoes;
    }

    public void setObservacoes(String observacoes) {
        this.observacoes = observacoes;
    }

    public Boolean getPromo() {
        return promo;
    }

    public void setPromo(Boolean promo) {
        this.promo = promo;
    }

}