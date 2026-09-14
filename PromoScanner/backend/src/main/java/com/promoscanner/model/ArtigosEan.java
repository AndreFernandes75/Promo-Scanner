package com.promoscanner.model;

import jakarta.persistence.*;

@Entity
@Table(name = "artigos_ean", uniqueConstraints = {
    @UniqueConstraint(columnNames = {"codigo_artigo", "ean", "insignia"})
})
public class ArtigosEan {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "codigo_artigo", nullable = false)
    private String codigoArtigo;

    @Column(name = "ean", nullable = false)
    private String ean;

    @Column(name = "insignia", nullable = false)
    private String insignia;

    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getCodigoArtigo() { return codigoArtigo; }
    public void setCodigoArtigo(String codigoArtigo) { this.codigoArtigo = codigoArtigo; }

    public String getEan() { return ean; }
    public void setEan(String ean) { this.ean = ean; }

    public String getInsignia() { return insignia; }
    public void setInsignia(String insignia) { this.insignia = insignia; }
}
