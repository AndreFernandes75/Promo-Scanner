package com.promoscanner.model;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "cabaz_semanal")
public class CabazSemanal {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "semana", nullable = false)
    private String semana;

    @Column(name = "loja", nullable = false)
    private String loja;

    @Column(name = "insignia", nullable = false)
    private String insignia;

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

    // Price collection and promotion fields
    @Column(name = "preco_regular")
    private BigDecimal precoRegular;

    @Column(name = "preco_promocao")
    private BigDecimal precoPromocao;

    @Column(name = "tem_promocao")
    private Boolean temPromocao = false;

    @Column(name = "tipo_promocao")
    private String tipoPromocao;

    @Column(name = "recolhido")
    private Boolean recolhido = false;

    @Column(name = "data_recolha")
    private LocalDateTime dataRecolha;

    @Column(name = "ean")
    private String ean;

    @Column(name = "tipo_marca")
    private String tipoMarca;

    @Column(name = "conteudo_liquido")
    private String conteudoLiquido;

    @Column(name = "umv")
    private String umv;

    @Column(name = "observacoes")
    private String observacoes;

    @Column(name = "codigo_artigo")
    private Integer codigoArtigo;

    @Column(name = "quantidade_liquida")
    private String quantidadeLiquida;

    @Column(name = "descricao_artigo")
    private String descricaoArtigo;

    @Column(name = "descricao_artigo_concorrente")
    private String descricaoArtigoConcorrente;


    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getSemana() { return semana; }
    public void setSemana(String semana) { this.semana = semana; }

    public String getLoja() { return loja; }
    public void setLoja(String loja) { this.loja = loja; }

    public String getInsignia() { return insignia; }
    public void setInsignia(String insignia) { this.insignia = insignia; }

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

    public BigDecimal getPrecoRegular() { return precoRegular; }
    public void setPrecoRegular(BigDecimal precoRegular) { this.precoRegular = precoRegular; }

    public BigDecimal getPrecoPromocao() { return precoPromocao; }
    public void setPrecoPromocao(BigDecimal precoPromocao) { this.precoPromocao = precoPromocao; }

    public Boolean getTemPromocao() { return temPromocao; }
    public void setTemPromocao(Boolean temPromocao) { this.temPromocao = temPromocao; }

    public String getTipoPromocao() { return tipoPromocao; }
    public void setTipoPromocao(String tipoPromocao) { this.tipoPromocao = tipoPromocao; }

    public Boolean getRecolhido() { return recolhido; }
    public void setRecolhido(Boolean recolhido) { this.recolhido = recolhido; }

    public LocalDateTime getDataRecolha() { return dataRecolha; }
    public void setDataRecolha(LocalDateTime dataRecolha) { this.dataRecolha = dataRecolha; }

    public String getEan() { return ean; }
    public void setEan(String ean) { this.ean = ean; }

    public String getTipoMarca() { return tipoMarca; }
    public void setTipoMarca(String tipoMarca) { this.tipoMarca = tipoMarca; }

    public String getConteudoLiquido() { return conteudoLiquido; }
    public void setConteudoLiquido(String conteudoLiquido) { this.conteudoLiquido = conteudoLiquido; }

    public String getUmv() { return umv; }
    public void setUmv(String umv) { this.umv = umv; }

    public String getObservacoes() { return observacoes; }
    public void setObservacoes(String observacoes) { this.observacoes = observacoes; }

    public Integer getCodigoArtigo() { return codigoArtigo; }
    public void setCodigoArtigo(Integer codigoArtigo) { this.codigoArtigo = codigoArtigo; }

    public String getDescricaoArtigo() { return descricaoArtigo; }
    public void setDescricaoArtigo(String descricaoArtigo) { this.descricaoArtigo = descricaoArtigo; }

    public String getDescricaoArtigoConcorrente() { return descricaoArtigoConcorrente; }
    public void setDescricaoArtigoConcorrente(String descricaoArtigoConcorrente) { this.descricaoArtigoConcorrente = descricaoArtigoConcorrente; }

    public String getQuantidadeLiquida() { return quantidadeLiquida; }
    public void setQuantidadeLiquida(String quantidadeLiquida) { this.quantidadeLiquida = quantidadeLiquida; }
}