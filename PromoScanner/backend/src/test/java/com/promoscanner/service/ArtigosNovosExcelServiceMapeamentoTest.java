package com.promoscanner.service;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class ArtigosNovosExcelServiceMapeamentoTest {

    private final ArtigosNovosExcelService.MapeamentoInput m = new ArtigosNovosExcelService.MapeamentoInput(
            "893466", "LEITE MG PD 1L", "4056489000001", "LEITE MEIO GORDO MARCA X",
            "Lidl", "FORNECEDOR", "", "1L", 1.0);

    @Test
    void linhaDeEansUsaCodigoDoCabazEEanLevantado() {
        assertEquals(List.of("893466", "LEITE MG PD 1L", "4056489000001"), ArtigosNovosExcelService.eansRow(m));
    }

    @Test
    void linhaDeRelacoesTemInsigniaLevantadaECodigoDoCabaz() {
        List<Object> row = ArtigosNovosExcelService.relacoesRow(m);
        assertEquals(15, row.size());
        assertEquals("4056489000001", row.get(0));
        assertEquals("LEITE MEIO GORDO MARCA X", row.get(1));
        assertEquals("LIDL", row.get(5));
        assertEquals("000000000000893466", row.get(6));
        assertEquals("LEITE MG PD 1L", row.get(7));
        assertEquals("UN", row.get(8));
        assertEquals(1.0, row.get(14));
    }
}
