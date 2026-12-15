package com.promoscanner.controller;

import org.junit.jupiter.api.Test;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

class RelatorioWebConversaoTest {

    private static Map<String, Object> rec(String ins, Double promo, Double convPromo, Double prat, Double conv,
                                           boolean promoConc, String desc) {
        Map<String, Object> l = new HashMap<>();
        l.put("chave", "Perecível893466UN");
        l.put("insignia", ins);
        l.put("pvpPromo", promo);
        l.put("pvpConvPromo", convPromo);
        l.put("pvpPrateleira", prat);
        l.put("pvpConvertido", conv);
        l.put("promoConc", promoConc);
        l.put("promoPd", false);
        l.put("descConcorrente", desc);
        return l;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> run(List<Map<String, Object>> levs) {
        Map<String, Object> a = new HashMap<>();
        a.put("chave", "Perecível893466UN");
        RelatorioWebController.enriquecerComLista(List.of(a), levs);
        return a;
    }

    @SuppressWarnings("unchecked")
    @Test
    void caso893466_minimoNaoConvertidoNaoSinaliza() {
        // Lidl Alverca: 2,39 -> 1,91 (convertido); LIDL Rio de Mouro: 1,51 promo, sem conversão
        Map<String, Object> a = run(List.of(
                rec("LIDL", 2.39, 1.91, 2.39, 1.91, false, "ALHO 500G"),
                rec("LIDL", 1.51, 1.51, 1.91, 1.91, true, "ALHO UN")));
        assertFalse(((Map<String, Boolean>) a.get("convertido")).get("LIDL"));
        assertTrue(((Map<String, Boolean>) a.get("promos")).get("LIDL"));
        assertEquals("ALHO UN", ((Map<String, String>) a.get("descs")).get("LIDL"));
    }

    @SuppressWarnings("unchecked")
    @Test
    void minimoConvertidoSinaliza() {
        Map<String, Object> a = run(List.of(
                rec("LIDL", 2.39, 1.91, 2.39, 1.91, false, null),
                rec("LIDL", 2.10, 2.10, 2.10, 2.10, true, null)));
        assertTrue(((Map<String, Boolean>) a.get("convertido")).get("LIDL"));
        assertFalse(((Map<String, Boolean>) a.get("promos")).get("LIDL"));
    }

    @SuppressWarnings("unchecked")
    @Test
    void empateInformacaoComplementar() {
        Map<String, Object> a = run(List.of(
                rec("MCD", 4.80, 1.92, 4.80, 1.92, false, "ALHO KG"),
                rec("MCD", 1.92, 1.92, 1.92, 1.92, true, "")));
        assertTrue(((Map<String, Boolean>) a.get("convertido")).get("MCD"));
        assertTrue(((Map<String, Boolean>) a.get("promos")).get("MCD"));
        assertEquals("ALHO KG", ((Map<String, String>) a.get("descs")).get("MCD"));
    }

    @SuppressWarnings("unchecked")
    @Test
    void semRecolhasFicaFalso() {
        Map<String, Object> a = run(List.of());
        assertFalse(((Map<String, Boolean>) a.get("convertido")).get("CNT"));
        assertEquals("", ((Map<String, String>) a.get("descs")).get("CNT"));
    }
}
