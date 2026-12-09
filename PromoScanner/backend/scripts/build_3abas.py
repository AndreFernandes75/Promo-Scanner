#!/usr/bin/env python3
"""
Gera um ficheiro .xlsx consolidado de 3 abas 100% compatível com o Power BI Desktop:
  1. LISTA DETALHADA LEVANTAMENTOS
  2. LISTA HISTORICO  (janela deslizante de 7 semanas, coluna SEMANA_REL = -1..-7)
  3. PVP POR ARTIGO PROMO="_"

Uso:
  python3 build_3abas.py <src_xlsx> <out_xlsx> [prev_xlsx]
"""

import sys
from pathlib import Path
from openpyxl import Workbook, load_workbook

SHEET_LISTA = "LISTA DETALHADA LEVANTAMENTOS"
SHEET_HIST = "LISTA HISTORICO"
SHEET_PVP = 'PVP POR ARTIGO PROMO="_"'

EXCEL_ERRORS = {
    "#VALUE!", "#N/A", "#DIV/0!", "#REF!", "#NAME?", "#NUM!", "#NULL!", "#GETTING_DATA"
}


def clean_val(v):
    if isinstance(v, str):
        if v.strip().upper() in EXCEL_ERRORS:
            return None
    return v


def trim_trailing_nones(row):
    end = len(row)
    while end > 0 and row[end - 1] is None:
        end -= 1
    return row[:end]


def norm_semana(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v).strip()


def parse_int_or_none(v):
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return int(round(v))
    s = str(v).strip().replace(",", ".")
    if not s:
        return None
    try:
        return int(round(float(s)))
    except ValueError:
        return None


def detect_semana(wb):
    if SHEET_LISTA not in wb.sheetnames:
        return ""
    ws = wb[SHEET_LISTA]
    for idx, row in enumerate(ws.iter_rows(values_only=True)):
        if idx == 0:
            continue
        if len(row) > 1:
            s = norm_semana(row[1])
            if s:
                return s
    return ""


def build_three_sheets(src_path: Path, out_path: Path, prev_path: Path | None):
    wb_out = Workbook(write_only=True)
    ws_lista_out = wb_out.create_sheet(SHEET_LISTA)
    ws_hist_out = wb_out.create_sheet(SHEET_HIST)
    ws_pvp_out = wb_out.create_sheet(SHEET_PVP)

    lista_header = []
    new_semana = ""

    # 1. Copiar LISTA DETALHADA LEVANTAMENTOS e PVP POR ARTIGO PROMO="_" da origem
    wb_src = load_workbook(src_path, read_only=True, data_only=True)
    try:
        if SHEET_LISTA not in wb_src.sheetnames:
            raise RuntimeError(f"Folha obrigatória em falta: {SHEET_LISTA}")
        if SHEET_PVP not in wb_src.sheetnames:
            raise RuntimeError(f"Folha obrigatória em falta: {SHEET_PVP}")

        ws_src_lista = wb_src[SHEET_LISTA]
        for idx, row in enumerate(ws_src_lista.iter_rows(values_only=True)):
            cleaned = trim_trailing_nones([clean_val(v) for v in row])
            if not cleaned:
                continue
            if idx == 0:
                lista_header = cleaned
            elif not new_semana and len(cleaned) > 1:
                s = norm_semana(cleaned[1])
                if s:
                    new_semana = s
            ws_lista_out.append(cleaned)

        ws_src_pvp = wb_src[SHEET_PVP]
        for row in ws_src_pvp.iter_rows(values_only=True):
            cleaned = trim_trailing_nones([clean_val(v) for v in row])
            if not cleaned:
                continue
            ws_pvp_out.append(cleaned)
    finally:
        wb_src.close()

    # 2. Construir LISTA HISTORICO (rolling 7 semanas)
    n_cols = len(lista_header)
    ws_hist_out.append(lista_header + ["SEMANA_REL"])

    if prev_path is not None and prev_path.exists():
        wb_prev = load_workbook(prev_path, read_only=True, data_only=True)
        try:
            prev_semana = detect_semana(wb_prev)
            same_week = bool(new_semana and new_semana == prev_semana)

            def pad_to_cols(vals):
                if len(vals) < n_cols:
                    return vals + [None] * (n_cols - len(vals))
                return vals[:n_cols]

            if not same_week and SHEET_LISTA in wb_prev.sheetnames:
                ws_prev_lista = wb_prev[SHEET_LISTA]
                for idx, row in enumerate(ws_prev_lista.iter_rows(values_only=True)):
                    if idx == 0:
                        continue
                    cleaned = [clean_val(v) for v in row]
                    if all(v is None for v in cleaned):
                        continue
                    ws_hist_out.append(pad_to_cols(cleaned) + [-1])

            if SHEET_HIST in wb_prev.sheetnames:
                ws_prev_hist = wb_prev[SHEET_HIST]
                sr_idx = -1
                for idx, row in enumerate(ws_prev_hist.iter_rows(values_only=True)):
                    if idx == 0:
                        for c, val in enumerate(row):
                            if val is not None and str(val).strip().upper() == "SEMANA_REL":
                                sr_idx = c
                                break
                        continue
                    if sr_idx < 0 or len(row) <= sr_idx:
                        continue
                    sr = parse_int_or_none(row[sr_idx])
                    if sr is None:
                        continue
                    target_sr = sr if same_week else (sr - 1)
                    min_sr, max_sr = (-7, -1) if same_week else (-7, -2)
                    if not (min_sr <= target_sr <= max_sr):
                        continue
                    cleaned = [clean_val(v) for v in row]
                    if all(v is None for v in cleaned):
                        continue
                    ws_hist_out.append(pad_to_cols(cleaned) + [target_sr])
        finally:
            wb_prev.close()

    wb_out.save(out_path)


def main():
    if len(sys.argv) < 3:
        sys.stderr.write("Uso: build_3abas.py <src_xlsx> <out_xlsx> [prev_xlsx]\n")
        sys.exit(2)
    src = Path(sys.argv[1])
    out = Path(sys.argv[2])
    prev = Path(sys.argv[3]) if len(sys.argv) >= 4 and sys.argv[3] else None
    build_three_sheets(src, out, prev)


if __name__ == "__main__":
    main()
