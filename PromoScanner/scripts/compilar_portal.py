#!/usr/bin/env python3
"""
compilar_portal.py
==================
Motor Python chamado pelo BackofficeCompilacaoController (/app/compilar_portal.py)
para leitura streaming (openpyxl read_only=True) e geração dos XLSX oficiais:

Subcomandos:
  1. extract-ref <relatorio_prev.xlsx>
  2. parse-client <client_envio.xlsx>
  3. build-dados-shopping <payload.json> <out.xlsx>
  4. build-relatorio-final <payload.json> <client_envio.xlsx> <out.xlsx> [hist1..hist7]
     -> Gera o ficheiro oficial completo em Relatorios-Oficiais/historico/RELATORIO_semanaXX_YYYY_mudança.xlsx
        com as 8 folhas clássicas dos relatórios históricos na ordem exata:
        1) SHOPPING
        2) SHOPPING AREA
        3) SHOPPING DIRECTOR
        4) SHOPPING GEST CAT
        5) PVP POR ARTIGO PROMO="_"
        6) Peso
        7) Preços Nacional
        8) LISTA DETALHADA LEVANTAMENTOS (60 colunas A..BH)
"""
from __future__ import annotations

import json
import os
import statistics
import sys
import unicodedata
from collections import defaultdict
from decimal import Decimal, ROUND_HALF_UP

import openpyxl
from openpyxl.utils import column_index_from_string as cidx

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gerar_relatorio_semanal as grs  # noqa: E402


CANONICAL_AREAS = [
    (1001, "MERCEARIA + PET FOOD"),
    (1002, "PERECIVEIS ESPECIALIZADOS"),
    (1003, "PERECÍVEIS NÃO ESPECIALIZADOS"),
    (1004, "BEBIDAS"),
    (1005, "DETERG. E PROD. LIMPEZA"),
    (1006, "PRODUTOS PESSOAIS"),
    (1007, "BAZAR"),
    (1013, "MEAL SOLUTIONS"),
    (1014, "PARAFARMÁCIA"),
]

CANONICAL_DIRECTORS = [
    "ANA FILIPA JESUS", "ANDRÉ DUARTE", "CARLA PRIETO", "CLÁUDIA PARAÍZO",
    "GONÇALO PEIXOTO", "JOSÉ ALMEIDA", "JOSÉ LOURO", "MARIA FRANCISCA SANTOS",
    "MARTA MONIZ PEREIRA", "NUNO ANTUNES", "PEDRO DE CARVALHO", "RITA CARDOSO",
    "SALVADOR ÁGUAS", "SOFIA MESQUITA", "VANDA ROSINHA",
]

CANONICAL_GESTORES = [
    "ANA BERNARDINO", "ANA MARGARIDA PINTO", "ANA PAULA REIS", "ANDRES DUQUE",
    "BEATRIZ CANÁRIO", "BRUNO LAGARTO", "CARLOS MENDES", "CATARINA DUQUE",
    "CATARINA SILVA", "CÁTIA HIPÓLITO", "CELESTE LIMA", "CLAUDIA MARINHEIRO",
    "CRISTINA FRIAS", "CRISTINA ROCHINHA", "DAVID GONÇALVES", "DIANA FERREIRA",
    "DIANA GOMES", "DIOGO ROCHA", "GABRIELA SOARES", "GILBERTO SILVA",
    "HUGO LARANJEIRA", "INÊS MADALENO CRUZ", "INÊS SOUSA", "ISABEL BERNARDES",
    "IVAN RIBEIRO", "JOANA FERNANDES SANTOS", "JOANA LOPES SANTOS",
    "JOANA QUINTANILHA NUNES", "JOÃO PALMA", "JOÃO RAIMUNDO", "JOÃO TELES",
    "JORGE PEREIRA", "JOSÉ ALBUQUERQUE", "LAURA DADA", "LOURENÇO PARAMOS",
    "MADALENA PERLOIRO", "MADALINA-CRISTINA PUSZTAI", "MAFALDA GODINHO PEREIRA",
    "MANUEL FERREIRA", "MANUELA FERNANDEZ", "MARGARIDA FRANCISCO", "MARGARIDA ROLDÃO",
    "MARIA FRANCISCA SANTOS", "MARIA INÊS CASTILHO", "MARIA INÊS CRUZ",
    "MARIA INÊS MARÇAL", "MARIA JOÃO FREITAS", "MARIA LEONOR DIAS", "MARIA SOUSA",
    "MARIANA CAMPOS", "MARINA BALTAZAR", "MARISA ANDRADE", "PATRÍCIA GONÇALVES",
    "PAULO MIGUEL DIAS", "PEDRO MARTINS", "RAFAEL PACHECO", "RITA COSTA",
    "RODRIGO COELHO", "ROSA MARQUES", "SARA RODRIGUES", "SEBASTIAN LANCHEROS",
    "SOFIA OLIVENÇA", "SUSANA DIAS", "TÂNIA NOGUEIRA", "THAYS MENEZES",
    "TIAGO RODRIGUES", "TOMÁS LOPES", "CATARINA AFONSO", "CARLA CARDOSO",
    "BEATRIZ FARIA",
]

INS_SPECS = [
    ("CONTINENTE",  ("HA", "HB", "HC"), ("GC", "GD", "GE"), "IT"),
    ("LIDL",        ("HM", "HN", "HO"), ("GO", "GP", "GQ"), "JI"),
    ("MERCADONA",   ("HQ", "HR", "HS"), ("GS", "GT", "GU"), "JN"),
    ("AUCHAN",      ("HI", "HJ", "HK"), ("GK", "GL", "GM"), "JD"),
    ("INTERMARCHÉ", ("HE", "HF", "HG"), ("GG", "GH", "GI"), "IY"),
    ("ALDI",        ("HW", "HX", "HY"), ("GW", "GX", "GY"), "KA"),
]

LISTA_HEADERS_60 = list(grs.LISTA_HEADERS) + ["Indice Promo", "Indice Prateleria", "Promo", "Dif"]


def r2(val):
    if val is None:
        return None
    try:
        return float(Decimal(str(val)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
    except Exception:
        return None


def norm_code(v) -> str:
    if v is None or isinstance(v, bool):
        return ""
    if isinstance(v, int):
        return str(v)
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() else str(v).strip()
    s = str(v).strip()
    if s.endswith(".0") and s[:-2].isdigit():
        return s[:-2]
    return s


def code_excel_val(v):
    s = norm_code(v)
    return int(s) if s.isdigit() else s


def to_num(v):
    if v is None or v == "" or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(str(v).strip().replace(",", "."))
    except Exception:
        return None


def fnum(v) -> float:
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else 0.0


def ustr(v) -> str:
    return "" if v is None else str(v).strip().upper()


def to_int_or_str(v):
    if v is None or v == "":
        return None
    s = norm_code(v)
    if not s:
        return None
    return int(s) if s.isdigit() else s


def norm_token(v) -> str:
    if v is None:
        return ""
    s = unicodedata.normalize("NFKD", str(v))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    return s.strip().upper()


def norm_umv(v) -> str:
    t = norm_token(v)
    if not t:
        return "UN"
    if t in ("LT", "LITRO", "LITROS"):
        return "L"
    if t in ("GR", "GRAMA", "GRAMAS"):
        return "G"
    if t in ("UNID", "UNIDADE", "UNIDADES"):
        return "UN"
    return t


def canon_insignia(v) -> str:
    t = norm_token(v)
    if not t:
        return ""
    if "MADEIRA" in t:
        return "CONTINENTE MADEIRA"
    if t in ("CONTINENTE", "CNT", "CNT BOM DIA", "CNT MODELO") or t.startswith("CNT "):
        return "CONTINENTE"
    if "INTERMARCH" in t or t == "ITM":
        return "INTERMARCHE"
    if "MERCAD" in t or t == "MCD":
        return "MERCADONA"
    if "PINGO DOCE" in t or t == "PD":
        return "PD"
    return t


PVP_PREFIX_TO_CANON_INS = {
    "PD": "PD",
    "CNT": "CONTINENTE",
    "LIDL": "LIDL",
    "MCD": "MERCADONA",
    "AUCHAN": "AUCHAN",
    "ITM": "INTERMARCHE",
    "ALDI": "ALDI",
}


def _extract_single_wb_into(
    xlsx_path: str,
    week_slot: int | None,
    total_slots: int,
    by_store: dict,
    by_ins: dict,
    seen_store: set,
    seen_ins: set,
    hist_by_key: dict,
    hist_by_cod_ins: dict,
    fill_prior_from_hist_cols: bool,
):
    wb = openpyxl.load_workbook(xlsx_path, read_only=True, data_only=True)
    try:
        if "LISTA DETALHADA LEVANTAMENTOS" in wb.sheetnames:
            ws = wb["LISTA DETALHADA LEVANTAMENTOS"]
            header = next(ws.iter_rows(min_row=1, max_row=1, values_only=True), ())
            h0 = str(header[0]).strip().upper() if header and header[0] is not None else ""
            h4 = str(header[4]).strip().upper() if header and len(header) > 4 and header[4] is not None else ""
            is_relatorio = ("CHAVE" in h0) or ("COD" in h4 and "ARTIGO" in h4)
            cod_i = 4 if is_relatorio else 3
            ins_i = 8 if is_relatorio else 7
            loja_i = 10 if is_relatorio else 8
            promo_prat_i = 14 if is_relatorio else 10
            promo_conv_i = 15 if is_relatorio else 11
            prat_i = 20 if is_relatorio else 12
            conv_i = 21 if is_relatorio else 13

            local_store = {}
            local_ins = {}
            blanks = 0
            for r in ws.iter_rows(min_row=2, values_only=True):
                if not r or len(r) <= conv_i or r[cod_i] is None:
                    blanks += 1
                    if blanks > 50:
                        break
                    continue
                blanks = 0
                cod = norm_code(r[cod_i])
                if not cod:
                    continue
                raw_ins = str(r[ins_i] or "").strip().upper()
                c_ins = canon_insignia(raw_ins)
                loja = str(r[loja_i] or "").strip().upper()

                p_promo_conv = to_num(r[promo_conv_i]) if promo_conv_i < len(r) else None
                p_promo_prat = to_num(r[promo_prat_i]) if promo_prat_i < len(r) else None
                p_conv_reg = to_num(r[conv_i])
                p_prat_reg = to_num(r[prat_i])

                eff_conv = p_promo_conv if (p_promo_conv is not None and p_promo_conv > 0) else p_conv_reg
                eff_prat = p_promo_prat if (p_promo_prat is not None and p_promo_prat > 0) else p_prat_reg
                if eff_conv is not None and eff_conv > 0:
                    prat_val = eff_prat if (eff_prat is not None and eff_prat > 0) else eff_conv
                    pair = [r2(prat_val), r2(eff_conv)]
                    for ins_key in ({raw_ins, c_ins} if c_ins else {raw_ins}):
                        if not ins_key:
                            continue
                        sk = f"{cod}|{ins_key}|{loja}"
                        ik = f"{cod}|{ins_key}"
                        if sk not in local_store or pair[1] < local_store[sk][1]:
                            local_store[sk] = pair
                        if ik not in local_ins or pair[1] < local_ins[ik][1]:
                            local_ins[ik] = pair

            # Apenas preenche by_store / by_ins se uma semana mais recente ainda não o preencheu
            for sk, pair in local_store.items():
                if sk not in seen_store:
                    by_store[sk] = pair
                    seen_store.add(sk)
            for ik, pair in local_ins.items():
                if ik not in seen_ins:
                    by_ins[ik] = pair
                    seen_ins.add(ik)

        if grs.SHEET_PVP in wb.sheetnames:
            ws_pvp = wb[grs.SHEET_PVP]
            cur_col_idx = {ins_canon: cidx(grs.CUR_COL[prefix]) - 1 for prefix, ins_canon in PVP_PREFIX_TO_CANON_INS.items()}
            prior_col_indices = {}
            if fill_prior_from_hist_cols:
                n_prior = (week_slot if week_slot is not None else (total_slots - 1))
                for prefix, ins_canon in PVP_PREFIX_TO_CANON_INS.items():
                    hist_letters = grs.HIST_COLS[prefix]
                    take = hist_letters[-n_prior:] if n_prior > 0 else []
                    prior_col_indices[ins_canon] = [cidx(c) - 1 for c in take]

            blanks = 0
            for r in ws_pvp.iter_rows(min_row=2, values_only=True):
                if not r or len(r) < 12 or (r[0] is None and r[9] is None):
                    blanks += 1
                    if blanks > 50:
                        break
                    continue
                blanks = 0
                cod = norm_code(r[9])
                if not cod:
                    continue
                tipo_raw = str(r[8] or "").strip()
                umv_raw = str(r[11] or "UN").strip() or "UN"
                n_tipo = norm_token(tipo_raw)
                n_umv = norm_umv(umv_raw)

                for ins_canon, ci_cur in cur_col_idx.items():
                    slot_idx = week_slot if week_slot is not None else (total_slots - 1)
                    cur_val = to_num(r[ci_cur]) if ci_cur < len(r) else None
                    cur_clean = r2(cur_val) if (cur_val is not None and cur_val > 0.02) else None

                    prior_vals = []
                    if fill_prior_from_hist_cols:
                        p_idxs = prior_col_indices.get(ins_canon, [])
                        for pci in p_idxs:
                            pv = to_num(r[pci]) if pci < len(r) else None
                            prior_vals.append(r2(pv) if (pv is not None and pv > 0.02) else None)

                    if cur_clean is None and not any(v is not None for v in prior_vals):
                        continue

                    full_key = f"{cod}|{n_umv}|{n_tipo}|{ins_canon}"
                    series = hist_by_key.get(full_key)
                    if series is None:
                        series = [None] * total_slots
                        hist_by_key[full_key] = series
                    if cur_clean is not None and 0 <= slot_idx < total_slots:
                        series[slot_idx] = cur_clean
                    if fill_prior_from_hist_cols and prior_vals:
                        start_pos = max(0, slot_idx - len(prior_vals))
                        for pi, pval in enumerate(prior_vals):
                            pos = start_pos + pi
                            if 0 <= pos < slot_idx and series[pos] is None and pval is not None:
                                series[pos] = pval

                    fb_key = f"{cod}|{ins_canon}"
                    fb_entry = hist_by_cod_ins.get(fb_key)
                    if fb_entry is None:
                        fb_series = [None] * total_slots
                        hist_by_cod_ins[fb_key] = {
                            "umv": umv_raw,
                            "tipoMarca": tipo_raw,
                            "prices": fb_series,
                        }
                    else:
                        fb_series = fb_entry["prices"]
                    if cur_clean is not None and 0 <= slot_idx < total_slots:
                        fb_series[slot_idx] = cur_clean
                    if fill_prior_from_hist_cols and prior_vals:
                        start_pos = max(0, slot_idx - len(prior_vals))
                        for pi, pval in enumerate(prior_vals):
                            pos = start_pos + pi
                            if 0 <= pos < slot_idx and fb_series[pos] is None and pval is not None:
                                fb_series[pos] = pval
    finally:
        wb.close()


def cmd_extract_ref(xlsx_args):
    if isinstance(xlsx_args, (str, os.PathLike)):
        xlsx_args = [str(xlsx_args)]
    by_store = {}
    by_ins = {}
    seen_store = set()
    seen_ins = set()
    hist_by_key = {}
    hist_by_cod_ins = {}

    if len(xlsx_args) == 1:
        p = xlsx_args[0]
        if p and p != "-" and os.path.exists(p):
            _extract_single_wb_into(
                p, 6, 7, by_store, by_ins, seen_store, seen_ins,
                hist_by_key, hist_by_cod_ins, True
            )
    else:
        total_slots = len(xlsx_args)
        # Processar da semana mais recente (W-1) para a mais antiga (W-7) para que by_store/by_ins reflita sempre o preço mais recente
        for slot in range(total_slots - 1, -1, -1):
            p = xlsx_args[slot]
            if not p or p == "-" or not os.path.exists(p):
                continue
            _extract_single_wb_into(
                p, slot, total_slots, by_store, by_ins, seen_store, seen_ins,
                hist_by_key, hist_by_cod_ins, True
            )

    sys.stdout.write(json.dumps({
        "byStore": by_store,
        "byIns": by_ins,
        "histByKey": hist_by_key,
        "histByCodIns": hist_by_cod_ins,
    }, ensure_ascii=False))


def parse_client_workbook(client_xlsx: str):
    artigos_list = grs.ler_artigos(client_xlsx)
    artigos_map = {}
    for a in artigos_list:
        cod = norm_code(a["artigo"])
        if not cod or cod in artigos_map:
            continue
        artigos_map[cod] = {
            "codArtigo": cod,
            "diretor": str(a["diretor"] or "").strip(),
            "gestor": str(a["gestor"] or "").strip(),
            "codArea": to_int_or_str(a["cod_area"]),
            "descArea": str(a["desc_area"] or "").strip(),
            "codDiv": to_int_or_str(a["cod_div"]),
            "descDiv": str(a["div"] or "").strip(),
            "cat": str(a["cat"] or "").strip(),
            "subcat": str(a["subcat"] or "").strip(),
            "tipoMarca": str(a["tipo"] or "").strip(),
            "descArtigo": str(a["desc"] or "").strip(),
            "umv": str(a["umv"] or "").strip(),
            "ponderador": to_num(a["peso"]),
            "pdPromo": r2(to_num(a["pd_promo"])),
            "pdPrat": r2(to_num(a["pd_prat"])),
        }

    externas = []
    wb = openpyxl.load_workbook(client_xlsx, read_only=True, data_only=True)
    try:
        if "LISTA DETALHADA LEVANTAMENTOS" in wb.sheetnames:
            ws = wb["LISTA DETALHADA LEVANTAMENTOS"]
            header_row_idx = 2
            col_offset = 1
            for r_idx, r in enumerate(ws.iter_rows(min_row=1, max_row=5, values_only=True), 1):
                if not r:
                    continue
                for c_i, cell in enumerate(r[:15]):
                    if cell is not None and "COD" in str(cell).upper() and "ARTIGO" in str(cell).upper():
                        header_row_idx = r_idx
                        col_offset = 1 if c_i == 4 else 0
                        break

            blanks = 0
            for r in ws.iter_rows(min_row=header_row_idx + 1, values_only=True):
                o = col_offset
                cod_idx = 3 + o
                if not r or len(r) <= 14 + o or r[cod_idx] is None:
                    blanks += 1
                    if blanks > 50 and externas:
                        break
                    continue
                cod = norm_code(r[cod_idx])
                if not cod or "ARTIGO" in cod.upper():
                    continue
                blanks = 0

                def g(idx):
                    pos = idx + o
                    return r[pos] if pos < len(r) else None

                p_promo = r2(to_num(g(11)))
                p_conv_promo = r2(to_num(g(12)))
                p_prat = r2(to_num(g(13)))
                p_conv = r2(to_num(g(14)))
                if p_conv is None and p_prat is not None:
                    p_conv = p_prat
                if p_prat is None and p_conv is not None:
                    p_prat = p_conv
                if p_promo is None:
                    p_promo = p_prat
                if p_conv_promo is None:
                    p_conv_promo = p_conv
                if p_conv is None or p_conv <= 0:
                    continue

                externas.append({
                    "semana": norm_code(g(0)),
                    "dia": norm_code(g(1)),
                    "categoria": str(g(2) or "").strip(),
                    "codArtigo": cod,
                    "descArtigo": str(g(4) or "").strip(),
                    "umv": str(g(5) or "").strip(),
                    "tipoMarca": str(g(6) or "").strip(),
                    "insignia": str(g(7) or "").strip(),
                    "loja": str(g(8) or "").strip(),
                    "pdPromo": r2(to_num(g(9))),
                    "pdPrat": r2(to_num(g(10))),
                    "pvpPromo": p_promo,
                    "pvpConvPromo": p_conv_promo,
                    "pvpPrat": p_prat,
                    "pvpConv": p_conv,
                    "descConc": str(g(15) or "").strip(),
                    "descObs": str(g(16) or "").strip(),
                    "diretor": str(g(17) or "").strip(),
                    "gestor": str(g(18) or "").strip(),
                    "codArea": to_int_or_str(g(19)),
                    "descArea": str(g(20) or "").strip(),
                    "codDiv": to_int_or_str(g(21)),
                    "descDiv": str(g(22) or "").strip(),
                    "codFam": to_int_or_str(g(23)),
                    "descFam": str(g(24) or "").strip(),
                    "codCat": to_int_or_str(g(25)),
                    "descCat": str(g(26) or "").strip(),
                    "codSub": to_int_or_str(g(27)),
                    "descSub": str(g(28) or "").strip(),
                })
    finally:
        wb.close()
    return artigos_map, externas


def cmd_parse_client(client_xlsx: str):
    artigos_map, externas = parse_client_workbook(client_xlsx)
    sys.stdout.write(json.dumps({
        "totalArtigos": len(artigos_map),
        "artigos": artigos_map,
        "totalRecolhasExternas": len(externas),
        "recolhasExternas": externas,
    }, ensure_ascii=False))


def cmd_build_dados_shopping(payload_json: str, out_xlsx: str):
    with open(payload_json, "r", encoding="utf-8") as f:
        data = json.load(f)

    semana = str(data.get("semana", ""))
    raw_labels = data.get("historicoSemanasLabels")
    if raw_labels and len(raw_labels) > 0:
        hist_semanas = [str(s) for s in raw_labels]
    else:
        hist_semanas = [f"W-{i}" for i in range(7, 0, -1)]
    n_hist = len(hist_semanas)

    aprovadas = data.get("aprovadas", [])
    alertas = data.get("alertas", [])

    wb = openpyxl.Workbook(write_only=True)
    ws = wb.create_sheet("LISTA DETALHADA LEVANTAMENTOS")
    headers_lista = [
        "Semana", "Dia", "Descricao Categoria", "Cod. Artigo", "Descricao Artigo", "UMV",
        "Marca Shopping", "Descrição insignia", "Descrição de Loja", "Cabaz",
        "PVP Conc. c/ Promo", "PVP Conc. Convertido c/ Promo",
        "PVP Conc. Prateleira", "PVP Conc. Convertido", "Fator Conversão",
        "Desc Artigo Concorrente", "Promoção", "Desc_OBS",
        "Nome Director", "Nome Category Manager",
        "Codigo Area", "Descricao Area", "Codigo Divisao", "Descricao Divisao",
        "Codigo Familia", "Descricao Familia", "Codigo Categoria", "Descricao Categoria",
        "Codigo Sub Categoria", "Descricao Sub Categoria",
        "Shopper", "PVP PD Prateleira", "PVP PD Promoção",
        "Índice Regular", "Índice Promo", "Alerta Reanálise",
        # Colunas adicionais de auditoria de conversão, peso variável, unidades e histórico (37..50)
        "Peso Variável (Shopper)", "PV Permitido (Tabela)",
        "Unid./Conteúdo Shopper", "Pack Shopper",
        "Qtd. Conc. (Tabela)", "Qtd. PD (Tabela)",
        "Fator Tabela (AC)", "Rácio Qtd (PD/Conc)", "Origem Conversão",
        *[f"Hist. {s}" for s in hist_semanas],
        "Mediana Histórica (Cod+UMV+Marca)",
    ]
    ws.append(headers_lista)

    indices_reg = []
    outliers_rows = []
    pv_conv_audit_rows = []
    resumo_grp = defaultdict(lambda: {"n": 0, "sum_prat": 0.0, "sum_conv": 0.0, "promo": 0, "pv": 0, "shoppers": set()})

    for r in aprovadas:
        p_promo = r.get("pvpPromo")
        p_conv_promo = r.get("pvpConvPromo")
        p_prat = r.get("pvpPrat")
        p_conv = r.get("pvpConv")
        fator = r.get("fator")
        fator_tab = r.get("fatorTabela")
        racio_qtd = r.get("racioUnidadesTabela")
        origem_conv = r.get("origemConversao") or ""
        pv_shopper = bool(r.get("pesoVariavel"))
        pv_tabela = bool(r.get("pesoVariavelPermitido"))
        cont_liq = r.get("conteudoLiquido") or ""
        pack_val = r.get("pack") or "UN"
        qtd_conc = r.get("qtdConcTabela") or ""
        qtd_pd = r.get("qtdPdTabela") or ""
        hist_vals = list(r.get("historicoPrecos") or [])
        while len(hist_vals) < n_hist:
            hist_vals = [None] + hist_vals
        hist_vals = hist_vals[-n_hist:]
        med_hist = r.get("medianaHistorica")

        pd_prat = r.get("pdPrat")
        pd_promo = r.get("pdPromo")
        idx_reg = (pd_prat / p_conv) if (pd_prat and p_conv and pd_prat > 0.05 and p_conv > 0) else None
        idx_prm = (pd_promo / p_conv_promo) if (pd_promo and p_conv_promo and pd_promo > 0.05 and p_conv_promo > 0) else None
        alerta_idx = r.get("notaConversao") or ""
        if pd_prat is not None and pd_prat <= 0.05:
            alerta_idx = "PREÇO PD INVÁLIDO (<=0.05€)"
        elif idx_reg is not None:
            indices_reg.append(idx_reg)
            if idx_reg <= 0.60:
                alerta_idx = f"ÍNDICE BAIXO ({idx_reg*100:.1f}%)"
                outliers_rows.append((r, idx_reg, alerta_idx))
            elif idx_reg >= 2.00:
                alerta_idx = f"ÍNDICE ALTO ({idx_reg*100:.1f}%)"
                outliers_rows.append((r, idx_reg, alerta_idx))

        if (
            pv_shopper
            or pv_tabela
            or bool(r.get("revisaoConversao"))
            or (fator_tab is not None and fator is not None and abs(float(fator) - float(fator_tab)) > 0.015)
        ):
            pv_conv_audit_rows.append(r)

        tem_promo = bool(r.get("temPromocao")) or bool(r.get("temDesconto"))
        gk = (r.get("insignia") or "", r.get("loja") or "", r.get("cabaz") or "Central")
        g = resumo_grp[gk]
        g["n"] += 1
        g["sum_prat"] += float(p_prat or 0.0)
        g["sum_conv"] += float(p_conv or 0.0)
        if tem_promo:
            g["promo"] += 1
        if pv_shopper:
            g["pv"] += 1
        if r.get("shopper"):
            g["shoppers"].add(str(r.get("shopper")))

        sem_val = int(semana) if semana.isdigit() else semana
        dia_s = str(r.get("dia") or "")
        dia_val = int(dia_s) if dia_s.isdigit() else dia_s

        ws.append([
            sem_val, dia_val, r.get("categoria") or "", code_excel_val(r.get("codArtigo")),
            r.get("descArtigo") or "", r.get("umv") or "UN", r.get("tipoMarca") or "",
            r.get("insignia") or "", r.get("loja") or "", r.get("cabaz") or "Central",
            p_promo, p_conv_promo, p_prat, p_conv, fator,
            r.get("descConc") or None, "Promoção" if tem_promo else None, r.get("observacoes") or None,
            r.get("diretor") or None, r.get("gestor") or None,
            to_int_or_str(r.get("codArea")), r.get("descArea") or None,
            to_int_or_str(r.get("codDiv")), r.get("descDiv") or None,
            to_int_or_str(r.get("codFam")), r.get("descFam") or None,
            to_int_or_str(r.get("codCat")), r.get("descCat") or r.get("categoria") or None,
            to_int_or_str(r.get("codSub")), r.get("descSub") or None,
            r.get("shopper") or "", pd_prat, pd_promo,
            round(idx_reg, 4) if idx_reg is not None else None,
            round(idx_prm, 4) if idx_prm is not None else None,
            alerta_idx or None,
            "Sim" if pv_shopper else "Não",
            "Sim" if pv_tabela else "Não",
            cont_liq or None,
            pack_val or None,
            qtd_conc or None,
            qtd_pd or None,
            fator_tab,
            racio_qtd,
            origem_conv or None,
            *hist_vals,
            med_hist,
        ])

    ws_idx = wb.create_sheet("REANÁLISE DE ÍNDICES")
    ws_idx.append(["RELATÓRIO DE AUDITORIA E REANÁLISE DE ÍNDICES DE PREÇO"])
    ws_idx.append([])
    med_s = f"{statistics.median(indices_reg)*100:.1f}%" if indices_reg else "N/A"
    avg_s = f"{statistics.mean(indices_reg)*100:.1f}%" if indices_reg else "N/A"
    low_n = sum(1 for _, ix, _ in outliers_rows if ix <= 0.60)
    high_n = sum(1 for _, ix, _ in outliers_rows if ix >= 2.00)
    ws_idx.append(["Total Recolhas c/ Preço PD", "Mediana Índice Regular", "Média Índice Regular", "Outliers Baixos (<=60%)", "Outliers Altos (>=200%)"])
    ws_idx.append([len(indices_reg), med_s, avg_s, low_n, high_n])
    ws_idx.append([])
    ws_idx.append([
        "Cod. Artigo", "Descrição Artigo", "UMV", "Marca", "Insígnia", "Loja", "Shopper",
        "PV Shopper", "PV Tabela", "Unid. Shopper", "Qtd. Conc. (Tab)", "Qtd. PD (Tab)",
        "PVP Prat.", "Fator Tabela", "Fator Aplicado", "Origem Conversão",
        "PVP Conv.", "PVP PD Prat.", "Índice Regular (%)",
        "Histórico (Cod+UMV+Marca)", "Alerta",
    ])
    for r, ix, al in outliers_rows:
        ws_idx.append([
            code_excel_val(r.get("codArtigo")), r.get("descArtigo"), r.get("umv") or "UN", r.get("tipoMarca") or "",
            r.get("insignia"), r.get("loja"), r.get("shopper"),
            "Sim" if r.get("pesoVariavel") else "Não",
            "Sim" if r.get("pesoVariavelPermitido") else "Não",
            r.get("conteudoLiquido") or None,
            r.get("qtdConcTabela") or None,
            r.get("qtdPdTabela") or None,
            r.get("pvpPrat"), r.get("fatorTabela"), r.get("fator"), r.get("origemConversao") or None,
            r.get("pvpConv"), r.get("pdPrat"),
            round(ix * 100.0, 1), r.get("historicoResumo") or None, al,
        ])

    ws_res = wb.create_sheet("RESUMO DE RECOLHAS")
    ws_res.append([
        "Insígnia", "Loja", "Cabaz", "Artigos Válidos",
        "Média PVP Prat.", "Média PVP Conv.", "Artigos em Promo", "Artigos Peso Variável", "Shoppers",
    ])
    for (ins, loja, cab), g in sorted(resumo_grp.items()):
        n = g["n"] or 1
        ws_res.append([
            ins, loja, cab, g["n"],
            r2(g["sum_prat"] / n), r2(g["sum_conv"] / n),
            g["promo"], g["pv"], ", ".join(sorted(g["shoppers"])),
        ])

    ws_alt = wb.create_sheet("CONTROLO ERROS")
    ws_alt.append([
        "ID Recolha", "Severidade", "Tipo Erro", "Cod. Artigo", "Descricao Artigo",
        "UMV", "Tipo Marca", "Insígnia", "Loja", "Shopper",
        "PV Shopper", "PV Tabela", "Unid./Conteúdo Shopper", "Pack",
        "Qtd. Conc. (Tabela)", "Qtd. PD (Tabela)",
        "PVP Prateleira", "Fator Tabela (AC)", "Fator Aplicado", "Origem Conversão",
        "PVP Convertido",
        *[f"Hist. {s}" for s in hist_semanas],
        "Mediana Histórica",
        "PVP Ref. / PD", "Variação / Índice %", "Diagnóstico", "Desc. Artigo Concorrente",
    ])
    for a in alertas:
        ah = list(a.get("historicoPrecos") or [])
        while len(ah) < n_hist:
            ah = [None] + ah
        ah = ah[-n_hist:]
        ws_alt.append([
            a.get("recolhaId"), a.get("severidade"), a.get("tipoErro"),
            code_excel_val(a.get("codArtigo")), a.get("descricaoArtigo"),
            a.get("umv") or "UN", a.get("tipoMarca") or "",
            a.get("insignia"), a.get("loja"), a.get("shopper"),
            "Sim" if a.get("pesoVariavel") else "Não",
            "Sim" if a.get("pesoVariavelPermitido") else "Não",
            a.get("conteudoLiquido") or None, a.get("pack") or None,
            a.get("qtdConcTabela") or None, a.get("qtdPdTabela") or None,
            a.get("pvpPrateleira"), a.get("fatorTabela"), a.get("fator"), a.get("origemConversao") or None,
            a.get("pvpPromoConvertido") if a.get("pvpPromoConvertido") is not None else a.get("pvpConvertido"),
            *ah,
            a.get("medianaHistorica"),
            a.get("pvpRefAnterior"), a.get("variacaoPct"),
            a.get("diagnostico"), a.get("descricaoArtigoConcorrente") or None,
        ])

    ws_pv = wb.create_sheet("AUDITORIA CONVERSÕES & PV")
    ws_pv.append([
        "ID Recolha", "Cod. Artigo", "Descrição Artigo", "UMV", "Tipo Marca",
        "Insígnia", "Loja", "Shopper", "Desc. Artigo Concorrente",
        "PV Shopper", "PV Permitido (Tabela)",
        "Unid./Conteúdo Shopper", "Pack",
        "Qtd. Conc. (Tabela)", "Qtd. PD (Tabela)", "Rácio Qtd (PD/Conc)",
        "Fator Tabela (AC)", "Fator Aplicado", "Origem Conversão",
        "PVP Prateleira", "PVP Convertido",
        *[f"Hist. {s}" for s in hist_semanas],
        "Mediana Histórica", "Nota / Diagnóstico",
    ])
    for r in pv_conv_audit_rows:
        rh = list(r.get("historicoPrecos") or [])
        while len(rh) < n_hist:
            rh = [None] + rh
        rh = rh[-n_hist:]
        ws_pv.append([
            r.get("id"), code_excel_val(r.get("codArtigo")), r.get("descArtigo"),
            r.get("umv") or "UN", r.get("tipoMarca") or "",
            r.get("insignia"), r.get("loja"), r.get("shopper"), r.get("descConc") or None,
            "Sim" if r.get("pesoVariavel") else "Não",
            "Sim" if r.get("pesoVariavelPermitido") else "Não",
            r.get("conteudoLiquido") or None, r.get("pack") or None,
            r.get("qtdConcTabela") or None, r.get("qtdPdTabela") or None, r.get("racioUnidadesTabela"),
            r.get("fatorTabela"), r.get("fator"), r.get("origemConversao") or None,
            r.get("pvpPrat"), r.get("pvpConvPromo") if r.get("pvpConvPromo") is not None else r.get("pvpConv"),
            *rh,
            r.get("medianaHistorica"), r.get("notaConversao") or None,
        ])

    wb.save(out_xlsx)
    sys.stdout.write(json.dumps({
        "ok": True,
        "rows": len(aprovadas),
        "auditoriaConversoesRows": len(pv_conv_audit_rows),
    }, ensure_ascii=False))


def to_60_col_row(semana_default: str, r: dict) -> list:
    row = [None] * 60
    sem_s = str(r.get("semana") or semana_default)
    dia_s = str(r.get("dia") or "")
    row[1] = int(sem_s) if sem_s.isdigit() else sem_s
    row[2] = int(dia_s) if dia_s.isdigit() else dia_s
    row[3] = r.get("categoria") or None
    row[4] = code_excel_val(r.get("codArtigo"))
    row[5] = r.get("descArtigo") or None
    row[6] = r.get("umv") or "UN"
    row[7] = r.get("tipoMarca") or None
    row[8] = r.get("insignia") or None
    row[10] = r.get("loja") or None
    row[14] = r.get("pvpPromo")
    row[15] = r.get("pvpConvPromo")
    row[20] = r.get("pvpPrat")
    row[21] = r.get("pvpConv")
    row[24] = r.get("descConc") or None

    if "descObs" in r:
        obs_ext = str(r.get("descObs") or "").strip()
        if obs_ext.upper() in ("PROMOÇÃO", "FOLHETO"):
            row[26] = obs_ext
        elif r.get("pvpConvPromo") is not None and r.get("pvpConv") is not None and r.get("pvpConvPromo") < r.get("pvpConv") - 0.001:
            row[26] = "Promoção"
        else:
            row[26] = None
    else:
        tem_promo_flag = bool(r.get("temPromocao")) or bool(r.get("temDesconto"))
        if tem_promo_flag or (r.get("pvpConvPromo") is not None and r.get("pvpConv") is not None and r.get("pvpConvPromo") < r.get("pvpConv") - 0.001):
            row[26] = "Promoção"
        else:
            row[26] = None

    row[27] = r.get("diretor") or None
    row[28] = r.get("gestor") or None
    row[29] = to_int_or_str(r.get("codArea"))
    row[30] = r.get("descArea") or None
    row[31] = to_int_or_str(r.get("codDiv"))
    row[32] = r.get("descDiv") or None
    row[33] = to_int_or_str(r.get("codFam"))
    row[34] = r.get("descFam") or None
    row[35] = to_int_or_str(r.get("codCat"))
    row[36] = r.get("descCat") or r.get("categoria") or None
    row[37] = to_int_or_str(r.get("codSub"))
    row[38] = r.get("descSub") or None
    row[51] = r.get("pdPromo")
    row[52] = r.get("pdPrat")
    return row


def finalize_60_col_rows(lista_rows: list[list]) -> list[list]:
    """Calcula todas as 15 colunas derivadas (A, J, X, AN, AO, AW..AY, BB..BH) da LISTA (60 colunas)."""
    out_56 = grs.linhas_lista(lista_rows)
    out_60 = []
    for base in out_56:
        row = [grs.limpar(v) for v in base] + [None, None, None, None]
        p_val = to_num(row[15])    # P: PVP Conc. Convertido c/ Promo
        v_val = to_num(row[21])    # V: PVP Conc. Convertido
        aa_val = row[26]           # AA: Desc_OBS
        az_val = to_num(row[51])   # AZ: PVP PD c/ Promo
        ba_val = to_num(row[52])   # BA: PVP PD Prateleira
        row[56] = (az_val / p_val) if (az_val is not None and p_val is not None and p_val != 0) else None  # BE: Indice Promo
        row[57] = (ba_val / v_val) if (ba_val is not None and v_val is not None and v_val != 0) else None  # BF: Indice Prateleria
        row[58] = aa_val                                                                                   # BG: Promo
        row[59] = 1 if (p_val is not None and v_val is not None and abs(p_val - v_val) < 1e-6) else 0      # BH: Dif
        out_60.append(row)
    return out_60


def sumif_ratio(pvp_clean: list[dict], key_col: str, key_val: str, num_col: str, den_col: str):
    kv = ustr(key_val)
    num_s = 0.0
    den_s = 0.0
    for r in pvp_clean:
        if ustr(r.get(key_col)) == kv:
            num_s += fnum(r.get(num_col))
            den_s += fnum(r.get(den_col))
    if den_s == 0.0:
        return None, None, None
    return (num_s / den_s), num_s, den_s


def escrever_relatorio_completo_10_folhas(
    out_xlsx: str,
    semana: str,
    linhas_pvp: list[dict],
    lista_rows_raw: list[list],
    artigos_list: list[dict],
):
    sem_int = int(semana) if semana.isdigit() else semana
    pvp_clean = [{k: grs.limpar(v) for k, v in R.items()} for R in linhas_pvp]

    # Construir listas canónicas + quaisquer novos valores do universo da semana
    areas = list(CANONICAL_AREAS)
    seen_area_desc = {ustr(desc) for _, desc in areas}
    for a in artigos_list:
        ca = to_int_or_str(a.get("cod_area"))
        da = str(a.get("desc_area") or "").strip()
        if da and ustr(da) not in seen_area_desc:
            seen_area_desc.add(ustr(da))
            areas.append((ca or "", da))

    directors = list(CANONICAL_DIRECTORS)
    seen_dirs = {ustr(d) for d in directors}
    for a in artigos_list:
        d = str(a.get("diretor") or "").strip()
        if d and ustr(d) not in seen_dirs:
            seen_dirs.add(ustr(d))
            directors.append(d)

    gestores = list(CANONICAL_GESTORES)
    seen_gests = {ustr(g) for g in gestores}
    for a in artigos_list:
        g = str(a.get("gestor") or "").strip()
        if g and ustr(g) not in seen_gests:
            seen_gests.add(ustr(g))
            gestores.append(g)

    # Pré-calcular SHOPPING AREA (necessário também para o bloco topo de SHOPPING)
    area_rows = []
    area_totals_by_ins = {ins: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0] for ins, *_ in INS_SPECS}  # P, Q, R, S, T, U
    pereciveis_by_ins = {}

    for cod_a, desc_a in areas:
        for ins, nums, dens, _ in INS_SPECS:
            e_v, p_v, s_v = sumif_ratio(pvp_clean, "D", desc_a, nums[0], dens[0])
            f_v, q_v, t_v = sumif_ratio(pvp_clean, "D", desc_a, nums[1], dens[1])
            g_v, r_v, u_v = sumif_ratio(pvp_clean, "D", desc_a, nums[2], dens[2])
            if e_v is None:
                p_v = s_v = None
            else:
                area_totals_by_ins[ins][0] += p_v
                area_totals_by_ins[ins][3] += s_v
            if f_v is None:
                q_v = t_v = None
            else:
                area_totals_by_ins[ins][1] += q_v
                area_totals_by_ins[ins][4] += t_v
            if g_v is None:
                r_v = u_v = None
            else:
                area_totals_by_ins[ins][2] += r_v
                area_totals_by_ins[ins][5] += u_v
            if str(cod_a) == "1002" or ustr(desc_a) == "PERECIVEIS ESPECIALIZADOS":
                pereciveis_by_ins[ins] = e_v
            row = [None] * 21
            row[1] = cod_a
            row[2] = desc_a
            row[3] = ins
            row[4], row[5], row[6] = e_v, f_v, g_v
            row[15], row[16], row[17] = p_v, q_v, r_v
            row[18], row[19], row[20] = s_v, t_v, u_v
            area_rows.append(row)

    wb = openpyxl.Workbook(write_only=True)

    # ------------------------------------------------------------------ 1) SHOPPING
    ws_sh = wb.create_sheet("SHOPPING")
    ws_sh.append([])  # Row 1
    ws_sh.append(["TOTAL", "ÍNDICE COM PROMOÇÕES"])  # Row 2
    ws_sh.append(["NORTE", "Índice", "Índice MDD", "Índice MDF", "Índice Perecíveis"])  # Row 3
    for ins, *_ in INS_SPECS:
        P, Q, R_, S, T, U = area_totals_by_ins[ins]
        ws_sh.append([
            ins,
            (P / S) if S else None,
            (Q / T) if T else None,
            (R_ / U) if U else None,
            pereciveis_by_ins.get(ins),
        ])
    for _ in range(3):
        ws_sh.append([])  # Rows 10..12

    # Bloco HEL Total (Rows 13..20)
    ws_sh.append(["TOTAL", "# artigos PD COM PROMO vs CONCORRENTE (HEL)"])  # Row 13
    ws_sh.append(["NORTE", "HIGH", "EQUAL", "LOW"])  # Row 14
    hel_totals = {}
    for ins, _, _, hel_col in INS_SPECS:
        h_c = sum(1 for r in pvp_clean if ustr(r.get(hel_col)) == "HIGH")
        e_c = sum(1 for r in pvp_clean if ustr(r.get(hel_col)) == "EQUAL")
        l_c = sum(1 for r in pvp_clean if ustr(r.get(hel_col)) == "LOW")
        tot_c = h_c + e_c + l_c
        hel_totals[ins] = (h_c, e_c, l_c, tot_c)
        ws_sh.append([ins, h_c, e_c, l_c, tot_c])
    ws_sh.append([])  # Row 21
    ws_sh.append([])  # Row 22

    # Bloco % HEL Total (Rows 23..30)
    ws_sh.append(["TOTAL", "HEL"])  # Row 23
    ws_sh.append(["NORTE", "HIGH", "EQUAL", "LOW"])  # Row 24
    for ins, *_ in INS_SPECS:
        h_c, e_c, l_c, tot_c = hel_totals[ins]
        ws_sh.append([
            ins,
            (h_c / tot_c) if tot_c else None,
            (e_c / tot_c) if tot_c else None,
            (l_c / tot_c) if tot_c else None,
        ])
    ws_sh.append([])  # Row 31
    ws_sh.append([None, "HIGH", "PD mais caro que o concorrente"])  # Row 32
    ws_sh.append([None, "EQUAL", "PD igual ao concorrente"])  # Row 33
    ws_sh.append([None, "LOW", "PD mais barato que o concorrente"])  # Row 34
    ws_sh.append([])  # Row 35
    ws_sh.append([])  # Row 36

    def append_hel_breakdown(people: list[str], col_cnt: str, col_lidl: str, col_mcd: str):
        # Pré-indexar contagens O(N)
        cnt_counts = defaultdict(int)
        lidl_counts = defaultdict(int)
        mcd_counts = defaultdict(int)
        for r in pvp_clean:
            if r.get(col_cnt):
                cnt_counts[ustr(r.get(col_cnt))] += 1
            if r.get(col_lidl):
                lidl_counts[ustr(r.get(col_lidl))] += 1
            if r.get(col_mcd):
                mcd_counts[ustr(r.get(col_mcd))] += 1

        ws_sh.append([
            "CNT", "# artigos PD COM PROMO vs CONCORRENTE (HEL)", None, None, None,
            "LIDL", "# artigos PD COM PROMO vs CONCORRENTE (HEL)", None, None, None,
            "MERCADONA", "# artigos PD COM PROMO vs CONCORRENTE (HEL)",
        ])
        ws_sh.append([
            None, "HIGH", "EQUAL", "LOW", None,
            None, "HIGH", "EQUAL", "LOW", None,
            None, "HIGH", "EQUAL", "LOW",
        ])

        rows_data = []
        sums = [0] * 12  # ch, ce, cl, ct, lh, le, ll, lt, mh, me, ml, mt
        for p in people:
            pu = ustr(p)
            ch, ce, cl = cnt_counts["HIGH" + pu], cnt_counts["EQUAL" + pu], cnt_counts["LOW" + pu]
            ct = ch + ce + cl
            lh, le, ll = lidl_counts["HIGH" + pu], lidl_counts["EQUAL" + pu], lidl_counts["LOW" + pu]
            lt = lh + le + ll
            mh, me, ml = mcd_counts["HIGH" + pu], mcd_counts["EQUAL" + pu], mcd_counts["LOW" + pu]
            mt = mh + me + ml
            vals = [ch, ce, cl, ct, lh, le, ll, lt, mh, me, ml, mt]
            for i in range(12):
                sums[i] += vals[i]
            rows_data.append((p, vals))
            ws_sh.append([p, ch, ce, cl, ct, p, lh, le, ll, lt, p, mh, me, ml, mt])

        ws_sh.append([
            None, sums[0], sums[1], sums[2], sums[3],
            None, sums[4], sums[5], sums[6], sums[7],
            None, sums[8], sums[9], sums[10], sums[11],
        ])
        ws_sh.append([])

        # Bloco %
        ws_sh.append([
            "CNT", "% artigos PD COM PROMO vs CONCORRENTE (HEL)", None, None, None,
            "LIDL", "% artigos PD COM PROMO vs CONCORRENTE (HEL)", None, None, None,
            "MERCADONA", "% artigos PD COM PROMO vs CONCORRENTE (HEL)",
        ])
        ws_sh.append([
            None, "HIGH", "EQUAL", "LOW", None,
            None, "HIGH", "EQUAL", "LOW", None,
            None, "HIGH", "EQUAL", "LOW",
        ])

        def pct_triplet(h, e, lw, tot):
            if not tot:
                return [None, None, None]
            return [h / tot, e / tot, lw / tot]

        for p, v in rows_data:
            c_pct = pct_triplet(v[0], v[1], v[2], v[3])
            l_pct = pct_triplet(v[4], v[5], v[6], v[7])
            m_pct = pct_triplet(v[8], v[9], v[10], v[11])
            ws_sh.append([p, *c_pct, None, p, *l_pct, None, p, *m_pct])

        c_sp = pct_triplet(sums[0], sums[1], sums[2], sums[3])
        l_sp = pct_triplet(sums[4], sums[5], sums[6], sums[7])
        m_sp = pct_triplet(sums[8], sums[9], sums[10], sums[11])
        ws_sh.append([None, *c_sp, None, None, *l_sp, None, None, *m_sp])

    # Diretores (IW, JL, JQ) + linha vazia + Gestores (KJ, KY, LD)
    append_hel_breakdown(directors, "IW", "JL", "JQ")
    ws_sh.append([])
    append_hel_breakdown(gestores, "KJ", "KY", "LD")

    # ------------------------------------------------------------------ 2) SHOPPING AREA
    ws_sa = wb.create_sheet("SHOPPING AREA")
    r1_sa = [None] * 21
    r1_sa[15:21] = ["para total", "para mpp", "para fornece", "para total", "para mpp", "para fornece"]
    ws_sa.append(r1_sa)
    r2_sa = [None] * 21
    r2_sa[1:7] = ["Cod Area", "Desc Area", "Insignia", "Índice c/ Promoções", "Índice c/ Promoções - MDD", "Índice c/ Promoções - MDF"]
    r2_sa[15:21] = ["Total", "MDD", "MDF", "Total", "MDD", "MDF"]
    ws_sa.append(r2_sa)
    for row in area_rows:
        ws_sa.append(row)

    # ------------------------------------------------------------------ 3) SHOPPING DIRECTOR
    ws_sd = wb.create_sheet("SHOPPING DIRECTOR")
    ws_sd.append([])
    ws_sd.append([None, "Semana", "Nome Director", "Insignia", "Índice c/ Promoções", "Índice c/ Promoções - MDD", "Índice c/ Promoções - MDF"])
    for d_name in directors:
        for ins, nums, dens, _ in INS_SPECS:
            e_v, _, _ = sumif_ratio(pvp_clean, "GA", d_name, nums[0], dens[0])
            f_v, _, _ = sumif_ratio(pvp_clean, "GA", d_name, nums[1], dens[1])
            g_v, _, _ = sumif_ratio(pvp_clean, "GA", d_name, nums[2], dens[2])
            ws_sd.append([None, sem_int, d_name, ins, e_v, f_v, g_v])

    # ------------------------------------------------------------------ 4) SHOPPING GEST CAT
    ws_sg = wb.create_sheet("SHOPPING GEST CAT")
    ws_sg.append([])
    ws_sg.append([None, "Semana", "Nome Gestor de Categoria", "Insignia", "Índice c/ Promoções", "Índice c/ Promoções - MDD", "Índice c/ Promoções - MDF"])
    for g_name in gestores:
        for ins, nums, dens, _ in INS_SPECS:
            e_v, _, _ = sumif_ratio(pvp_clean, "FZ", g_name, nums[0], dens[0])
            f_v, _, _ = sumif_ratio(pvp_clean, "FZ", g_name, nums[1], dens[1])
            g_v, _, _ = sumif_ratio(pvp_clean, "FZ", g_name, nums[2], dens[2])
            ws_sg.append([None, sem_int, g_name, ins, e_v, f_v, g_v])

    # ------------------------------------------------------------------ 5) PVP POR ARTIGO PROMO="_"
    ws_pvp = wb.create_sheet(grs.SHEET_PVP)
    maxc = cidx("LE")
    hdr = [None] * maxc
    for c, h in grs.HEADERS.items():
        hdr[cidx(c) - 1] = h
    ws_pvp.append(hdr)
    for R in pvp_clean:
        row = [None] * maxc
        for c, v in R.items():
            row[cidx(c) - 1] = v
        ws_pvp.append(row)

    # ------------------------------------------------------------------ 6) Peso
    ws_peso = wb.create_sheet("Peso")
    ws_peso.append([])
    ws_peso.append([None, None, "Report 1"])
    ws_peso.append([])
    ws_peso.append([
        None, "Cod. Área", "Desc. Área", "Cod. Divisão", "Divisão",
        "Codigo Familia", "Descrição Familia", "Codigo Categoria", "Categoria",
        "Codigo SubCategoria", "Sub-Categoria", "Descrição do Artigo", "PONDERADOR",
    ])
    sorted_peso = sorted(artigos_list, key=lambda x: fnum(x.get("peso")), reverse=True)
    for a in sorted_peso:
        ws_peso.append([
            None, to_int_or_str(a.get("cod_area")), a.get("desc_area"),
            to_int_or_str(a.get("cod_div")), a.get("div"),
            None, None, None, a.get("cat"),
            None, a.get("subcat"), a.get("desc"), to_num(a.get("peso")),
        ])

    # ------------------------------------------------------------------ 7) Preços Nacional
    ws_pn = wb.create_sheet("Preços Nacional")
    ws_pn.append([
        "Loja", "Artigo", "Descrição Artigo", "Unidade",
        "Sortido", "Dia da Recolha", "Preço na Organização de Vendas",
    ])
    for a in artigos_list:
        ws_pn.append([
            "655",
            code_excel_val(a.get("artigo")),
            a.get("desc"),
            a.get("umv") or "UN",
            "S",
            sem_int,
            r2(to_num(a.get("pd_prat"))),
        ])

    # ------------------------------------------------------------------ 8) LISTA DETALHADA LEVANTAMENTOS (60 colunas A..BH)
    lista_60 = finalize_60_col_rows(lista_rows_raw)
    ws_lista = wb.create_sheet(grs.SHEET_LISTA)
    ws_lista.append(LISTA_HEADERS_60)
    for row in lista_60:
        ws_lista.append(row)

    wb.save(out_xlsx)


def valid_pd_price(v):
    n = to_num(v)
    if n is None or n <= 0.02:
        return None
    return r2(n)


def cmd_build_relatorio_final(payload_json: str, client_xlsx: str, out_xlsx: str, hist_paths: list[str]):
    with open(payload_json, "r", encoding="utf-8") as f:
        data = json.load(f)

    semana = str(data.get("semana", ""))
    aprovadas = data.get("aprovadas", [])
    artigos_list_raw = grs.ler_artigos(client_xlsx)
    artigos_map, externas = parse_client_workbook(client_xlsx)

    padded = list(hist_paths[-7:])
    while len(padded) < 7:
        padded.insert(0, "-")

    hist_pvp = []
    for hp in padded:
        if hp and hp != "-" and os.path.exists(hp):
            hist_pvp.append(grs.ler_historico(hp))
        else:
            hist_pvp.append({})

    # Mapear preços PD brutos (incluindo 0,01 € placeholder SAP) para a LISTA DETALHADA,
    # tal como o VLOOKUP do relatório oficial; a exclusão de PD <= 0,02 € aplica-se na folha PVP
    # para não distorcer os índices SHOPPING, mantendo o universo integral de recolhas na LISTA.
    raw_pd_by_code = {}
    for a in artigos_list_raw:
        cod = norm_code(a.get("artigo"))
        if not cod or cod in raw_pd_by_code:
            continue
        prm_raw = r2(to_num(a.get("pd_promo")))
        prt_raw = r2(to_num(a.get("pd_prat")))
        if prm_raw is None and prt_raw is not None:
            prm_raw = prt_raw
        elif prt_raw is None and prm_raw is not None:
            prt_raw = prm_raw
        raw_pd_by_code[cod] = (prm_raw, prt_raw)

    for ext in externas:
        cod = ext["codArtigo"]
        am = artigos_map.get(cod)
        if cod in raw_pd_by_code:
            v_prm, v_prt = raw_pd_by_code[cod]
            if to_num(ext.get("pdPromo")) is None or (to_num(ext.get("pdPromo")) or 0) <= 0:
                ext["pdPromo"] = v_prm
            if to_num(ext.get("pdPrat")) is None or (to_num(ext.get("pdPrat")) or 0) <= 0:
                ext["pdPrat"] = v_prt
        if am:
            if not ext["diretor"]:
                ext["diretor"] = am["diretor"]
            if not ext["gestor"]:
                ext["gestor"] = am["gestor"]
            if not ext["tipoMarca"]:
                ext["tipoMarca"] = am["tipoMarca"]
            if not ext["umv"]:
                ext["umv"] = am["umv"]
            if not ext["categoria"]:
                ext["categoria"] = am["cat"]

    excluded_not_in_client = []
    lista_rows = []
    for r in aprovadas:
        cod = norm_code(r.get("codArtigo"))
        if artigos_map and cod not in artigos_map:
            if cod and cod not in excluded_not_in_client:
                excluded_not_in_client.append(cod)
            continue
        if cod in raw_pd_by_code:
            v_prm, v_prt = raw_pd_by_code[cod]
            cur_prm = to_num(r.get("pdPromo"))
            cur_prt = to_num(r.get("pdPrat"))
            if cur_prm is None or cur_prm <= 0 or cur_prt is None or cur_prt <= 0:
                r = dict(r)
                if cur_prm is None or cur_prm <= 0:
                    r["pdPromo"] = v_prm
                if cur_prt is None or cur_prt <= 0:
                    r["pdPrat"] = v_prt
        lista_rows.append(to_60_col_row(semana, r))

    for ext in externas:
        cod = ext["codArtigo"]
        if artigos_map and cod not in artigos_map:
            if cod and cod not in excluded_not_in_client:
                excluded_not_in_client.append(cod)
            continue
        lista_rows.append(to_60_col_row(semana, ext))

    codes_in_lista = {norm_code(lr[4]) for lr in lista_rows if len(lr) > 4 and lr[4] is not None}
    artigos_list_pvp = [a for a in artigos_list_raw if norm_code(a.get("artigo")) in codes_in_lista]

    linhas_pvp_raw = grs.gerar(lista_rows, artigos_list_pvp, hist_pvp, semana)
    pd_col_letter = grs.CUR_COL["PD"]
    linhas_pvp = []
    excluded_invalid_pd = []
    recovered_from_hist_pd = []
    for R in linhas_pvp_raw:
        cod = norm_code(R.get("J"))
        pd_eff = valid_pd_price(grs.limpar(R.get(pd_col_letter)))
        if pd_eff is None:
            if cod:
                excluded_invalid_pd.append(cod)
            continue
        linhas_pvp.append(R)

    artigos_list_aux = []
    for a in artigos_list_raw:
        cod = norm_code(a.get("artigo"))
        a_aux = dict(a)
        if cod in raw_pd_by_code:
            a_aux["pd_promo"], a_aux["pd_prat"] = raw_pd_by_code[cod]
        artigos_list_aux.append(a_aux)

    escrever_relatorio_completo_10_folhas(out_xlsx, semana, linhas_pvp, lista_rows, artigos_list_aux)
    sys.stdout.write(json.dumps({
        "ok": True,
        "sheets": [
            "SHOPPING", "SHOPPING AREA", "SHOPPING DIRECTOR", "SHOPPING GEST CAT",
            grs.SHEET_PVP, "Peso", "Preços Nacional", grs.SHEET_LISTA,
        ],
        "recolhasApp": len(aprovadas),
        "recolhasExternas": len(externas),
        "totalLista": len(lista_rows),
        "totalArtigosPvp": len(linhas_pvp),
        "recuperadosHistoricoPd": recovered_from_hist_pd,
        "excluidosPrecoPdInvalido": excluded_invalid_pd,
        "excluidosForaFicheiroCliente": excluded_not_in_client,
    }, ensure_ascii=False))


def main():
    if len(sys.argv) < 3:
        sys.stderr.write("Uso: compilar_portal.py <subcmd> ...\n")
        sys.exit(2)
    cmd = sys.argv[1]
    if cmd == "extract-ref":
        cmd_extract_ref(sys.argv[2:])
    elif cmd == "parse-client":
        cmd_parse_client(sys.argv[2])
    elif cmd == "build-dados-shopping":
        cmd_build_dados_shopping(sys.argv[2], sys.argv[3])
    elif cmd == "build-relatorio-final":
        cmd_build_relatorio_final(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5:])
    else:
        sys.stderr.write(f"Subcomando desconhecido: {cmd}\n")
        sys.exit(2)


if __name__ == "__main__":
    main()
