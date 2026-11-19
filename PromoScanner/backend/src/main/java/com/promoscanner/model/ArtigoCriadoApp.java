package com.promoscanner.model;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "artigos_criados_app")
public class ArtigoCriadoApp {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "username")
    private String username;

    @Column(name = "ean")
    private String ean;

    @Column(name = "codigo_artigo")
    private String codigoArtigo;

    @Column(name = "descricao_artigo")
    private String descricaoArtigo;

    @Column(name = "semana")
    private String semana;

    @Column(name = "insignia")
    private String insignia;

    @Column(name = "loja")
    private String loja;

    @Column(name = "tipo_marca")
    private String tipoMarca;

    @Column(name = "conteudo_liquido")
    private String conteudoLiquido;

    @Column(name = "umv")
    private String umv;

    @Column(name = "preco_regular")
    private BigDecimal precoRegular;

    @Column(name = "preco_promocao")
    private BigDecimal precoPromocao;

    @Column(name = "tem_promocao")
    private Boolean temPromocao = false;

    @Column(name = "sem_etiqueta")
    private Boolean semEtiqueta = false;

    @Column(name = "validado")
    private Boolean validado = false;

    @Column(name = "data_criacao")
    private LocalDateTime dataCriacao;

    public ArtigoCriadoApp() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }

    public String getUsername() { return username; }
    public void setUsername(String username) { this.username = username; }

    public String getEan() { return ean; }
    public void setEan(String ean) { this.ean = ean; }

    public String getCodigoArtigo() { return codigoArtigo; }
    public void setCodigoArtigo(String codigoArtigo) { this.codigoArtigo = codigoArtigo; }

    public String getDescricaoArtigo() { return descricaoArtigo; }
    public void setDescricaoArtigo(String descricaoArtigo) { this.descricaoArtigo = descricaoArtigo; }

    public String getSemana() { return semana; }
    public void setSemana(String semana) { this.semana = semana; }

    public String getInsignia() { return insignia; }
    public void setInsignia(String insignia) { this.insignia = insignia; }

    public String getLoja() { return loja; }
    public void setLoja(String loja) { this.loja = loja; }

    public String getTipoMarca() { return tipoMarca; }
    public void setTipoMarca(String tipoMarca) { this.tipoMarca = tipoMarca; }

    public String getConteudoLiquido() { return conteudoLiquido; }
    public void setConteudoLiquido(String conteudoLiquido) { this.conteudoLiquido = conteudoLiquido; }

    public String getUmv() { return umv; }
    public void setUmv(String umv) { this.umv = umv; }

    public BigDecimal getPrecoRegular() { return precoRegular; }
    public void setPrecoRegular(BigDecimal precoRegular) { this.precoRegular = precoRegular; }

    public BigDecimal getPrecoPromocao() { return precoPromocao; }
    public void setPrecoPromocao(BigDecimal precoPromocao) { this.precoPromocao = precoPromocao; }

    public Boolean getTemPromocao() { return temPromocao; }
    public void setTemPromocao(Boolean temPromocao) { this.temPromocao = temPromocao; }

    public Boolean getSemEtiqueta() { return semEtiqueta; }
    public void setSemEtiqueta(Boolean semEtiqueta) { this.semEtiqueta = semEtiqueta; }

    public Boolean getValidado() { return validado; }
    public void setValidado(Boolean validado) { this.validado = validado; }

    public LocalDateTime getDataCriacao() { return dataCriacao; }
    public void setDataCriacao(LocalDateTime dataCriacao) { this.dataCriacao = dataCriacao; }

    @Column(name = "pack")
    private String pack;

    public String getPack() { return pack; }
    public void setPack(String pack) { this.pack = pack; }
}
