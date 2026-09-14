package com.promoscanner.model;

import jakarta.persistence.*;

@Entity
@Table(name = "cabaz_semanal")
public class CabazSemanal {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "semana", nullable = false)
    private String semana;

    @Column(name = "codigo_artigo", nullable = false)
    private String codigoArtigo;

    @Column(name = "descricao_artigo")
    private String descricaoArtigo;

    @Column(name = "umv")
    private String umv;

    @Column(name = "tipo_marca")
    private String tipoMarca;

    @Column(name = "nome_director")
    private String nomeDirector;

    @Column(name = "nome_category_manager")
    private String nomeCategoryManager;

    @Column(name = "codigo_area")
    private Integer codigoArea;

    @Column(name = "descricao_area")
    private String descricaoArea;

    @Column(name = "codigo_divisao")
    private Integer codigoDivisao;

    @Column(name = "descricao_divisao")
    private String descricaoDivisao;

    @Column(name = "codigo_familia")
    private Integer codigoFamilia;

    @Column(name = "descricao_familia")
    private String descricaoFamilia;

    @Column(name = "codigo_categoria")
    private Integer codigoCategoria;

    @Column(name = "descricao_categoria")
    private String descricaoCategoria;

    @Column(name = "codigo_sub_categoria")
    private Integer codigoSubCategoria;

    @Column(name = "descricao_sub_categoria")
    private String descricaoSubCategoria;

    @Column(name = "quantidade_liquida")
    private String quantidadeLiquida;

    @Column(name = "numero_cabaz")
    private String numeroCabaz;

    @Column(name = "descricao_cabaz")
    private String descricaoCabaz;

    public CabazSemanal() {}

    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getQuantidadeLiquida() { return quantidadeLiquida; }
    public void setQuantidadeLiquida(String quantidadeLiquida) { this.quantidadeLiquida = quantidadeLiquida; }

    public String getSemana() { return semana; }
    public void setSemana(String semana) { this.semana = semana; }

    public String getCodigoArtigo() { return codigoArtigo; }
    public void setCodigoArtigo(String codigoArtigo) { this.codigoArtigo = codigoArtigo; }

    public String getDescricaoArtigo() { return descricaoArtigo; }
    public void setDescricaoArtigo(String descricaoArtigo) { this.descricaoArtigo = descricaoArtigo; }

    public String getUmv() { return umv; }
    public void setUmv(String umv) { this.umv = umv; }

    public String getTipoMarca() { return tipoMarca; }
    public void setTipoMarca(String tipoMarca) { this.tipoMarca = tipoMarca; }

    public String getNomeDirector() { return nomeDirector; }
    public void setNomeDirector(String nomeDirector) { this.nomeDirector = nomeDirector; }

    public String getNomeCategoryManager() { return nomeCategoryManager; }
    public void setNomeCategoryManager(String nomeCategoryManager) { this.nomeCategoryManager = nomeCategoryManager; }

    public Integer getCodigoArea() { return codigoArea; }
    public void setCodigoArea(Integer codigoArea) { this.codigoArea = codigoArea; }

    public String getDescricaoArea() { return descricaoArea; }
    public void setDescricaoArea(String descricaoArea) { this.descricaoArea = descricaoArea; }

    public Integer getCodigoDivisao() { return codigoDivisao; }
    public void setCodigoDivisao(Integer codigoDivisao) { this.codigoDivisao = codigoDivisao; }

    public String getDescricaoDivisao() { return descricaoDivisao; }
    public void setDescricaoDivisao(String descricaoDivisao) { this.descricaoDivisao = descricaoDivisao; }

    public Integer getCodigoFamilia() { return codigoFamilia; }
    public void setCodigoFamilia(Integer codigoFamilia) { this.codigoFamilia = codigoFamilia; }

    public String getDescricaoFamilia() { return descricaoFamilia; }
    public void setDescricaoFamilia(String descricaoFamilia) { this.descricaoFamilia = descricaoFamilia; }

    public Integer getCodigoCategoria() { return codigoCategoria; }
    public void setCodigoCategoria(Integer codigoCategoria) { this.codigoCategoria = codigoCategoria; }

    public String getDescricaoCategoria() { return descricaoCategoria; }
    public void setDescricaoCategoria(String descricaoCategoria) { this.descricaoCategoria = descricaoCategoria; }

    public Integer getCodigoSubCategoria() { return codigoSubCategoria; }
    public void setCodigoSubCategoria(Integer codigoSubCategoria) { this.codigoSubCategoria = codigoSubCategoria; }

    public String getDescricaoSubCategoria() { return descricaoSubCategoria; }
    public void setDescricaoSubCategoria(String descricaoSubCategoria) { this.descricaoSubCategoria = descricaoSubCategoria; }

    public String getNumeroCabaz() { return numeroCabaz; }
    public void setNumeroCabaz(String numeroCabaz) { this.numeroCabaz = numeroCabaz; }

    public String getDescricaoCabaz() { return descricaoCabaz; }
    public void setDescricaoCabaz(String descricaoCabaz) { this.descricaoCabaz = descricaoCabaz; }
}