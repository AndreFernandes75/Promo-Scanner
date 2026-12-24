package com.promoscanner.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public class CabazSemanalDTO {
    private Long id;
    private String semana;
    private String nomeDirector;
    private String nomeCategoryManager;
    private Integer codigoArea;
    private String descricaoArea;
    private Integer codigoDivisao;
    private String descricaoDivisao;
    private Integer codigoFamilia;
    private String descricaoFamilia;
    private Integer codigoCategoria;
    private String descricaoCategoria;
    private Integer codigoSubCategoria;
    private String descricaoSubCategoria;
    private String codigoArtigo;
    private String descricaoArtigo;
    private String umv;
    private String tipoMarca;
    private String insignia;
    private String loja;
    
    // Competitor fields
    private String descricaoArtigoConcorrente;
    private String quantidadeLiquida;
    
    // Collection fields
    private BigDecimal precoRegular;
    private BigDecimal precoPromocao;
    private Boolean temPromocao;
    private String ean;
    private String conteudoLiquido;
    private String observacoes;
    private Boolean recolhido;
    private LocalDateTime dataRecolha;
    private String historicoReg;
    private String historicoPromo;
    private String diaRecolha;
    private String numeroCabaz;
    private String descricaoCabaz;

    public CabazSemanalDTO() {}

    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getSemana() { return semana; }
    public void setSemana(String semana) { this.semana = semana; }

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

    public String getCodigoArtigo() { return codigoArtigo; }
    public void setCodigoArtigo(String codigoArtigo) { this.codigoArtigo = codigoArtigo; }

    public String getDescricaoArtigo() { return descricaoArtigo; }
    public void setDescricaoArtigo(String descricaoArtigo) { this.descricaoArtigo = descricaoArtigo; }

    public String getUmv() { return umv; }
    public void setUmv(String umv) { this.umv = umv; }

    public String getTipoMarca() { return tipoMarca; }
    public void setTipoMarca(String tipoMarca) { this.tipoMarca = tipoMarca; }

    public String getInsignia() { return insignia; }
    public void setInsignia(String insignia) { this.insignia = insignia; }

    public String getLoja() { return loja; }
    public void setLoja(String loja) { this.loja = loja; }

    public String getDescricaoArtigoConcorrente() { return descricaoArtigoConcorrente; }
    public void setDescricaoArtigoConcorrente(String descricaoArtigoConcorrente) { this.descricaoArtigoConcorrente = descricaoArtigoConcorrente; }

    public String getQuantidadeLiquida() { return quantidadeLiquida; }
    public void setQuantidadeLiquida(String quantidadeLiquida) { this.quantidadeLiquida = quantidadeLiquida; }

    public BigDecimal getPrecoRegular() { return precoRegular; }
    public void setPrecoRegular(BigDecimal precoRegular) { this.precoRegular = precoRegular; }

    public BigDecimal getPrecoPromocao() { return precoPromocao; }
    public void setPrecoPromocao(BigDecimal precoPromocao) { this.precoPromocao = precoPromocao; }

    public Boolean getTemPromocao() { return temPromocao; }
    public void setTemPromocao(Boolean temPromocao) { this.temPromocao = temPromocao; }

    public String getEan() { return ean; }
    public void setEan(String ean) { this.ean = ean; }

    public String getConteudoLiquido() { return conteudoLiquido; }
    public void setConteudoLiquido(String conteudoLiquido) { this.conteudoLiquido = conteudoLiquido; }

    public String getObservacoes() { return observacoes; }
    public void setObservacoes(String observacoes) { this.observacoes = observacoes; }

    public Boolean getRecolhido() { return recolhido; }
    public void setRecolhido(Boolean recolhido) { this.recolhido = recolhido; }

    public String getHistoricoReg() { return historicoReg; }
    public void setHistoricoReg(String historicoReg) { this.historicoReg = historicoReg; }
    public String getHistoricoPromo() { return historicoPromo; }
    public void setHistoricoPromo(String historicoPromo) { this.historicoPromo = historicoPromo; }
    public LocalDateTime getDataRecolha() { return dataRecolha; }
    public void setDataRecolha(LocalDateTime dataRecolha) { this.dataRecolha = dataRecolha; }

    public String getDiaRecolha() { return diaRecolha; }
    public void setDiaRecolha(String diaRecolha) { this.diaRecolha = diaRecolha; }

    public String getNumeroCabaz() { return numeroCabaz; }
    public void setNumeroCabaz(String numeroCabaz) { this.numeroCabaz = numeroCabaz; }

    public String getDescricaoCabaz() { return descricaoCabaz; }
    public void setDescricaoCabaz(String descricaoCabaz) { this.descricaoCabaz = descricaoCabaz; }

    private Boolean pesoVariavel;
    private Long cabazSemanalId;

    public Boolean getPesoVariavel() { return pesoVariavel; }
    public void setPesoVariavel(Boolean pesoVariavel) { this.pesoVariavel = pesoVariavel; }

    public Long getCabazSemanalId() { return cabazSemanalId; }
    public void setCabazSemanalId(Long cabazSemanalId) { this.cabazSemanalId = cabazSemanalId; }

    private Boolean semEtiqueta;

    public Boolean getSemEtiqueta() { return semEtiqueta; }
    public void setSemEtiqueta(Boolean semEtiqueta) { this.semEtiqueta = semEtiqueta; }

    private BigDecimal precoConvertido;
    private BigDecimal precoPromoConvertido;

    public BigDecimal getPrecoConvertido() { return precoConvertido; }
    public void setPrecoConvertido(BigDecimal precoConvertido) { this.precoConvertido = precoConvertido; }

    public BigDecimal getPrecoPromoConvertido() { return precoPromoConvertido; }
    public void setPrecoPromoConvertido(BigDecimal precoPromoConvertido) { this.precoPromoConvertido = precoPromoConvertido; }

    private Boolean pesoVariavelPermitido;

    public Boolean getPesoVariavelPermitido() { return pesoVariavelPermitido != null ? pesoVariavelPermitido : false; }
    public void setPesoVariavelPermitido(Boolean pesoVariavelPermitido) { this.pesoVariavelPermitido = pesoVariavelPermitido; }

    private String pack;

    public String getPack() { return pack; }
    public void setPack(String pack) { this.pack = pack; }

    private String alternativasConcorrente;
    private String eansConcorrente;

    public String getAlternativasConcorrente() { return alternativasConcorrente; }
    public void setAlternativasConcorrente(String alternativasConcorrente) { this.alternativasConcorrente = alternativasConcorrente; }

    public String getEansConcorrente() { return eansConcorrente; }
    public void setEansConcorrente(String eansConcorrente) { this.eansConcorrente = eansConcorrente; }
}
