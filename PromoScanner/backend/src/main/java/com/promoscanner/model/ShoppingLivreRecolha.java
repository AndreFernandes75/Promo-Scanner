package com.promoscanner.model;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "shopping_livre_recolha")
public class ShoppingLivreRecolha {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "ean")
    private String ean;

    @Column(name = "descricao_artigo", nullable = false)
    private String descricaoArtigo;

    @Column(name = "preco_regular")
    private BigDecimal precoRegular;

    @Column(name = "preco_promocao")
    private BigDecimal precoPromocao;

    @Column(name = "tem_promocao")
    private Boolean temPromocao = false;

    @Column(name = "tipo_marca")
    private String tipoMarca;

    @Column(name = "conteudo_liquido")
    private String conteudoLiquido;

    @Column(name = "umv")
    private String umv;

    @Column(name = "observacoes")
    private String observacoes;

    @Column(name = "quantidade_liquida")
    private String quantidadeLiquida;

    @Column(name = "data_recolha")
    private LocalDateTime dataRecolha;

    @Column(name = "loja")
    private String loja;

    @Column(name = "insignia")
    private String insignia;

    @Column(name = "semana")
    private String semana;

    @Column(name = "finalizado")
    private Boolean finalizado = false;

    // Getters and Setters
    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public User getUser() {
        return user;
    }

    public void setUser(User user) {
        this.user = user;
    }

    public String getEan() {
        return ean;
    }

    public void setEan(String ean) {
        this.ean = ean;
    }

    public String getDescricaoArtigo() {
        return descricaoArtigo;
    }

    public void setDescricaoArtigo(String descricaoArtigo) {
        this.descricaoArtigo = descricaoArtigo;
    }

    public BigDecimal getPrecoRegular() {
        return precoRegular;
    }

    public void setPrecoRegular(BigDecimal precoRegular) {
        this.precoRegular = precoRegular;
    }

    public BigDecimal getPrecoPromocao() {
        return precoPromocao;
    }

    public void setPrecoPromocao(BigDecimal precoPromocao) {
        this.precoPromocao = precoPromocao;
    }

    public Boolean getTemPromocao() {
        return temPromocao;
    }

    public void setTemPromocao(Boolean temPromocao) {
        this.temPromocao = temPromocao;
    }

    public String getTipoMarca() {
        return tipoMarca;
    }

    public void setTipoMarca(String tipoMarca) {
        this.tipoMarca = tipoMarca;
    }

    public String getConteudoLiquido() {
        return conteudoLiquido;
    }

    public void setConteudoLiquido(String conteudoLiquido) {
        this.conteudoLiquido = conteudoLiquido;
    }

    public String getUmv() {
        return umv;
    }

    public void setUmv(String umv) {
        this.umv = umv;
    }

    public String getObservacoes() {
        return observacoes;
    }

    public void setObservacoes(String observacoes) {
        this.observacoes = observacoes;
    }

    public String getQuantidadeLiquida() {
        return quantidadeLiquida;
    }

    public void setQuantidadeLiquida(String quantidadeLiquida) {
        this.quantidadeLiquida = quantidadeLiquida;
    }

    public LocalDateTime getDataRecolha() {
        return dataRecolha;
    }

    public void setDataRecolha(LocalDateTime dataRecolha) {
        this.dataRecolha = dataRecolha;
    }

    public String getLoja() {
        return loja;
    }

    public void setLoja(String loja) {
        this.loja = loja;
    }

    public String getInsignia() {
        return insignia;
    }

    public void setInsignia(String insignia) {
        this.insignia = insignia;
    }

    public String getSemana() {
        return semana;
    }

    public void setSemana(String semana) {
        this.semana = semana;
    }

    public Boolean getFinalizado() {
        return finalizado;
    }

    public void setFinalizado(Boolean finalizado) {
        this.finalizado = finalizado;
    }

    @Column(name = "pack")
    private String pack;

    public String getPack() {
        return pack;
    }

    public void setPack(String pack) {
        this.pack = pack;
    }
}
