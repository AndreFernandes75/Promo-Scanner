package com.promoscanner.controller;

import com.promoscanner.dto.CabazSemanalDTO;
import com.promoscanner.model.ArtigoConcorrencia;
import com.promoscanner.model.CabazRecolha;
import com.promoscanner.model.CabazSemanal;
import com.promoscanner.repository.ArtigoConcorrenciaRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Method;
import java.math.BigDecimal;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MultiEanRelationConversionTest {

    @Test
    void choosesExactRegionalRelationByCollectedEanForPriceConversion() throws Exception {
        // PD reference: Queijo Flamengo Fatiado 200g
        CabazSemanal master = new CabazSemanal();
        master.setCodigoArtigo("770011");
        master.setDescricaoArtigo("QUEIJO FLAMENGO FATIADO PINGO DOCE 200G");
        master.setTipoMarca("PROPRIA");
        master.setQuantidadeLiquida("0.2");
        master.setUmv("UN");

        // Relation 1 (Norte): PorSi 150g -> factor 1.333333 (200g / 150g)
        ArtigoConcorrencia porsi = new ArtigoConcorrencia();
        porsi.setId(101L);
        porsi.setInsignia("Intermarche");
        porsi.setCodigoArtigo("770011");
        porsi.setEan("5604260111111");
        porsi.setDescricaoArtigoConcorrente("QUEIJO FLAMENGO FATIADO PORSI 150G");
        porsi.setQuantidadeLiquida("0.15");
        porsi.setQuantidadeLiquidaPd("0.2");
        porsi.setFatorConversao(new BigDecimal("1.333333"));

        // Relation 2 (Sul): Paturages 250g -> factor 0.800000 (200g / 250g)
        ArtigoConcorrencia paturages = new ArtigoConcorrencia();
        paturages.setId(102L);
        paturages.setInsignia("Intermarche");
        paturages.setCodigoArtigo("770011");
        paturages.setEan("3250392222222");
        paturages.setDescricaoArtigoConcorrente("QUEIJO FLAMENGO FATIADO PATURAGES 250G");
        paturages.setQuantidadeLiquida("0.25");
        paturages.setQuantidadeLiquidaPd("0.2");
        paturages.setFatorConversao(new BigDecimal("0.800000"));

        List<ArtigoConcorrencia> both = Arrays.asList(paturages, porsi);

        ArtigoConcorrenciaRepository repo = Mockito.mock(ArtigoConcorrenciaRepository.class);
        Mockito.when(repo.findAllByInsigniaIgnoreCaseAndCodigoArtigo(ArgumentMatchers.anyString(), ArgumentMatchers.eq("770011")))
                .thenReturn(both);
        Mockito.when(repo.findByInsigniaIgnoreCaseAndCodigoArtigo(ArgumentMatchers.anyString(), ArgumentMatchers.anyString()))
                .thenCallRealMethod();
        Mockito.when(repo.findByInsigniaIgnoreCaseAndCodigoArtigoPreferringEan(
                ArgumentMatchers.anyString(), ArgumentMatchers.anyString(), ArgumentMatchers.any()))
                .thenCallRealMethod();

        // 1. Verify repository default methods
        Optional<ArtigoConcorrencia> matchPorsi = repo.findByInsigniaIgnoreCaseAndCodigoArtigoPreferringEan("Intermarche", "770011", "5604260111111");
        assertTrue(matchPorsi.isPresent());
        assertEquals("QUEIJO FLAMENGO FATIADO PORSI 150G", matchPorsi.get().getDescricaoArtigoConcorrente());
        assertEquals(new BigDecimal("1.333333"), matchPorsi.get().getFatorConversao());

        Optional<ArtigoConcorrencia> matchPaturages = repo.findByInsigniaIgnoreCaseAndCodigoArtigoPreferringEan("Intermarche", "770011", "03250392222222");
        assertTrue(matchPaturages.isPresent());
        assertEquals("QUEIJO FLAMENGO FATIADO PATURAGES 250G", matchPaturages.get().getDescricaoArtigoConcorrente());
        assertEquals(new BigDecimal("0.800000"), matchPaturages.get().getFatorConversao());

        Optional<ArtigoConcorrencia> mergedFallback = repo.findByInsigniaIgnoreCaseAndCodigoArtigo("Intermarche", "770011");
        assertTrue(mergedFallback.isPresent());
        assertEquals("QUEIJO FLAMENGO FATIADO PATURAGES 250G / QUEIJO FLAMENGO FATIADO PORSI 150G", mergedFallback.get().getDescricaoArtigoConcorrente());

        // 2. Verify CabazSemanalController.calculateConvertedPrice with each EAN
        CabazSemanalController controller = new CabazSemanalController();
        ReflectionTestUtils.setField(controller, "artigoConcorrenciaRepository", repo);

        Method calcMethod = CabazSemanalController.class.getDeclaredMethod(
                "calculateConvertedPrice",
                BigDecimal.class,
                CabazSemanal.class,
                CabazSemanalDTO.class,
                CabazRecolha.class,
                String.class
        );
        calcMethod.setAccessible(true);

        // Shopper in North scans PorSi (1.50 EUR, 150g, factor 1.333333) -> converted = 2.00 EUR
        CabazSemanalDTO itemNorth = new CabazSemanalDTO();
        itemNorth.setInsignia("Intermarche");
        itemNorth.setCodigoArtigo("770011");
        itemNorth.setEan("5604260111111");
        itemNorth.setTipoMarca("PROPRIA");
        itemNorth.setConteudoLiquido("0.25"); // even if default DTO carried 0.25 from the other sibling!
        BigDecimal convNorth = (BigDecimal) calcMethod.invoke(
                controller, new BigDecimal("1.50"), master, itemNorth, null, "Intermarche");
        assertEquals(new BigDecimal("2.00"), convNorth);

        // Shopper in South scans Paturages (2.50 EUR, 250g, factor 0.800000) -> converted = 2.00 EUR
        CabazSemanalDTO itemSouth = new CabazSemanalDTO();
        itemSouth.setInsignia("Intermarche");
        itemSouth.setCodigoArtigo("770011");
        itemSouth.setEan("3250392222222");
        itemSouth.setTipoMarca("PROPRIA");
        itemSouth.setConteudoLiquido("0.15"); // even if default DTO carried 0.15 from PorSi!
        BigDecimal convSouth = (BigDecimal) calcMethod.invoke(
                controller, new BigDecimal("2.50"), master, itemSouth, null, "Intermarche");
        assertEquals(new BigDecimal("2.00"), convSouth);
    }
}
