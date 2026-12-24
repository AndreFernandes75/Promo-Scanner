#!/usr/bin/env python3
"""
gerar_relatorio_semanal.py
==========================

Gera a folha `PVP POR ARTIGO PROMO="_"` (a que o Power BI carrega) do
RELATORIO_semanaXX_2026_mudança.xlsx, reproduzindo em Python as fórmulas do
livro Excel atual. Escreve só valores (sem fórmulas).

Entradas:
  --lista      xlsx com a folha 'LISTA DETALHADA LEVANTAMENTOS' (recolhas finais
               corrigidas: nossas + cliente), no layout do RELATORIO.
  --artigos    ficheiro da cliente com a folha 'PVP POR ARTIGO COM PROMO'
               (universo de artigos, PONDERADOR, preços PD).
  --historico  7 ficheiros (RELATORIO ou saídas anteriores deste script), da
               semana mais antiga (-> colunas X9) para a mais recente (-> X15).
  --semana     ex.: 202648
  --saida      xlsx a gerar.

Não acede a nenhuma base de dados. Na integração com o backoffice, a LISTA
virá da BD DEV + upload da cliente; as regras de cálculo são as mesmas.
"""
from __future__ import annotations

import argparse
import math
import sys
from collections import defaultdict

import openpyxl
from openpyxl.utils import column_index_from_string as cidx

SHEET_LISTA = "LISTA DETALHADA LEVANTAMENTOS"
SHEET_LISTA_HIST = "LISTA HISTORICO"
SHEET_PVP = 'PVP POR ARTIGO PROMO="_"'
SHEET_ARTIGOS = "PVP POR ARTIGO COM PROMO"

# Colunas da LISTA (layout do RELATORIO, base 0)
L_E, L_G, L_H, L_I = 4, 6, 7, 8          # artigo, UMV, marca shopping, insígnia
L_P, L_V = 15, 21                        # conv c/ promo, conv prateleira
L_Y, L_Z, L_AA, L_AB = 24, 25, 26, 27    # desc conc, convertido?, Desc_OBS, diretor
L_AZ, L_BA = 51, 52                      # PVP PD c/ promo, PVP PD prateleira

# Concorrentes: (prefixo, chave insígnia p/ MINIFS, coluna atual, col. histórico na folha anterior)
CONC = [
    ("CNT", "CONTINENTE", "AF"),
    ("LIDL", "LIDL", "BH"),
    ("MCD", "MERCADONA", "CJ"),
    ("AUCHAN", "AUCHAN", "DM"),
    ("ITM", "INTERMARCHÉ", "EE"),
    ("ALDI", "ALDI", "EW"),
]
HIST_COLS = {  # prefixo -> letras das 7 colunas históricas na folha PVP
    "PD": ["M", "N", "O", "P", "Q", "R", "S"],
    "CNT": ["W", "X", "Y", "Z", "AA", "AB", "AC"],
    "LIDL": ["AZ", "BA", "BB", "BC", "BD", "BE", "BF"],
    "MCD": ["CC", "CD", "CE", "CF", "CG", "CH", "CI"],
    "AUCHAN": ["DF", "DG", "DH", "DI", "DJ", "DK", "DL"],
    "ITM": ["DX", "DY", "DZ", "EA", "EB", "EC", "ED"],
    "ALDI": ["EP", "EQ", "ER", "ES", "ET", "EU", "EV"],
}
CUR_COL = {"PD": "U", "CNT": "AF", "LIDL": "BH", "MCD": "CJ", "AUCHAN": "DM", "ITM": "EE", "ALDI": "EW"}

# Cabeçalhos da folha PVP tal como o Power BI os vê (valores em cache do RELATORIO W48)
HEADERS = {'A': 'CHAVE_RELACIONAL', 'B': 'Gestor de Categoria', 'C': 'Cod. Área', 'D': 'Desc. Área', 'E': 'Cod. Divisão', 'F': 'Divisão', 'G': 'Categoria', 'H': 'Sub-Categoria', 'I': 'Tipo de Marca', 'J': 'Cod. Artigo', 'K': 'Descrição do Artigo', 'L': 'UMV', 'M': 'PD9', 'N': 'PD10', 'O': 'PD11', 'P': 'PD12', 'Q': 'PD13', 'R': 'PD14', 'S': 'PD15', 'U': 'PD', 'W': 'CNT9', 'X': 'CNT10', 'Y': 'CNT11', 'Z': 'CNT12', 'AA': 'CNT13', 'AB': 'CNT14', 'AC': 'CNT15', 'AF': 'CNT', 'AG': 'Preço CNT convertido? ', 'AH': 'descrição artigo concorrente', 'AI': 'VAR PD CNT', 'AK': 'Continente', 'AN': 'LojaCNT2', 'AP': 'CNT-HEL9', 'AQ': 'CNT-HEL10', 'AR': 'CNT-HEL11', 'AS': 'CNT-HEL12', 'AT': 'CNT-HEL13', 'AU': 'CNT-HEL14', 'AV': 'CNT-HEL15', 'AW': 'CNT-HEL16', 'AX': 'Nº SEMANAS HEL - CNT', 'AZ': 'LIDL9', 'BA': 'LIDL10', 'BB': 'LIDL11', 'BC': 'LIDL12', 'BD': 'LIDL13', 'BE': 'LIDL14', 'BF': 'LIDL15', 'BH': 'LIDL', 'BJ': 'Preço LIDL convertido? ', 'BK': 'descrição artigo concorrente', 'BL': 'VAR PD LIDL', 'BS': 'LIDL-HEL9', 'BT': 'LIDL-HEL10', 'BU': 'LIDL-HEL11', 'BV': 'LIDL-HEL12', 'BW': 'LIDL-HEL13', 'BX': 'LIDL-HEL14', 'BY': 'LIDL-HEL15', 'BZ': 'LIDL-HEL16', 'CA': 'Nº SEMANAS HEL - LIDL', 'CC': 'MCD9', 'CD': 'MCD10', 'CE': 'MCD11', 'CF': 'MCD12', 'CG': 'MCD13', 'CH': 'MCD14', 'CI': 'MCD15', 'CJ': 'MCD', 'CM': 'Preço MERCAD convertido? ', 'CN': 'descrição artigo concorrente', 'CO': 'VAR PD MCD', 'CQ': 'MERCADONA', 'CT': 'Rio de Mouro', 'CV': 'MCD-HEL9', 'CW': 'MCD-HEL10', 'CX': 'MCD-HEL11', 'CY': 'MCD-HEL12', 'CZ': 'MCD-HEL13', 'DA': 'MCD-HEL14', 'DB': 'MCD-HEL15', 'DC': 'MCD-HEL16', 'DD': 'Nº SEMANAS HEL - MCD', 'DF': 'AUCHAN9', 'DG': 'AUCHAN10', 'DH': 'AUCHAN11', 'DI': 'AUCHAN12', 'DJ': 'AUCHAN13', 'DK': 'AUCHAN14', 'DL': 'AUCHAN15', 'DM': 'AUCHAN', 'DP': 'VAR PD AUCHAN', 'DU': 'Gondomar', 'DX': 'ITM9', 'DY': 'ITM10', 'DZ': 'ITM11', 'EA': 'ITM12', 'EB': 'ITM13', 'EC': 'ITM14', 'ED': 'ITM15', 'EE': 'ITM', 'EH': 'VAR PD ITM', 'EJ': 'ALFENA', 'EM': 'CARTAXO', 'EP': 'ALDI9', 'EQ': 'ALDI10', 'ER': 'ALDI11', 'ES': 'ALDI12', 'ET': 'ALDI13', 'EU': 'ALDI14', 'EV': 'ALDI15', 'EW': 'ALDI', 'EZ': 'VAR PD ALDI', 'FB': 'Alverca', 'FE': 'Azambuja', 'FZ': 'GESTOR CATEGORIA', 'GA': 'DIRETOR', 'GB': 'PESO', 'GC': 'CNT', 'GD': 'PROPRIA', 'GE': 'FORNECEDOR', 'GG': 'ITM', 'GH': 'PROPRIA', 'GI': 'FORNECEDOR', 'GK': 'AUCHAN', 'GL': 'PROPRIA', 'GM': 'FORNECEDOR', 'GO': 'Lidl', 'GP': 'PROPRIA', 'GQ': 'FORNECEDOR', 'GS': 'Mercadona', 'GT': 'PROPRIA', 'GU': 'FORNECEDOR', 'GW': 'Aldi', 'GX': 'PROPRIA', 'GY': 'FORNECEDOR', 'HA': 'CNT', 'HB': 'PROPRIA', 'HC': 'FORNECEDOR', 'HE': 'ITM', 'HF': 'PROPRIA', 'HG': 'FORNECEDOR', 'HI': 'AUCHAN', 'HJ': 'PROPRIA', 'HK': 'FORNECEDOR', 'HM': 'Lidl', 'HN': 'PROPRIA', 'HO': 'FORNECEDOR', 'HQ': 'Mercadona', 'HR': 'PROPRIA', 'HS': 'FORNECEDOR', 'HU': 'PD', 'HW': 'Aldi', 'HX': 'PROPRIA', 'HY': 'FORNECEDOR', 'IS': 'CONTINENTE', 'IW': 'HEL', 'IX': 'INTERMARCHÉ', 'JB': 'HEL', 'JC': 'AUCHAN', 'JG': 'HEL', 'JH': 'LIDL', 'JL': 'HEL', 'JM': 'MERCADONA', 'JQ': 'HEL', 'JW': 'PD', 'JY': 'HEL', 'JZ': 'ALDI', 'KD': 'HEL', 'KF': 'CONTINENTE', 'KJ': 'HEL', 'KK': 'INTERMARCHÉ', 'KO': 'HEL', 'KP': 'AUCHAN', 'KT': 'HEL', 'KU': 'LIDL', 'KY': 'HEL', 'KZ': 'MERCADONA', 'LD': 'HEL', 'LE': 'Semana'}

ERR = "#DIV/0!"  # erro Excel quando o artigo não tem linhas na LISTA


# ------------------------------------------------------------------ helpers Excel
def s(v) -> str:
    """Concatenação ao estilo Excel (&)."""
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)


def u(v) -> str:
    """Comparação de texto case-insensitive (como MINIFS/VLOOKUP no Excel)."""
    return s(v).strip().upper()


def xl_num_text(x: float) -> str:
    """Representação de um número quando concatenado em texto (formato Geral)."""
    t = format(x, ".15g")
    return t


def num(v):
    """Coerção de valor para número (texto ' 6.19' -> 6.19). Devolve None se impossível."""
    if v is None or v == "":
        return None
    if isinstance(v, bool):
        return float(v)
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(str(v).strip().replace(",", "."))
    except ValueError:
        return None


def xround(x, n=2):
    """ROUND do Excel (arredonda metade para longe de zero)."""
    if x is None:
        return None
    m = 10 ** n
    y = abs(x) * m
    r = math.floor(y + 0.5 + 1e-9)
    return math.copysign(r / m, x) if x != 0 else 0.0


def is_blank(v) -> bool:
    return v is None or v == ""


# ------------------------------------------------------------------ leitura
def ler_lista(path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        ws = wb[SHEET_LISTA]
        rows = []
        blanks = 0
        for r in ws.iter_rows(min_row=2, values_only=True):
            if r is None or len(r) <= L_E or r[L_E] is None:
                blanks += 1
                if blanks > 50:
                    break
                continue
            blanks = 0
            r = list(r) + [None] * max(0, 60 - len(r))
            rows.append(r)
        return rows
    finally:
        wb.close()


def ler_artigos(path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        sheet_name = SHEET_ARTIGOS if SHEET_ARTIGOS in wb.sheetnames else (
            "PVP POR ARTIGO" if "PVP POR ARTIGO" in wb.sheetnames else wb.sheetnames[-1]
        )
        ws = wb[sheet_name]
        out = []
        blanks = 0
        for r in ws.iter_rows(min_row=2, values_only=True):
            if r is None or len(r) < 16 or r[10] is None:
                blanks += 1
                if blanks > 50 and out:
                    break
                continue
            if s(r[10]).strip() in ("", "Cod. Artigo"):
                continue
            blanks = 0
            out.append({
                "diretor": r[1], "gestor": r[2], "cod_area": r[3], "desc_area": r[4],
                "cod_div": r[5], "div": r[6], "cat": r[7], "subcat": r[8],
                "tipo": r[9], "artigo": r[10], "desc": r[11], "umv": r[12],
                "peso": r[13], "pd_promo": r[14], "pd_prat": r[15],
            })
        return out
    finally:
        wb.close()


def ler_historico(path):
    """Devolve {CHAVE_RELACIONAL: {prefixo: valor}} da folha PVP de uma semana anterior."""
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        ws = wb[SHEET_PVP]
        idx = {p: cidx(c) - 1 for p, c in CUR_COL.items()}
        out = {}
        blanks = 0
        for r in ws.iter_rows(min_row=2, values_only=True):
            if not r or r[0] is None:
                blanks += 1
                if blanks > 50:
                    break
                continue
            blanks = 0
            k = u(r[0])
            if k in out:
                continue  # XLOOKUP devolve a primeira ocorrência
            out[k] = {p: (r[i] if i < len(r) else None) for p, i in idx.items()}
        return out
    finally:
        wb.close()


# ------------------------------------------------------------------ cálculo
def preparar_lista(rows):
    """Calcula as colunas auxiliares da LISTA (AN, AO, X, AY, BB, BC, BD)."""
    pd_by = defaultdict(list)      # AN -> [(BB, BC)]
    conc_by = defaultdict(list)    # AO -> [(AY, BD)]
    x_first = {}                   # X (marca&artigo&insígnia) -> (Y, Z)
    dir_first = {}                 # artigo -> diretor
    conc_rows = defaultdict(list)  # AO -> [(AY, Y, Z)] para alinhar 'convertido?' com o preço mínimo
    for r in rows:
        E, H, I = r[L_E], r[L_H], r[L_I]
        x = aux_lista(r)
        pd_by[u(x["AN"])].append((x["BB"], x["BC"]))
        conc_by[u(x["AO"])].append((x["AY"], x["BD"]))
        conc_rows[u(x["AO"])].append((x["AY"], r[L_Y], convertido_lista(r)))
        xk = u(s(H) + s(E) + s(I))
        if xk not in x_first:
            x_first[xk] = (r[L_Y], r[L_Z])
        ek = u(E)
        if ek not in dir_first:
            dir_first[ek] = r[L_AB]
    return pd_by, conc_by, x_first, dir_first, conc_rows


def convertido_lista(r):
    """Conversão indicada pela própria LISTA DETALHADA: 1 se o PVP c/ Promo ou o PVP Prateleira
    for diferente do respetivo PVP Convertido (tolerância de arredondamento 0,005 €); senão 0.
    Sem nenhum par de preços numérico, usa-se a coluna 'convertido?' (Z)."""
    pares = ((r[L_P - 1], r[L_P]), (r[L_V - 1], r[L_V]))
    num_pares = [(a, b) for a, b in pares if num(a) is not None and num(b) is not None]
    if not num_pares:
        return r[L_Z]
    return 1 if any(abs(num(a) - num(b)) > 0.005 for a, b in num_pares) else 0


def e_convertido(z) -> bool:
    """Valor da coluna 'convertido?' da LISTA indica conversão."""
    if isinstance(z, bool):
        return z
    if isinstance(z, (int, float)):
        return z != 0
    return u(z) in ("1", "S", "SIM", "Y", "YES", "TRUE", "VERDADEIRO", "CONVERTIDO")


def linha_do_minimo(lst):
    """(Y, Z) da(s) recolha(s) que deram o preço mínimo.

    Correção ao VLOOKUP do RELATORIO manual (primeira ocorrência): a indicação de
    conversão e a descrição vêm da recolha com o preço mostrado. Em empate, a
    informação é complementar: convertido se alguma das empatadas estiver convertida;
    descrição = primeira não vazia (preferindo a da recolha convertida).
    """
    nums = [t for t in lst if isinstance(t[0], (int, float)) and not isinstance(t[0], bool)]
    if not nums:
        return None
    m = min(xround(t[0], 2) for t in nums)
    cand = [t for t in nums if xround(t[0], 2) == m]
    conv = next((t for t in cand if e_convertido(t[2])), None)
    z = conv[2] if conv else cand[0][2]
    ordem = ([conv] if conv else []) + cand
    y = next((t[1] for t in ordem if not is_blank(t[1]) and s(t[1]).strip() not in ("0", "0.0")), cand[0][1])
    return y, z


def aux_lista(r):
    """Colunas calculadas por fórmula numa linha da LISTA."""
    E, G, H, I, K = r[L_E], r[L_G], r[L_H], r[L_I], r[10]
    P, V, AA = r[L_P], r[L_V], r[L_AA]
    AZ, BA = r[L_AZ], r[L_BA]
    if is_blank(AZ) and is_blank(BA):
        BB = ""
    else:
        vals = [float(v) for v in (AZ, BA) if isinstance(v, (int, float))]
        BB = min(vals) if vals else 0.0
    BAn = BA if isinstance(BA, (int, float)) else (0.0 if BA is None else BA)
    BC = 0 if (BB != "" and BAn == BB) or (BB == "" and BA in (None, "")) else 1
    AW = P if isinstance(P, (int, float)) else (0.0 if P is None else P)
    Vv = V if isinstance(V, (int, float)) else (0.0 if V is None else V)
    AX = "" if (u(AA) in ("PROMOÇÃO", "FOLHETO") and Vv == AW) else Vv
    nums = [v for v in (AW, AX) if isinstance(v, (int, float))]
    AY = min(nums) if nums else ""
    BD = 0 if AX == AY else 1
    ins = "CONTINENTE" if u(I) in ("CNT BOM DIA", "CNT MODELO") else s(I)
    return {
        "A": s(H) + s(E) + s(G) + s(I) + s(K),
        "J": s(H) + s(E) + s(G),
        "X": s(H) + s(E) + s(I),
        "AN": s(E) + s(G),
        "AO": s(E) + ins + s(H) + s(G),
        "AW": AW, "AX": AX, "AY": AY, "BB": BB, "BC": BC, "BD": BD,
    }


# Cabeçalhos da LISTA (56 colunas; None = sem cabeçalho, o Power BI chama-lhes ColumnN)
LISTA_HEADERS = ['CHAVE CONCORRENCIA LOJA', 'Semana', 'Dia', 'Descricao Categoria', 'Codigo do  Artigo', 'Descricao Artigo',
                 'UMV', 'Marca Shopping', 'Descrição insignia', 'CHAVE_RELACIONAL', 'Descrição de Loja', None, None, None,
                 'PVP Conc. c/ Promo', 'PVP Conc. Convertido c/ Promo', None, None, None, None, 'PVP Conc. Prateleira',
                 'PVP Conc. Convertido', None, 'chave', 'Desc Artigo Concorrente', None, 'Desc_OBS', 'Nome Director',
                 'Nome Category Manager', 'Codigo Area', 'Descricao Area', 'Codigo Divisao', 'Descricao Divisao',
                 'Codigo Familia', 'Descricao Familia', 'Codigo Categoria', 'Descricao Categoria', 'Codigo Sub Categoria',
                 'Descricao Sub Categoria', 'CHAVE PD', 'CHAVE CONCORRÊNCIA', None, None, None, None, None, None, None,
                 'PVP  c/ Promo', 'PVP  Prateleira', 'PVP + BAIXO', 'PVP PD c/ Promo', 'PVP PD Prateleira', 'PVP + BAIXO',
                 'Promoção PD', 'Promoção Concorrência']
LISTA_CALC = {"A": 0, "J": 9, "X": 23, "AN": 39, "AO": 40, "AW": 48, "AX": 49, "AY": 50, "BB": 53, "BC": 54, "BD": 55}


def linhas_lista(rows):
    out = []
    for r in rows:
        row = list(r[:56]) + [None] * max(0, 56 - len(r))
        for k, i in LISTA_CALC.items():
            row[i] = None
        x = aux_lista(r)
        for k, i in LISTA_CALC.items():
            row[i] = None if x[k] == "" else x[k]
        out.append(row)
    return out


def minifs(lst, ix):
    nums = [t[ix] for t in lst if isinstance(t[ix], (int, float)) and not isinstance(t[ix], bool)]
    return min(nums) if nums else 0.0


def avg_flag(lst, ix):
    vals = [t[ix] for t in lst if isinstance(t[ix], (int, float))]
    return (sum(vals) / len(vals)) if vals else None


def preco_pd(lst):
    if not lst:
        return ERR
    a = avg_flag(lst, 1)
    if a is None:
        return ERR
    m = minifs(lst, 0)
    return " " + xl_num_text(m) if a == 1 else m


def preco_conc(lst):
    if not lst:
        return ""
    a = avg_flag(lst, 1)
    if a is None:
        return ""
    m = minifs(lst, 0)
    # Promoção vem da(s) recolha(s) com o preço mínimo; em empate basta uma marcar promoção
    # (informação complementar). Difere do RELATORIO manual, que exigia todas as recolhas em promoção.
    mins = [t for t in lst if isinstance(t[0], (int, float)) and not isinstance(t[0], bool)
            and xround(t[0], 2) == xround(m, 2)]
    promo = any(t[1] == 1 for t in mins) if mins else a == 1
    return " " + xl_num_text(xround(m, 2)) if promo else m


def hel(pd_v, x_v):
    """HIGH/LOW/EQUAL com IFERROR -> ''."""
    if is_blank(x_v):
        return ""
    a, b = num(pd_v), num(x_v)
    if a is None or b is None:
        return ""
    a, b = xround(a, 2), xround(b, 2)
    return "HIGH" if a > b else ("LOW" if a < b else "EQUAL")


def hel_jw(jw, x_v, use_value=True):
    if is_blank(x_v):
        return ""
    if jw is None:
        return "#VALUE!"
    b = num(x_v)
    if b is None:
        return "#VALUE!"
    b = xround(b, 2)
    return "HIGH" if jw > b else ("LOW" if jw < b else "EQUAL")


def var(pd_v, x_v):
    if is_blank(x_v):
        return 0
    a, b = num(pd_v), num(x_v)
    if a is None or b is None:
        return 0
    return xround(a, 2) - xround(b, 2)


def ratio(pd_v, x_v):
    if is_blank(pd_v) or is_blank(x_v):
        return ""
    a, b = num(pd_v), num(x_v)
    if a is None or b is None or b == 0:
        return ERR
    return a / b


def gerar(lista_rows, artigos, historicos, semana, excluir=()):
    pd_by, conc_by, x_first, dir_first, conc_rows = preparar_lista(lista_rows)
    excluir = {u(k) for k in excluir}
    linhas = []
    for a in artigos:
        an = u(s(a["artigo"]) + s(a["umv"]))
        if an not in pd_by:
            continue  # artigo sem recolhas nesta semana -> fora do relatório
        if u(s(a["tipo"]) + s(a["artigo"]) + s(a["umv"])) in excluir:
            continue  # exclusão manual de controlo
        R = {}
        R["A"] = s(a["tipo"]) + s(a["artigo"]) + s(a["umv"])
        R.update({"B": a["gestor"], "C": a["cod_area"], "D": a["desc_area"], "E": a["cod_div"],
                  "F": a["div"], "G": a["cat"], "H": a["subcat"], "I": a["tipo"], "J": a["artigo"],
                  "K": a["desc"], "L": a["umv"]})
        key = u(R["A"])
        # histórico
        for pref, cols in HIST_COLS.items():
            for k, col in enumerate(cols):
                h = historicos[k] if k < len(historicos) else {}
                if key in h:
                    v = h[key][pref]
                    # célula em cache vazia = fórmula anterior devolveu "" -> XLOOKUP devolve ""
                    R[col] = "" if v is None else v
                else:
                    R[col] = ""
        # atuais
        R["U"] = preco_pd(pd_by.get(an, []))
        for pref, insk, col in CONC:
            ao = u(s(a["artigo"]) + insk + s(a["tipo"]) + s(a["umv"]))
            R[col] = preco_conc(conc_by.get(ao, []))
        U = R["U"]
        # convertido? / descrição: da recolha que deu o preço mínimo (vazio -> 0).
        # Sem preço numérico, mantém-se o VLOOKUP da primeira ocorrência do RELATORIO manual.
        for flag_col, desc_col, ins_flag, ins_desc, insk in (("AG", "AH", "Continente", "Continente", "CONTINENTE"),
                                                             ("BJ", "BK", "Lidl", "LIDL", "LIDL"),
                                                             ("CM", "CN", "Mercadona", "MERCADONA", "MERCADONA")):
            ao = u(s(a["artigo"]) + insk + s(a["tipo"]) + s(a["umv"]))
            mn = linha_do_minimo(conc_rows.get(ao, []))
            if mn is not None:
                f = d = mn
            else:
                f = x_first.get(u(s(a["tipo"]) + s(a["artigo"]) + ins_flag))
                d = x_first.get(u(s(a["tipo"]) + s(a["artigo"]) + ins_desc))
            R[flag_col] = "" if f is None else (0 if f[1] is None else f[1])
            R[desc_col] = "" if d is None else (0 if d[0] is None else d[0])
        # VAR e rácios
        for col_var, col_x in (("AI", "AF"), ("BL", "BH"), ("CO", "CJ"), ("DP", "DM"), ("EH", "EE"), ("EZ", "EW")):
            R[col_var] = var(U, R[col_x]) if U != ERR else 0
        for col_r, col_x in (("AD", "AF"), ("BG", "BH"), ("CK", "CJ"), ("DN", "DM"), ("EF", "EE"), ("EX", "EW")):
            R[col_r] = ratio(U, R[col_x])
        # HEL (CNT, LIDL, MCD): 7 semanas + atual
        for pref, hel_cols, cnt_col in (("CNT", ["AP", "AQ", "AR", "AS", "AT", "AU", "AV", "AW"], "AX"),
                                        ("LIDL", ["BS", "BT", "BU", "BV", "BW", "BX", "BY", "BZ"], "CA"),
                                        ("MCD", ["CV", "CW", "CX", "CY", "CZ", "DA", "DB", "DC"], "DD")):
            for k in range(7):
                R[hel_cols[k]] = hel(R[HIST_COLS["PD"][k]], R[HIST_COLS[pref][k]])
            R[hel_cols[7]] = hel(U, R[CUR_COL[pref]])
            n = sum(1 for c in hel_cols if R[c] == "HIGH")
            R[cnt_col] = "" if n == 0 else n
        # gestor / diretor / peso
        R["FZ"] = R["B"]
        R["GA"] = dir_first.get(u(a["artigo"]), "")
        if R["GA"] is None:
            R["GA"] = 0
        GB = a["peso"]
        R["GB"] = GB
        gb = num(GB) or 0.0
        Un = num(U) if U != ERR else None
        # índices ponderados
        for idx_col, src, gate_col, p_col, f_col, d_col, pp, ff in (
            ("HA", "AF", "GC", "GD", "GE", "HD", "HB", "HC"),
            ("HE", "EE", "GG", "GH", "GI", "HH", "HF", "HG"),
            ("HI", "DM", "GK", "GL", "GM", "HL", "HJ", "HK"),
            ("HM", "BH", "GO", "GP", "GQ", "HP", "HN", "HO"),
            ("HQ", "CJ", "GS", "GT", "GU", "HT", "HR", "HS"),
            ("HW", "EW", "GW", "GX", "GY", "HZ", "HX", "HY"),
        ):
            x = R[src]
            if (gb == 0 and idx_col != "HW") or is_blank(x) or (idx_col == "HW" and is_blank(GB)):
                v = ""
            elif Un is None or Un == 0:
                v = ERR
            else:
                v = num(x) / Un * 100 * gb
            R[idx_col] = v
            R[gate_col] = "" if v == "" else GB
            tipo = s(a["tipo"])
            R[p_col] = R[gate_col] if tipo.upper() == "PROPRIA" else ""
            R[f_col] = R[gate_col] if tipo.upper() == "FORNECEDOR" else ""
            R[pp] = "" if R[p_col] == "" else v
            R[ff] = "" if R[f_col] == "" else v
            R[d_col] = "" if v == "" else (v / gb if isinstance(v, float) and gb else v)
        R["HU"] = "" if is_blank(U) else (ERR if Un is None else (Un / Un * 100 * gb if Un else ERR))
        # blocos HEL vs PD atual
        JW = abs(Un) if Un is not None else None
        R["JW"] = JW if JW is not None else ERR
        R["JX"] = a["tipo"]
        R["JY"] = R["GA"]
        I_ = s(a["tipo"])
        for base, src, cmp_c, i_c, txt_c, hel_c, who in (
            ("IS", "AF", "IT", "IU", "IV", "IW", "GA"),
            ("IX", "EE", "IY", "IZ", "JA", "JB", "GA"),
            ("JC", "DM", "JD", "JE", "JF", "JG", "GA"),
            ("JH", "BH", "JI", "JJ", "JK", "JL", "GA"),
            ("JM", "CJ", "JN", "JO", "JP", "JQ", "GA"),
            ("JZ", "EW", "KA", "KB", "KC", "KD", "GA"),
            ("KF", "AF", "KG", "KH", "KI", "KJ", "FZ"),
            ("KK", "EE", "KL", "KM", "KN", "KO", "FZ"),
            ("KP", "DM", "KQ", "KR", "KS", "KT", "FZ"),
            ("KU", "BH", "KV", "KW", "KX", "KY", "FZ"),
            ("KZ", "CJ", "LA", "LB", "LC", "LD", "FZ"),
        ):
            xv = R[src]
            if base == "JC":
                R[base] = "" if is_blank(xv) else xround(num(xv), 2)
            else:
                R[base] = xv
            R[cmp_c] = hel_jw(JW, R[base] if base != "KF" else R["IS"])
            R[i_c] = I_
            R[txt_c] = s(R[cmp_c]) + " " + I_
            R[hel_c] = s(R[cmp_c]) + s(R[who])
        R["LE"] = int(semana)
        linhas.append(R)
    return linhas


def limpar(v):
    """Nunca escrever erros Excel (#VALUE!, #DIV/0!, #REF!...) para o Power BI: passam a vazio."""
    if v == "" or (isinstance(v, str) and v.startswith("#") and v.endswith("!")):
        return None
    return v


def escrever(linhas, path, lista_rows=None, historico_listas=None):
    wb = openpyxl.Workbook(write_only=True)
    if lista_rows is not None:
        wl = wb.create_sheet(SHEET_LISTA)
        wl.append(LISTA_HEADERS)
        for row in linhas_lista(lista_rows):
            wl.append([limpar(v) for v in row])
    if historico_listas:
        # 7 semanas anteriores num só separador; SEMANA_REL = -1 (semana anterior) ... -7.
        # Na semana seguinte a janela avança sozinha: o Power BI filtra por SEMANA_REL, não pelo n.º da semana.
        wh = wb.create_sheet(SHEET_LISTA_HIST)
        wh.append(LISTA_HEADERS + ["SEMANA_REL"])
        n = len(historico_listas)
        for k, rows in enumerate(historico_listas):
            rel = -(n - k)
            for r in rows:
                row = list(r[:56]) + [None] * max(0, 56 - len(r))
                wh.append([limpar(v) for v in row] + [rel])
    ws = wb.create_sheet(SHEET_PVP)
    maxc = cidx("LE")
    hdr = [None] * maxc
    for c, h in HEADERS.items():
        hdr[cidx(c) - 1] = h
    ws.append(hdr)
    for R in linhas:
        row = [None] * maxc
        for c, v in R.items():
            row[cidx(c) - 1] = limpar(v)
        ws.append(row)
    wb.save(path)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--lista", required=True)
    ap.add_argument("--artigos", required=True)
    ap.add_argument("--historico", nargs=7, required=True)
    ap.add_argument("--semana", required=True)
    ap.add_argument("--saida", required=True)
    ap.add_argument("--excluir", nargs="*", default=[],
                    help="CHAVE_RELACIONAL a excluir (controlo manual), ex.: FORNECEDOR1007115UN")
    ap.add_argument("--sem-lista-historico", action="store_true",
                    help="não escrever o separador 'LISTA HISTORICO' (7 LISTAs anteriores)")
    a = ap.parse_args(argv)
    print("A ler LISTA...", flush=True)
    lista = ler_lista(a.lista)
    print(f"  {len(lista)} recolhas")
    artigos = ler_artigos(a.artigos)
    print(f"  {len(artigos)} artigos no universo da cliente")
    hist = []
    hist_listas = []
    for p in a.historico:
        print("A ler histórico", p, flush=True)
        hist.append(ler_historico(p))
        if not a.sem_lista_historico:
            hist_listas.append(ler_lista(p))
    linhas = gerar(lista, artigos, hist, a.semana, a.excluir)
    print(f"  {len(linhas)} artigos no relatório ({len(a.excluir)} exclusões pedidas)")
    escrever(linhas, a.saida, lista, hist_listas or None)
    print("Gerado:", a.saida)


if __name__ == "__main__":
    sys.exit(main())
