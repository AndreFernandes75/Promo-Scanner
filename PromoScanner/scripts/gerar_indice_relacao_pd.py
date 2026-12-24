# -*- coding: utf-8 -*-
"""
Script Oficial: Cálculo do Índice de Relação de Preço (Marca Concorrente / Pingo Doce)
Gera o relatório consolidado em Excel com:
1. Resumo Executivo (Posicionamento Global, Segmentação Própria vs Fornecedor, Evolutivo Loures)
2. Base Completa Semana 48 (8.846 recolhas com índices calculados)
3. Amostra Semana 47 Original (2.198 recolhas fornecidas pelo utilizador)
"""

import os
import shutil
import pandas as pd
import numpy as np
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

def build_price_index_report():
    print("Iniciando geração do Relatório de Índice de Relação de Preços...")
    
    cache_w48 = r"C:\Users\gonca\.gemini\antigravity\brain\33c05d4d-14e5-4e27-ba73-c932dd3bfa94\scratch\m_w48.pkl"
    cache_w47 = r"C:\Users\gonca\.gemini\antigravity\brain\33c05d4d-14e5-4e27-ba73-c932dd3bfa94\scratch\m_w47.pkl"
    
    m_w48 = pd.read_pickle(cache_w48)
    m_w47 = pd.read_pickle(cache_w47)
    
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    
    NAVY_HEADER = PatternFill(start_color="1F4E78", end_color="1F4E78", fill_type="solid")
    TEAL_HEADER = PatternFill(start_color="2E75B6", end_color="2E75B6", fill_type="solid")
    LIGHT_BLUE = PatternFill(start_color="D9E1F2", end_color="D9E1F2", fill_type="solid")
    ZEBRA_FILL = PatternFill(start_color="F9FAFB", end_color="F9FAFB", fill_type="solid")
    GREEN_FILL = PatternFill(start_color="E2EFDA", end_color="E2EFDA", fill_type="solid")
    RED_FILL = PatternFill(start_color="FCE4D6", end_color="FCE4D6", fill_type="solid")
    YELLOW_FILL = PatternFill(start_color="FFF2CC", end_color="FFF2CC", fill_type="solid")

    FONT_HEADER = Font(name="Segoe UI", size=11, bold=True, color="FFFFFF")
    FONT_SUBHEADER = Font(name="Segoe UI", size=10, bold=True, color="FFFFFF")
    FONT_SECTION = Font(name="Segoe UI", size=12, bold=True, color="1F4E78")
    FONT_DATA = Font(name="Segoe UI", size=10)
    FONT_BOLD = Font(name="Segoe UI", size=10, bold=True)

    THIN_BORDER = Border(
        left=Side(style="thin", color="D9D9D9"),
        right=Side(style="thin", color="D9D9D9"),
        top=Side(style="thin", color="D9D9D9"),
        bottom=Side(style="thin", color="D9D9D9")
    )

    DOUBLE_BOTTOM = Border(
        left=Side(style="thin", color="D9D9D9"),
        right=Side(style="thin", color="D9D9D9"),
        top=Side(style="thin", color="D9D9D9"),
        bottom=Side(style="double", color="1F4E78")
    )

    ALIGN_LEFT = Alignment(horizontal="left", vertical="center")
    ALIGN_RIGHT = Alignment(horizontal="right", vertical="center")
    ALIGN_CENTER = Alignment(horizontal="center", vertical="center")

    # ==========================================
    # FOLHA 1: Resumo_Executivo
    # ==========================================
    ws_res = wb.create_sheet(title="Resumo_Executivo")
    ws_res.views.sheetView[0].showGridLines = True

    ws_res.cell(row=1, column=1, value="ÍNDICE DE RELAÇÃO DE PREÇOS: MARCA CONCORRENTE vs PINGO DOCE").font = Font(name="Segoe UI", size=16, bold=True, color="1F4E78")
    ws_res.cell(row=2, column=1, value="Semana 48 (2026) — Benchmark de Competitividade de Preço (Preço Marca / Preço PD)").font = Font(name="Segoe UI", size=11, italic=True, color="595959")

    # --- Secção 1: Posicionamento Global W48 ---
    ws_res.cell(row=4, column=1, value="1. POSICIONAMENTO GLOBAL POR INSÍGNIA — SEMANA 48 (UNIVERSO COMPLETO)").font = FONT_SECTION

    headers_s1 = [
        "Insígnia", "Nº Artigos", "PVP Médio Concorrente", "PVP Médio Pingo Doce",
        "Índice Médio Prateleira", "Índice Mediano Prateleira", "Índice Médio Mínimo / Promo",
        "% Mais Barato (<100%)", "% Paridade (100%)", "% Mais Caro (>100%)", "Posicionamento Estratégico"
    ]

    for col_idx, h in enumerate(headers_s1, start=1):
        cell = ws_res.cell(row=5, column=col_idx, value=h)
        cell.fill = NAVY_HEADER
        cell.font = FONT_HEADER
        cell.alignment = ALIGN_CENTER
        cell.border = THIN_BORDER
    ws_res.row_dimensions[5].height = 28

    ins_list = sorted(m_w48["ins_upper"].unique())
    row_curr = 6

    for ins in ins_list:
        sub = m_w48[m_w48["ins_upper"] == ins]
        n_art = len(sub)
        avg_conc = sub["conc_prat"].mean()
        avg_pd = sub["pvp_pd_prat"].mean()
        avg_idx_prat = sub["indice_prat"].mean()
        med_idx_prat = sub["indice_prat"].median()
        avg_idx_min = sub["indice_min"].mean()
        
        pct_barato = (sub["posicionamento"] == "Mais Barato (<100%)").mean()
        pct_pari = (sub["posicionamento"] == "Paridade (100%)").mean()
        pct_caro = (sub["posicionamento"] == "Mais Caro (>100%)").mean()
        
        if avg_idx_prat < 0.99:
            pos_txt = f"Mais Barato (-{(1-avg_idx_prat)*100:.1f}%)"
        elif avg_idx_prat <= 1.01:
            pos_txt = "Paridade Estrita"
        else:
            pos_txt = f"Mais Caro (+{(avg_idx_prat-1)*100:.1f}%)"
            
        vals = [ins, n_art, avg_conc, avg_pd, avg_idx_prat, med_idx_prat, avg_idx_min, pct_barato, pct_pari, pct_caro, pos_txt]
        for col_idx, v in enumerate(vals, start=1):
            c = ws_res.cell(row=row_curr, column=col_idx, value=v)
            c.font = FONT_DATA
            c.border = THIN_BORDER
            if col_idx == 1:
                c.alignment = ALIGN_LEFT
                c.font = FONT_BOLD
            elif col_idx == 2:
                c.alignment = ALIGN_RIGHT
                c.number_format = "#,##0"
            elif col_idx in [3, 4]:
                c.alignment = ALIGN_RIGHT
                c.number_format = '0.00 "€"'
            elif col_idx in [5, 6, 7, 8, 9, 10]:
                c.alignment = ALIGN_RIGHT
                c.number_format = "0.0%"
                if col_idx == 5:
                    if v < 0.99: c.fill = GREEN_FILL
                    elif v > 1.01: c.fill = RED_FILL
                    else: c.fill = YELLOW_FILL
            elif col_idx == 11:
                c.alignment = ALIGN_CENTER
                c.font = FONT_BOLD
        ws_res.row_dimensions[row_curr].height = 20
        row_curr += 1

    # Total Geral W48
    tot_art = len(m_w48)
    t_avg_conc = m_w48["conc_prat"].mean()
    t_avg_pd = m_w48["pvp_pd_prat"].mean()
    t_idx_prat = m_w48["indice_prat"].mean()
    t_med_prat = m_w48["indice_prat"].median()
    t_idx_min = m_w48["indice_min"].mean()
    t_pct_barato = (m_w48["posicionamento"] == "Mais Barato (<100%)").mean()
    t_pct_pari = (m_w48["posicionamento"] == "Paridade (100%)").mean()
    t_pct_caro = (m_w48["posicionamento"] == "Mais Caro (>100%)").mean()
    t_pos_txt = f"Total Mercado (+{(t_idx_prat-1)*100:.1f}%)"

    vals_tot = ["TOTAL MERCADO W48", tot_art, t_avg_conc, t_avg_pd, t_idx_prat, t_med_prat, t_idx_min, t_pct_barato, t_pct_pari, t_pct_caro, t_pos_txt]
    for col_idx, v in enumerate(vals_tot, start=1):
        c = ws_res.cell(row=row_curr, column=col_idx, value=v)
        c.font = FONT_BOLD
        c.border = DOUBLE_BOTTOM
        c.fill = LIGHT_BLUE
        if col_idx == 1: c.alignment = ALIGN_LEFT
        elif col_idx == 2: c.alignment = ALIGN_RIGHT; c.number_format = "#,##0"
        elif col_idx in [3, 4]: c.alignment = ALIGN_RIGHT; c.number_format = '0.00 "€"'
        elif col_idx in [5, 6, 7, 8, 9, 10]: c.alignment = ALIGN_RIGHT; c.number_format = "0.0%"
        elif col_idx == 11: c.alignment = ALIGN_CENTER
    ws_res.row_dimensions[row_curr].height = 22
    row_curr += 3

    # --- Secção 2: Segmentação Própria vs Fornecedor ---
    ws_res.cell(row=row_curr, column=1, value="2. SEGMENTAÇÃO POR MARCA SHOPPING (PROPRIA vs FORNECEDOR) — SEMANA 48").font = FONT_SECTION
    row_curr += 1

    headers_s2 = [
        "Insígnia", "Tipo de Marca", "Nº Artigos", "PVP Médio Concorrente", "PVP Médio Pingo Doce",
        "Índice Médio Prateleira", "Índice Mediano Prateleira", "% Mais Barato (<100%)", "% Paridade (100%)", "% Mais Caro (>100%)"
    ]
    for col_idx, h in enumerate(headers_s2, start=1):
        cell = ws_res.cell(row=row_curr, column=col_idx, value=h)
        cell.fill = TEAL_HEADER
        cell.font = FONT_SUBHEADER
        cell.alignment = ALIGN_CENTER
        cell.border = THIN_BORDER
    ws_res.row_dimensions[row_curr].height = 25
    row_curr += 1

    for ins in ins_list:
        for mt in ["PROPRIA", "FORNECEDOR"]:
            sub = m_w48[(m_w48["ins_upper"] == ins) & (m_w48["marca_tipo"] == mt)]
            if len(sub) == 0: continue
            n_art = len(sub)
            avg_conc = sub["conc_prat"].mean()
            avg_pd = sub["pvp_pd_prat"].mean()
            avg_idx_prat = sub["indice_prat"].mean()
            med_idx_prat = sub["indice_prat"].median()
            pct_barato = (sub["posicionamento"] == "Mais Barato (<100%)").mean()
            pct_pari = (sub["posicionamento"] == "Paridade (100%)").mean()
            pct_caro = (sub["posicionamento"] == "Mais Caro (>100%)").mean()
            
            vals = [ins, mt, n_art, avg_conc, avg_pd, avg_idx_prat, med_idx_prat, pct_barato, pct_pari, pct_caro]
            for col_idx, v in enumerate(vals, start=1):
                c = ws_res.cell(row=row_curr, column=col_idx, value=v)
                c.font = FONT_DATA
                c.border = THIN_BORDER
                if col_idx in [1, 2]: c.alignment = ALIGN_LEFT
                elif col_idx == 3: c.alignment = ALIGN_RIGHT; c.number_format = "#,##0"
                elif col_idx in [4, 5]: c.alignment = ALIGN_RIGHT; c.number_format = '0.00 "€"'
                elif col_idx in [6, 7, 8, 9, 10]:
                    c.alignment = ALIGN_RIGHT
                    c.number_format = "0.0%"
                    if col_idx == 6:
                        if v < 0.99: c.fill = GREEN_FILL
                        elif v > 1.01: c.fill = RED_FILL
                        else: c.fill = YELLOW_FILL
            ws_res.row_dimensions[row_curr].height = 19
            row_curr += 1

    # --- Secção 3: Comparativo Evolutivo Continente Loures ---
    row_curr += 2
    ws_res.cell(row=row_curr, column=1, value="3. COMPARATIVO EVOLUTIVO CONTINENTE LOURES: W47 vs W48").font = FONT_SECTION
    row_curr += 1

    headers_s3 = [
        "Semana", "Loja", "Nº Artigos", "PVP Médio Concorrente", "PVP Médio Pingo Doce",
        "Índice Médio Prateleira", "Índice Mediano Prateleira", "% Mais Barato", "% Paridade", "% Mais Caro"
    ]
    for col_idx, h in enumerate(headers_s3, start=1):
        cell = ws_res.cell(row=row_curr, column=col_idx, value=h)
        cell.fill = NAVY_HEADER
        cell.font = FONT_SUBHEADER
        cell.alignment = ALIGN_CENTER
        cell.border = THIN_BORDER
    ws_res.row_dimensions[row_curr].height = 24
    row_curr += 1

    sub_w47_l = m_w47[m_w47["loja_upper"] == "LOURES"]
    sub_w48_l = m_w48[m_w48["loja_upper"] == "LOURES"]

    for sem_name, df_l in [("Semana 47", sub_w47_l), ("Semana 48", sub_w48_l)]:
        n_art = len(df_l)
        avg_conc = df_l["conc_prat"].mean()
        avg_pd = df_l["pvp_pd_prat"].mean()
        avg_idx_prat = df_l["indice_prat"].mean()
        med_idx_prat = df_l["indice_prat"].median()
        pct_barato = (df_l["posicionamento"] == "Mais Barato (<100%)").mean()
        pct_pari = (df_l["posicionamento"] == "Paridade (100%)").mean()
        pct_caro = (df_l["posicionamento"] == "Mais Caro (>100%)").mean()
        
        vals = [sem_name, "Continente Loures", n_art, avg_conc, avg_pd, avg_idx_prat, med_idx_prat, pct_barato, pct_pari, pct_caro]
        for col_idx, v in enumerate(vals, start=1):
            c = ws_res.cell(row=row_curr, column=col_idx, value=v)
            c.font = FONT_DATA
            c.border = THIN_BORDER
            if col_idx in [1, 2]: c.alignment = ALIGN_LEFT
            elif col_idx == 3: c.alignment = ALIGN_RIGHT; c.number_format = "#,##0"
            elif col_idx in [4, 5]: c.alignment = ALIGN_RIGHT; c.number_format = '0.00 "€"'
            elif col_idx in [6, 7, 8, 9, 10]: c.alignment = ALIGN_RIGHT; c.number_format = "0.0%"
        ws_res.row_dimensions[row_curr].height = 19
        row_curr += 1

    for col in ws_res.columns:
        max_len = max(len(str(cell.value or "")) for cell in col)
        col_letter = get_column_letter(col[0].column)
        ws_res.column_dimensions[col_letter].width = max(max_len + 3, 14)

    # ==========================================
    # FOLHA 2: Base_W48_Indices (8846 linhas)
    # ==========================================
    print("Construindo Folha 2: Base_W48_Indices...")
    ws_w48 = wb.create_sheet(title="Base_W48_Indices")
    ws_w48.views.sheetView[0].showGridLines = True

    headers_w48 = [
        "Semana", "Dia", "Categoria", "Cod. Artigo", "Descricao Artigo", "UMV", "Marca Shopping",
        "Insígnia", "Loja", "Shopper", "PVP Conc. Prateleira", "Fator Conversão", "PVP Conc. Convertido",
        "PVP Conc. Convertido c/ Promo", "PVP PD Prateleira", "PVP PD c/ Promo", "PVP Conc. Mínimo", "PVP PD Mínimo",
        "Índice PVP Prateleira", "Índice PVP Mínimo", "Posicionamento", "Diferença Concorrente - PD (€)",
        "Desc Artigo Concorrente", "Área", "Divisão", "Família", "Sub Categoria"
    ]

    for col_idx, h in enumerate(headers_w48, start=1):
        cell = ws_w48.cell(row=1, column=col_idx, value=h)
        cell.fill = NAVY_HEADER
        cell.font = FONT_HEADER
        cell.alignment = ALIGN_CENTER
        cell.border = THIN_BORDER
    ws_w48.row_dimensions[1].height = 26

    cols_export_w48 = [
        "Semana", "Dia", "Descricao Categoria", "cod_artigo", "Descricao Artigo", "UMV", "Marca Shopping",
        m_w48.columns[7], m_w48.columns[8], "Shopper", m_w48.columns[12], m_w48.columns[14], "conc_prat",
        "conc_promo", "pvp_pd_prat", "pvp_pd_promo", "conc_min", "pvp_pd_min",
        "indice_prat", "indice_min", "posicionamento", "diff_eur",
        "Desc Artigo Concorrente", "Descricao Area", "Descricao Divisao", "Descricao Familia", "Descricao Sub Categoria"
    ]

    data_rows_w48 = m_w48[cols_export_w48].values.tolist()

    for r_idx, row_vals in enumerate(data_rows_w48, start=2):
        is_zebra = (r_idx % 2 == 0)
        for c_idx, val in enumerate(row_vals, start=1):
            cell = ws_w48.cell(row=r_idx, column=c_idx, value=val if not pd.isna(val) else None)
            cell.font = FONT_DATA
            cell.border = THIN_BORDER
            if is_zebra:
                cell.fill = ZEBRA_FILL
            
            if c_idx in [1, 2, 4]:
                cell.alignment = ALIGN_CENTER
            elif c_idx in [11, 13, 14, 15, 16, 17, 18, 22]:
                cell.alignment = ALIGN_RIGHT
                cell.number_format = '0.00 "€"'
            elif c_idx == 12:
                cell.alignment = ALIGN_RIGHT
                cell.number_format = "0.0000"
            elif c_idx in [19, 20]:
                cell.alignment = ALIGN_RIGHT
                cell.number_format = "0.0%"
                if c_idx == 19 and val is not None:
                    if val < 0.995: cell.fill = GREEN_FILL
                    elif val > 1.005: cell.fill = RED_FILL
                    else: cell.fill = YELLOW_FILL
            elif c_idx == 21:
                cell.alignment = ALIGN_CENTER
                cell.font = FONT_BOLD
            else:
                cell.alignment = ALIGN_LEFT

    # ==========================================
    # FOLHA 3: Amostra_W47_Original (2198 linhas)
    # ==========================================
    print("Construindo Folha 3: Amostra_W47_Original...")
    ws_w47 = wb.create_sheet(title="Amostra_W47_Original")
    ws_w47.views.sheetView[0].showGridLines = True

    headers_w47 = [
        "Cod. Artigo", "Descricao Artigo", "UMV", "Marca Shopping", "Insígnia", "Loja",
        "PVP Conc. Convertido", "PVP Conc. Convertido c/ Promo", "PVP PD Prateleira", "PVP PD c/ Promo",
        "PVP Conc. Mínimo", "PVP PD Mínimo", "Índice PVP Prateleira", "Índice PVP Mínimo",
        "Posicionamento", "Diferença Concorrente - PD (€)", "Desc Artigo Concorrente"
    ]

    for col_idx, h in enumerate(headers_w47, start=1):
        cell = ws_w47.cell(row=1, column=col_idx, value=h)
        cell.fill = NAVY_HEADER
        cell.font = FONT_HEADER
        cell.alignment = ALIGN_CENTER
        cell.border = THIN_BORDER
    ws_w47.row_dimensions[1].height = 26

    cols_export_w47 = [
        "cod_artigo", "descricao_artigo", "umv", "marca_shopping", "insignia", "loja",
        "conc_prat", "conc_promo", "pvp_pd_prat", "pvp_pd_promo", "conc_min", "pvp_pd_min",
        "indice_prat", "indice_min", "posicionamento", "diff_eur", "Desc Artigo Concorrente"
    ]

    data_rows_w47 = m_w47[cols_export_w47].values.tolist()

    for r_idx, row_vals in enumerate(data_rows_w47, start=2):
        is_zebra = (r_idx % 2 == 0)
        for c_idx, val in enumerate(row_vals, start=1):
            cell = ws_w47.cell(row=r_idx, column=c_idx, value=val if not pd.isna(val) else None)
            cell.font = FONT_DATA
            cell.border = THIN_BORDER
            if is_zebra:
                cell.fill = ZEBRA_FILL
            
            if c_idx == 1:
                cell.alignment = ALIGN_CENTER
            elif c_idx in [7, 8, 9, 10, 11, 12, 16]:
                cell.alignment = ALIGN_RIGHT
                cell.number_format = '0.00 "€"'
            elif c_idx in [13, 14]:
                cell.alignment = ALIGN_RIGHT
                cell.number_format = "0.0%"
                if c_idx == 13 and val is not None:
                    if val < 0.995: cell.fill = GREEN_FILL
                    elif val > 1.005: cell.fill = RED_FILL
                    else: cell.fill = YELLOW_FILL
            elif c_idx == 15:
                cell.alignment = ALIGN_CENTER
                cell.font = FONT_BOLD
            else:
                cell.alignment = ALIGN_LEFT

    out_desktop = r"C:\Users\gonca\Desktop\Indice_Preco_Marca_vs_PD.xlsx"
    out_official = r"C:\Users\gonca\Desktop\site\Promo-Scanner\Dados Novos\Relatorios Oficiais\Indice_Preco_Marca_vs_PD.xlsx"

    # Always save to official repository first
    wb.save(out_official)
    print(f"Sucesso: Guardado em {out_official}")

    saved_desktop = False
    for path in [
        r"C:\Users\gonca\Desktop\Indice_Preco_Marca_vs_PD.xlsx",
        r"C:\Users\gonca\Desktop\Indice_Preco_Marca_vs_PD_atualizado.xlsx",
        r"C:\Users\gonca\Desktop\Indice_Preco_Marca_vs_PD_v2.xlsx"
    ]:
        try:
            wb.save(path)
            print(f"Sucesso: Guardado no Ambiente de Trabalho em {path}")
            saved_desktop = True
            break
        except Exception as e:
            continue
    if not saved_desktop:
        print("Aviso: Ficheiro no Desktop bloqueado pelo Excel. Atualizado com sucesso na pasta oficial!")
    print("Processamento concluído com êxito!")

if __name__ == "__main__":
    build_price_index_report()
