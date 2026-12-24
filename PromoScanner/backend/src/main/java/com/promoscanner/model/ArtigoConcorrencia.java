package com.promoscanner.model;

import jakarta.persistence.*;

@Entity
@Table(name = "artigos_concorrencia")
public class ArtigoConcorrencia {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "insignia", nullable = false)
    private String insignia;

    @Column(name = "codigo_artigo", nullable = false)
    private String codigoArtigo;

    @Column(name = "descricao_artigo_concorrente")
    private String descricaoArtigoConcorrente;

    @Column(name = "quantidade_liquida")
    private String quantidadeLiquida;

    public ArtigoConcorrencia() {}

    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getInsignia() { return insignia; }
    public void setInsignia(String insignia) { this.insignia = insignia; }

    public String getCodigoArtigo() { return codigoArtigo; }
    public void setCodigoArtigo(String codigoArtigo) { this.codigoArtigo = codigoArtigo; }

    public String getDescricaoArtigoConcorrente() { return descricaoArtigoConcorrente; }
    public void setDescricaoArtigoConcorrente(String descricaoArtigoConcorrente) { this.descricaoArtigoConcorrente = descricaoArtigoConcorrente; }

    public String getQuantidadeLiquida() { return quantidadeLiquida; }
    public void setQuantidadeLiquida(String quantidadeLiquida) { this.quantidadeLiquida = quantidadeLiquida; }

    @Column(name = "quantidade_liquida_pd")
    private String quantidadeLiquidaPd;

    @Column(name = "fator_conversao", precision = 38, scale = 6)
    private java.math.BigDecimal fatorConversao;

    public String getQuantidadeLiquidaPd() { return quantidadeLiquidaPd; }
    public void setQuantidadeLiquidaPd(String quantidadeLiquidaPd) { this.quantidadeLiquidaPd = quantidadeLiquidaPd; }

    public java.math.BigDecimal getFatorConversao() { return fatorConversao; }
    public void setFatorConversao(java.math.BigDecimal fatorConversao) { this.fatorConversao = fatorConversao; }

    @Column(name = "peso_variavel_permitido")
    private Boolean pesoVariavelPermitido = false;

    public Boolean getPesoVariavelPermitido() { return pesoVariavelPermitido != null ? pesoVariavelPermitido : false; }
    public void setPesoVariavelPermitido(Boolean pesoVariavelPermitido) { this.pesoVariavelPermitido = pesoVariavelPermitido; }

    @Column(name = "ean")
    private String ean;

    public String getEan() { return ean; }
    public void setEan(String ean) { this.ean = ean; }
}
