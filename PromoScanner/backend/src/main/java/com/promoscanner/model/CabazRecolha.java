package com.promoscanner.model;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "cabaz_recolha", uniqueConstraints = {
    @UniqueConstraint(columnNames = {"user_id", "loja_insignia_id", "cabaz_semanal_id"})
})
public class CabazRecolha {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "loja_insignia_id", nullable = false)
    private Long lojaInsigniaId;

    @Column(name = "semana", nullable = false)
    private String semana;

    @Column(name = "codigo_artigo", nullable = false)
    private String codigoArtigo;

    @Column(name = "preco_regular")
    private BigDecimal precoRegular;

    @Column(name = "preco_promocao")
    private BigDecimal precoPromocao;

    @Column(name = "tem_promocao")
    private Boolean temPromocao = false;

    @Column(name = "recolhido")
    private Boolean recolhido = true;

    @Column(name = "data_recolha")
    private LocalDateTime dataRecolha;

    @Column(name = "dia_recolha")
    private String diaRecolha;

    @Column(name = "tipo_marca")
    private String tipoMarca;

    @Column(name = "conteudo_liquido")
    private String conteudoLiquido;

    @Column(name = "umv")
    private String umv;

    @Column(name = "observacoes")
    private String observacoes;

    public CabazRecolha() {}

    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }

    public Long getLojaInsigniaId() { return lojaInsigniaId; }
    public void setLojaInsigniaId(Long lojaInsigniaId) { this.lojaInsigniaId = lojaInsigniaId; }

    public String getSemana() { return semana; }
    public void setSemana(String semana) { this.semana = semana; }

    public String getCodigoArtigo() { return codigoArtigo; }
    public void setCodigoArtigo(String codigoArtigo) { this.codigoArtigo = codigoArtigo; }

    public BigDecimal getPrecoRegular() { return precoRegular; }
    public void setPrecoRegular(BigDecimal precoRegular) { this.precoRegular = precoRegular; }

    public BigDecimal getPrecoPromocao() { return precoPromocao; }
    public void setPrecoPromocao(BigDecimal precoPromocao) { this.precoPromocao = precoPromocao; }

    public Boolean getTemPromocao() { return temPromocao; }
    public void setTemPromocao(Boolean temPromocao) { this.temPromocao = temPromocao; }

    public Boolean getRecolhido() { return recolhido; }
    public void setRecolhido(Boolean recolhido) { this.recolhido = recolhido; }

    public LocalDateTime getDataRecolha() { return dataRecolha; }
    public void setDataRecolha(LocalDateTime dataRecolha) { this.dataRecolha = dataRecolha; }

    public String getDiaRecolha() { return diaRecolha; }
    public void setDiaRecolha(String diaRecolha) { this.diaRecolha = diaRecolha; }

    public String getTipoMarca() { return tipoMarca; }
    public void setTipoMarca(String tipoMarca) { this.tipoMarca = tipoMarca; }

    public String getConteudoLiquido() { return conteudoLiquido; }
    public void setConteudoLiquido(String conteudoLiquido) { this.conteudoLiquido = conteudoLiquido; }

    public String getUmv() { return umv; }
    public void setUmv(String umv) { this.umv = umv; }

    public String getObservacoes() { return observacoes; }
    public void setObservacoes(String observacoes) { this.observacoes = observacoes; }

    @Column(name = "peso_variavel")
    private Boolean pesoVariavel = false;

    @Column(name = "cabaz_semanal_id")
    private Long cabazSemanalId;

    public Boolean getPesoVariavel() { return pesoVariavel; }
    public void setPesoVariavel(Boolean pesoVariavel) { this.pesoVariavel = pesoVariavel; }

    public Long getCabazSemanalId() { return cabazSemanalId; }
    public void setCabazSemanalId(Long cabazSemanalId) { this.cabazSemanalId = cabazSemanalId; }

    @Column(name = "sem_etiqueta")
    private Boolean semEtiqueta = false;

    public Boolean getSemEtiqueta() { return semEtiqueta; }
    public void setSemEtiqueta(Boolean semEtiqueta) { this.semEtiqueta = semEtiqueta; }

    @Column(name = "preco_convertido")
    private BigDecimal precoConvertido;

    @Column(name = "preco_promo_convertido")
    private BigDecimal precoPromoConvertido;

    public BigDecimal getPrecoConvertido() { return precoConvertido; }
    public void setPrecoConvertido(BigDecimal precoConvertido) { this.precoConvertido = precoConvertido; }

    public BigDecimal getPrecoPromoConvertido() { return precoPromoConvertido; }
    public void setPrecoPromoConvertido(BigDecimal precoPromoConvertido) { this.precoPromoConvertido = precoPromoConvertido; }

    @Column(name = "pack")
    private String pack;

    public String getPack() { return pack; }
    public void setPack(String pack) { this.pack = pack; }
}
