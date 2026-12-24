package com.promoscanner.service;

import com.promoscanner.model.ArtigosEan;
import com.promoscanner.repository.ArtigosEanRepository;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class EanMappingServiceMadeiraIsolationTest {

    private ArtigosEan row(String cod, String ean, String ins) {
        ArtigosEan a = new ArtigosEan();
        a.setCodigoArtigo(cod);
        a.setEan(ean);
        a.setInsignia(ins);
        return a;
    }

    @Test
    void madeiraEanNeverLeaksToMainlandContinenteAndViceVersa() {
        ArtigosEanRepository repo = mock(ArtigosEanRepository.class);
        when(repo.findAll()).thenReturn(List.of(
                row("857269", "5601312994701", "Continente Madeira"),
                row("705591", "5601312307624", "Continente"),
                row("100200", "5601000200300", "Geral"),
                row("100200", "5601312999999", "Continente Madeira")
        ));

        EanMappingService svc = new EanMappingService();
        ReflectionTestUtils.setField(svc, "repository", repo);

        // 1. Artigo com EAN apenas na Madeira NÃO pode devolver EAN da Madeira no Continente continental nem Lidl
        assertEquals(Optional.of("5601312994701"), svc.findEanForArtigoAndInsignia("857269", "Continente Madeira"));
        assertEquals(Optional.empty(), svc.findEanForArtigoAndInsignia("857269", "Continente"));
        assertEquals(Optional.empty(), svc.findEanForArtigoAndInsignia("857269", "Cnt Bom Dia"));
        assertEquals(Optional.empty(), svc.findEanForArtigoAndInsignia("857269", "Lidl"));

        // 2. Artigo com EAN apenas no Continente continental partilha com Cnt Bom Dia/Modelo mas NÃO com Madeira
        assertEquals(Optional.of("5601312307624"), svc.findEanForArtigoAndInsignia("705591", "Continente"));
        assertEquals(Optional.of("5601312307624"), svc.findEanForArtigoAndInsignia("705591", "Cnt Bom Dia"));
        assertEquals(Optional.of("5601312307624"), svc.findEanForArtigoAndInsignia("705591", "Cnt Modelo"));
        assertEquals(Optional.empty(), svc.findEanForArtigoAndInsignia("705591", "Continente Madeira"));

        // 3. Fallback para 'Geral' funciona em todas as insígnias sem sobrepor EAN específico da Madeira
        assertEquals(Optional.of("5601312999999"), svc.findEanForArtigoAndInsignia("100200", "Continente Madeira"));
        assertEquals(Optional.of("5601000200300"), svc.findEanForArtigoAndInsignia("100200", "Continente"));
        assertEquals(Optional.of("5601000200300"), svc.findEanForArtigo("100200"));
    }

    @Test
    void privateLabelAndMadeiraEansAreExcludedFromGeralEansWorkbook() {
        assertTrue(ArtigosNovosExcelService.isPrivateLabelOrRegionalExclusive("Marca Própria", "5601312994701", "Continente Madeira"));
        assertTrue(ArtigosNovosExcelService.isPrivateLabelOrRegionalExclusive("FORNECEDOR", "5601312994701", "Continente"));
        assertTrue(ArtigosNovosExcelService.isPrivateLabelOrRegionalExclusive("", "4056489000001", "Continente Madeira"));
        assertFalse(ArtigosNovosExcelService.isPrivateLabelOrRegionalExclusive("FORNECEDOR", "5601234567890", "Continente Madeira"));
    }
}
