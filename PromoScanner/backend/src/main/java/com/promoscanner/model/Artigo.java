package com.promoscanner.model;

import java.util.ArrayList;
import java.util.List;

import jakarta.persistence.*;

@Entity
@Table(name = "artigo")
public class Artigo {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToMany(mappedBy = "artigo", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<CabazSemanal> cabazes = new ArrayList<>();

    @Column(name = "codigo_area")
    private Integer codigo_area;

    @Column(name = "descricao_area")
    private String descricao_area;

    @Column(name = "codigo_divisao")
    private Integer codigo_divisao;

    @Column(name = "descricao_divisao")
    private String descricao_divisao;

    @Column(name = "codigo_familia")
    private Integer codigo_familia;

    @Column(name = "descricao_familia")
    private String descricao_familia;

    @Column(name = "codigo_categoria")
    private Integer codigo_categoria;

    @Column(name = "descricao_categoria")
    private String descricao_categoria;

    @Column(name = "codigo_sub_categoria")
    private Integer codigo_sub_categoria;

    @Column(name = "descricao_sub_categoria")
    private String descricao_sub_categoria;

    @Column(name = "tipo_marca")
    private String tipo_marca;

    @Column(name = "umv")
    private String umv;

    // Getters and Setters
    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public Integer getCodigo_area() {
        return codigo_area;
    }

    public void setCodigo_area(Integer codigo_area) {
        this.codigo_area = codigo_area;
    }

    public String getDescricaoArea() {
        return descricao_area;
    }

    public void setDescricaoArea(String descricao_area) {
        this.descricao_area = descricao_area;
    }

    public Integer getCodigoDivisao() {
        return codigo_divisao;
    }

    public void setCodigoDivisao(Integer codigo_divisao) {
        this.codigo_divisao = codigo_divisao;
    }

    public String getDescricaoDivisao() {
        return descricao_divisao;
    }

    public void setDescricaoDivisao(String descricao_divisao) {
        this.descricao_divisao = descricao_divisao;
    }

    public Integer getCodigoFamilia() {
        return codigo_familia;
    }

    public void setCodigoFamilia(Integer codigo_familia) {
        this.codigo_familia = codigo_familia;
    }

    public String getDescricaoFamilia() {
        return descricao_familia;
    }

    public void setDescricaoFamilia(String descricao_familia) {
        this.descricao_familia = descricao_familia;
    }

    public Integer getCodigoCategoria() {
        return codigo_categoria;
    }

    public void setCodigoCategoria(Integer codigo_categoria) {
        this.codigo_categoria = codigo_categoria;
    }

    public String getDescricaoCategoria() {
        return descricao_categoria;
    }

    public void setDescricaoCategoria(String descricao_categoria) {
        this.descricao_categoria = descricao_categoria;
    }

    public Integer getCodigoSubCategoria() {
        return codigo_sub_categoria;
    }

    public void setCodigoSubCategoria(Integer codigo_sub_categoria) {
        this.codigo_sub_categoria = codigo_sub_categoria;
    }

    public String getDescricaoSubCategoria() {
        return descricao_sub_categoria;
    }

    public void setDescricaoSubCategoria(String descricao_sub_categoria) {
        this.descricao_sub_categoria = descricao_sub_categoria;
    }

    public String getTipoMarca() {
        return tipo_marca;
    }

    public void setTipoMarca(String tipo_marca) {
        this.tipo_marca = tipo_marca;
    }

    public String getUmv() {
        return umv;
    }

    public void setUmv(String umv) {
        this.umv = umv;
    }

}