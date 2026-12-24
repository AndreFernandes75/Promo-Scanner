"""Testes unitários de compilar_portal.py (histórico Cod+UMV+Marca, PV, unidades e fatores)."""
import io
import json
import os
import sys
import tempfile

import openpyxl
from openpyxl.utils import column_index_from_string as cidx

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import compilar_portal as cp  # noqa: E402
import gerar_relatorio_semanal as grs  # noqa: E402


def test_norm_helpers_and_insignia_isolation():
    assert cp.norm_token("Própria") == "PROPRIA"
    assert cp.norm_token("Perecível") == "PERECIVEL"
    assert cp.norm_umv("LT") == "L"
    assert cp.norm_umv("GR") == "G"
    assert cp.norm_umv("") == "UN"
    assert cp.canon_insignia("Cnt Bom Dia") == "CONTINENTE"
    assert cp.canon_insignia("Cnt Modelo") == "CONTINENTE"
    assert cp.canon_insignia("Continente Madeira") == "CONTINENTE MADEIRA"
    assert cp.canon_insignia("Intermarché") == "INTERMARCHE"


def test_extract_ref_with_multiweek_history():
    with tempfile.TemporaryDirectory() as td:
        xlsx_path = os.path.join(td, "prev_relatorio.xlsx")
        wb = openpyxl.Workbook()
        ws_lista = wb.active
        ws_lista.title = "LISTA DETALHADA LEVANTAMENTOS"
        hdr = [None] * 25
        hdr[0] = "CHAVE"
        hdr[4] = "Cod. Artigo"
        hdr[8] = "Descrição insignia"
        hdr[10] = "Descrição de Loja"
        hdr[20] = "PVP Conc. Prateleira"
        hdr[21] = "PVP Conc. Convertido"
        ws_lista.append(hdr)

        row1 = [None] * 25
        row1[4], row1[8], row1[10], row1[20], row1[21] = 893466, "Lidl", "Alverca", 1.89, 1.59
        ws_lista.append(row1)
        row2 = [None] * 25
        row2[4], row2[8], row2[10], row2[20], row2[21] = 893466, "Lidl", "Rio de Mouro", 1.51, 1.51
        ws_lista.append(row2)

        ws_pvp = wb.create_sheet(grs.SHEET_PVP)
        maxc = cidx("LE")
        ws_pvp.append(["CHAVE_RELACIONAL"] + [None] * (maxc - 1))
        pvp_row = [None] * maxc
        pvp_row[0] = "PROPRIA893466UN"
        pvp_row[8] = "Própria"
        pvp_row[9] = 893466
        pvp_row[11] = "UN"
        # LIDL W-4..W-1 -> cols BD, BE, BF, BH
        pvp_row[cidx("BD") - 1] = 1.49
        pvp_row[cidx("BE") - 1] = " 1.39"  # espaço à frente = promoção
        pvp_row[cidx("BF") - 1] = 1.51
        pvp_row[cidx("BH") - 1] = 1.51
        # PD W-4..W-1 -> cols Q, R, S, U
        pvp_row[cidx("Q") - 1] = 1.49
        pvp_row[cidx("R") - 1] = 1.49
        pvp_row[cidx("S") - 1] = 1.49
        pvp_row[cidx("U") - 1] = 1.49
        ws_pvp.append(pvp_row)
        wb.save(xlsx_path)

        buf = io.StringIO()
        old_stdout = sys.stdout
        sys.stdout = buf
        try:
            cp.cmd_extract_ref(xlsx_path)
        finally:
            sys.stdout = old_stdout

        parsed = json.loads(buf.getvalue())
        # byIns guarda o mínimo convertido (1.51 Rio de Mouro < 1.59 Alverca)
        assert parsed["byIns"]["893466|LIDL"] == [1.51, 1.51]
        assert parsed["histByKey"]["893466|UN|PROPRIA|LIDL"] == [None, None, None, 1.49, 1.39, 1.51, 1.51]
        assert parsed["histByKey"]["893466|UN|PROPRIA|PD"] == [None, None, None, 1.49, 1.49, 1.49, 1.49]
        assert parsed["histByCodIns"]["893466|LIDL"]["umv"] == "UN"


def test_build_dados_shopping_includes_pv_units_factors_and_history():
    with tempfile.TemporaryDirectory() as td:
        payload_path = os.path.join(td, "payload.json")
        out_xlsx = os.path.join(td, "W51 2026 Dados Shopping.xlsx")
        payload = {
            "semana": "202651",
            "historicoSemanasLabels": ["W47", "W48", "W49", "W50"],
            "aprovadas": [
                {
                    "id": 1001,
                    "semana": "202651",
                    "dia": "20261218",
                    "categoria": "VEGETAIS",
                    "codArtigo": "725557",
                    "descArtigo": "RÚCULA SELVAGEM 100G PD",
                    "umv": "UN",
                    "tipoMarca": "PROPRIA",
                    "insignia": "Mercadona",
                    "loja": "Alverca",
                    "cabaz": "Central",
                    "pvpPromo": 0.85,
                    "pvpConvPromo": 1.70,
                    "pvpPrat": 0.85,
                    "pvpConv": 1.70,
                    "fator": 2.0,
                    "fatorTabela": 1.0,
                    "racioUnidadesTabela": 1.0,
                    "origemConversao": "PESO_VARIAVEL_APP",
                    "pesoVariavel": True,
                    "pesoVariavelPermitido": True,
                    "conteudoLiquido": "50",
                    "pack": "UN",
                    "qtdConcTabela": "0.1",
                    "qtdPdTabela": "0.1",
                    "historicoPrecos": [1.69, 1.69, 1.70, 1.70],
                    "medianaHistorica": 1.70,
                    "historicoResumo": "W47: 1.69€ | W48: 1.69€ | W49: 1.70€ | W50: 1.70€",
                    "notaConversao": "PV 50g -> 100g (fator aplic. 2.0000 vs tab. 1.0000)",
                    "shopper": "claudia",
                    "pdPrat": 1.69,
                    "pdPromo": 1.69,
                }
            ],
            "alertas": [
                {
                    "recolhaId": 1001,
                    "severidade": "MEDIO",
                    "tipoErro": "REVISAO_CONVERSAO_PV",
                    "codArtigo": "725557",
                    "descricaoArtigo": "RÚCULA SELVAGEM 100G PD",
                    "umv": "UN",
                    "tipoMarca": "PROPRIA",
                    "insignia": "Mercadona",
                    "loja": "Alverca",
                    "shopper": "claudia",
                    "pesoVariavel": True,
                    "pesoVariavelPermitido": True,
                    "conteudoLiquido": "50",
                    "pack": "UN",
                    "qtdConcTabela": "0.1",
                    "qtdPdTabela": "0.1",
                    "pvpPrateleira": 0.85,
                    "fatorTabela": 1.0,
                    "fator": 2.0,
                    "origemConversao": "PESO_VARIAVEL_APP",
                    "pvpConvertido": 1.70,
                    "historicoPrecos": [1.69, 1.69, 1.70, 1.70],
                    "medianaHistorica": 1.70,
                    "pvpRefAnterior": 1.70,
                    "variacaoPct": 0.0,
                    "diagnostico": "Peso Variável aplicado (50) -> fator 2.0000 vs fator tabela 1.0000.",
                    "descricaoArtigoConcorrente": "RÚCULA HACENDADO 50G",
                }
            ],
        }
        with open(payload_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False)

        buf = io.StringIO()
        old_stdout = sys.stdout
        sys.stdout = buf
        try:
            cp.cmd_build_dados_shopping(payload_path, out_xlsx)
        finally:
            sys.stdout = old_stdout

        meta = json.loads(buf.getvalue())
        assert meta["ok"] is True
        assert meta["auditoriaConversoesRows"] == 1

        wb = openpyxl.load_workbook(out_xlsx, read_only=True)
        try:
            assert wb.sheetnames == [
                "LISTA DETALHADA LEVANTAMENTOS",
                "REANÁLISE DE ÍNDICES",
                "RESUMO DE RECOLHAS",
                "CONTROLO ERROS",
                "AUDITORIA CONVERSÕES & PV",
            ]
            ws_pv = wb["AUDITORIA CONVERSÕES & PV"]
            rows_pv = list(ws_pv.iter_rows(values_only=True))
            assert len(rows_pv) == 2
            assert rows_pv[1][9] == "Sim"   # PV Shopper
            assert rows_pv[1][10] == "Sim"  # PV Permitido (Tabela)
            assert rows_pv[1][11] == "50"   # Unid. Shopper
            assert rows_pv[1][16] == 1.0    # Fator Tabela
            assert rows_pv[1][17] == 2.0    # Fator Aplicado
            assert list(rows_pv[1][21:25]) == [1.69, 1.69, 1.70, 1.70]
        finally:
            wb.close()


def test_build_relatorio_final_keeps_placeholder_in_lista_and_excludes_from_pvp():
    with tempfile.TemporaryDirectory() as td:
        client_xlsx = os.path.join(td, "client_w51.xlsx")
        payload_path = os.path.join(td, "payload_w51.json")
        out_xlsx = os.path.join(td, "RELATORIO_semana51_2026_mudança.xlsx")

        wb_c = openpyxl.Workbook()
        ws_l = wb_c.active
        ws_l.title = "LISTA DETALHADA LEVANTAMENTOS"
        ws_l.append([
            None, "semana-Data da Visita", "Dia", "Descricao Categoria", "Cod. Artigo",
            "Descricao Artigo", "UMV", "Marca Shopping", "Descrição insignia", "Descrição de Loja",
            "PVP PD c/ Promo", "PVP PD Prateleira", "PVP Conc. c/ Promo", "PVP Conc. Convertido c/ Promo",
            "PVP Conc. Prateleira", "PVP Conc. Convertido",
        ])
        # Artigo 254508 com 0.01€ na LISTA externa -> mantém-se na LISTA, sai do PVP
        ws_l.append([
            None, 202651, 20261217, "REGIONAL", 254508, "PÃO ALENTEJANO 800 G", "UN", "Perecível",
            "CNT BOM DIA", "Charneca Caparica", 0.01, 0.01, 2.78, 2.78, 2.78, 2.78,
        ])

        ws_p = wb_c.create_sheet("PVP POR ARTIGO")
        ws_p.append([
            None, "Nome Director", "Nome Category Manager", "Codigo Area", "Descricao Area",
            "Codigo Divisao", "Descricao Divisao", "Descricao Categoria", "Desc Sub Categ",
            "Tipo Marca", "Cod. Artigo", "Descrição Artigo", "UMV", "PONDERADOR",
            "PVP PD c/ Promo", "PVP PD Prateleira",
        ])
        ws_p.append([
            None, "NUNO ANTUNES", "ANDRES DUQUE", 1002, "PERECIVEIS ESPECIALIZADOS",
            2009, "TALHO", "AVES", "FRANGO", "Perecível", 544184, "FRANGO PEITO", "KG", 5.0, 5.99, 5.99,
        ])
        ws_p.append([
            None, "SALVADOR ÁGUAS", "JOÃO TELES", 1002, "PERECIVEIS ESPECIALIZADOS",
            2010, "PADARIA", "PASTELARIA", "CROISSANTS", "Perecível", 761664, "CROISSANT BRIOCHE", "UN", 16.4, 0.01, 0.01,
        ])
        ws_p.append([
            None, "SALVADOR ÁGUAS", "CRISTINA FRIAS", 1002, "PERECIVEIS ESPECIALIZADOS",
            2010, "PADARIA", "REGIONAL", "PÃO", "Perecível", 254508, "PÃO ALENTEJANO 800 G", "UN", 1.3, 2.89, 2.89,
        ])
        wb_c.save(client_xlsx)

        payload = {
            "semana": "202651",
            "aprovadas": [
                {
                    "codArtigo": "544184", "descArtigo": "FRANGO PEITO", "umv": "KG", "tipoMarca": "Perecível",
                    "categoria": "AVES", "insignia": "Lidl", "loja": "Alverca", "dia": "20261216",
                    "pvpPromo": 5.89, "pvpConvPromo": 5.89, "pvpPrat": 5.89, "pvpConv": 5.89,
                    "pdPromo": 5.99, "pdPrat": 5.99, "diretor": "NUNO ANTUNES", "gestor": "ANDRES DUQUE",
                    "codArea": 1002, "descArea": "PERECIVEIS ESPECIALIZADOS",
                },
                {
                    "codArtigo": "761664", "descArtigo": "CROISSANT BRIOCHE", "umv": "UN", "tipoMarca": "Perecível",
                    "categoria": "PASTELARIA", "insignia": "Lidl", "loja": "Alverca", "dia": "20261216",
                    "pvpPromo": 0.59, "pvpConvPromo": 0.59, "pvpPrat": 0.59, "pvpConv": 0.59,
                    "pdPromo": 0.01, "pdPrat": 0.01, "diretor": "SALVADOR ÁGUAS", "gestor": "JOÃO TELES",
                    "codArea": 1002, "descArea": "PERECIVEIS ESPECIALIZADOS",
                },
                {
                    # Artigo 762934 fora do PVP POR ARTIGO do ficheiro da cliente -> excluído da LISTA
                    "codArtigo": "762934", "descArtigo": "FORA CLIENTE", "umv": "UN", "tipoMarca": "Própria",
                    "categoria": "OUTROS", "insignia": "Continente", "loja": "Ovar", "dia": "20261216",
                    "pvpPromo": 2.99, "pvpConvPromo": 2.99, "pvpPrat": 2.99, "pvpConv": 2.99,
                },
            ],
        }
        with open(payload_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False)

        buf = io.StringIO()
        old_stdout = sys.stdout
        sys.stdout = buf
        try:
            cp.cmd_build_relatorio_final(payload_path, client_xlsx, out_xlsx, [])
        finally:
            sys.stdout = old_stdout

        meta = json.loads(buf.getvalue())
        assert meta["ok"] is True
        assert meta["totalLista"] == 3  # 544184 (App) + 761664 (App) + 254508 (Ext); 762934 excluído
        assert meta["totalArtigosPvp"] == 1  # apenas 544184 entra no PVP e nos índices SHOPPING
        assert set(meta["excluidosPrecoPdInvalido"]) == {"761664", "254508"}
        assert meta["excluidosForaFicheiroCliente"] == ["762934"]

        wb_out = openpyxl.load_workbook(out_xlsx, read_only=True, data_only=True)
        try:
            assert wb_out.sheetnames == [
                "SHOPPING",
                "SHOPPING AREA",
                "SHOPPING DIRECTOR",
                "SHOPPING GEST CAT",
                grs.SHEET_PVP,
                "Peso",
                "Preços Nacional",
                grs.SHEET_LISTA,
            ]
            ws_pvp = wb_out[grs.SHEET_PVP]
            rows_pvp = [r for r in ws_pvp.iter_rows(min_row=2, values_only=True) if r and r[0] is not None]
            assert len(rows_pvp) == 1
            assert str(rows_pvp[0][9]) == "544184"
            assert str(rows_pvp[0][cidx("LE") - 1]) == "202651"
        finally:
            wb_out.close()


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
    print("OK: todos os testes de compilar_portal passaram.")
