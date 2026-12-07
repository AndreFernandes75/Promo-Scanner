#!/usr/bin/env python3
"""
validar_relatorio_gerado.py — compara a folha PVP gerada com a do RELATORIO manual
(valores em cache), coluna a coluna. Só leitura.

Uso: python validar_relatorio_gerado.py --gerado X.xlsx --referencia RELATORIO_semana48_2026_mudança.xlsx [--colunas-pbi]
"""
import argparse
from collections import Counter, defaultdict

import openpyxl
from openpyxl.utils import get_column_letter

SHEET_PVP = 'PVP POR ARTIGO PROMO="_"'
# Colunas carregadas pela query Power BI enviada pelo utilizador
PBI = ["A", "U", "AF", "BH", "CJ", "DM", "EE", "EW", "GB", "AX", "CA", "DD", "AI", "BL", "CO", "DP", "EH", "EZ",
       "AG", "AH", "BJ", "BK", "CM", "CN", "FZ", "GA",
       "M", "N", "O", "P", "Q", "R", "S", "W", "X", "Y", "Z", "AA", "AB", "AC", "AZ", "BA", "BB", "BC", "BD", "BE", "BF",
       "CC", "CD", "CE", "CF", "CG", "CH", "CI", "DF", "DG", "DH", "DI", "DJ", "DK", "DL", "DX", "DY", "DZ", "EA", "EB",
       "EC", "ED", "EP", "EQ", "ER", "ES", "ET", "EU", "EV"]


def load(path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb[SHEET_PVP]
    it = ws.iter_rows(values_only=True)
    hdr = next(it)
    rows = {}
    for r in it:
        if not r or r[0] is None:
            continue
        rows.setdefault(str(r[0]).upper(), r)
    return hdr, rows


def norm(v):
    if v is None or v == "":
        return None
    if isinstance(v, str) and v.startswith("#") and v.endswith("!"):
        return None  # erros Excel: o Power BI converte-os em null ("Erros para Null")
    if isinstance(v, bool):
        return v
    if isinstance(v, (int, float)):
        return round(float(v), 6)
    return str(v)


def comparar_lista(gerado, referencia):
    def rows(p):
        wb = openpyxl.load_workbook(p, read_only=True, data_only=True)
        out = []
        for r in wb["LISTA DETALHADA LEVANTAMENTOS"].iter_rows(values_only=True):
            if r and len(r) > 4 and r[4] is not None:
                out.append(list(r[:56]) + [None] * max(0, 56 - len(r)))
        return out
    G, R = rows(gerado), rows(referencia)
    print(f"LISTA: linhas gerado={len(G)} referência={len(R)}")
    diff = Counter(); ex = defaultdict(list); cells = 0
    for g, r in zip(G, R):
        for i in range(56):
            gv, rv = norm(g[i]), norm(r[i])
            if gv is None and rv is None:
                continue
            cells += 1
            if gv != rv:
                c = get_column_letter(i + 1); diff[c] += 1
                if len(ex[c]) < 3:
                    ex[c].append((gv, rv))
    bad = sum(diff.values())
    print(f"LISTA: células={cells} diferentes={bad} coincidência={100 * (1 - bad / max(cells, 1)):.3f}%")
    for c, n in diff.most_common():
        print(f"  {c} {n} ex: {ex[c]}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--gerado", required=True)
    ap.add_argument("--referencia", required=True)
    ap.add_argument("--colunas-pbi", action="store_true")
    ap.add_argument("--lista", action="store_true", help="comparar também a folha LISTA")
    ap.add_argument("--exemplos", type=int, default=4)
    a = ap.parse_args()
    if a.lista:
        comparar_lista(a.gerado, a.referencia)
    _, G = load(a.gerado)
    hdr, R = load(a.referencia)
    kg, kr = set(G), set(R)
    print(f"Linhas: gerado={len(G)} referência={len(R)} comuns={len(kg & kr)}")
    print(f"  só gerado: {len(kg - kr)} {sorted(kg - kr)[:10]}")
    print(f"  só referência: {len(kr - kg)} {sorted(kr - kg)[:10]}")
    ncols = len(hdr)
    cols = range(ncols)
    if a.colunas_pbi:
        from openpyxl.utils import column_index_from_string as ci
        cols = [ci(c) - 1 for c in PBI]
    diff = Counter(); total = Counter(); ex = defaultdict(list)
    for k in kg & kr:
        g, r = G[k], R[k]
        for i in cols:
            gv = norm(g[i] if i < len(g) else None)
            rv = norm(r[i] if i < len(r) else None)
            c = get_column_letter(i + 1)
            if rv is None and gv is None:
                continue
            total[c] += 1
            if gv != rv:
                diff[c] += 1
                if len(ex[c]) < a.exemplos:
                    ex[c].append((k, gv, rv))
    cells = sum(total.values()); bad = sum(diff.values())
    print(f"Células comparadas: {cells}  diferentes: {bad}  coincidência: {100 * (1 - bad / max(cells, 1)):.3f}%")
    for c, n in sorted(diff.items(), key=lambda x: -x[1]):
        h = hdr[openpyxl.utils.column_index_from_string(c) - 1]
        print(f"  {c:>3} {str(h)[:32]:<32} {n:>5} dif / {total[c]}  ex: {ex[c]}")


if __name__ == "__main__":
    main()
