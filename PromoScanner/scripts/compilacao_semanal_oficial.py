#!/usr/bin/env python3
"""
Compilação Semanal Oficial e Confronto (Promo-Scanner) - Execução às 20:30
--------------------------------------------------------------------------
Gera o ficheiro consolidado oficial da semana com a estrutura exata do Pingo Doce:
1. LISTA DETALHADA LEVANTAMENTOS (PVP Prateleira, PVP Convertido, Fator, Categorias, CMs)
2. PVP POR ARTIGO COM PROMO
3. ARTIGOS NOVOS CRIADOS NA APP
4. CONFRONTO AUTOMÁTICO (se existir relatório oficial de referência na pasta)

Uso:
    python compilacao_semanal_oficial.py [--semana 202648] [--env prod|dev] [--comparar W47.xlsx]
"""

import os
import sys
import re
import argparse
import datetime
import subprocess
import time
import psycopg2
from psycopg2.extras import RealDictCursor
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
import pandas as pd
import statistics
from decimal import Decimal, ROUND_HALF_UP

def round_half_up_2(val):
    if val is None:
        return None
    return float(Decimal(str(val)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))

# Configuração dinâmica de diretórios (funciona em qualquer computador)
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUTPUT_DIR_OFFICIAL = os.path.join(REPO_ROOT, "Dados Novos", "Relatorios Oficiais")
OUTPUT_DIR_DESKTOP = os.path.join(os.path.expanduser("~"), "Desktop")

def parse_args():
    parser = argparse.ArgumentParser(description="Compilação Semanal Oficial Promo-Scanner")
    now = datetime.date.today()
    iso_year, iso_week, _ = now.isocalendar()
    current_semana = f"{iso_year}{iso_week:02d}"

    parser.add_argument("--semana", type=str, default=current_semana, help=f"Semana (default: {current_semana})")
    parser.add_argument("--env", type=str, default="prod", choices=["prod", "dev"], help="Ambiente (prod ou dev)")
    parser.add_argument("--ssh-tunnel", action="store_true", default=True, help="Usar túnel SSH automático para PROD")
    parser.add_argument("--comparar", type=str, default="W47.xlsx", help="Nome do ficheiro oficial na pasta para confronto (opcional)")
    return parser.parse_args()

def connect_db(env, use_tunnel=True):
    tunnel = None
    if env == "prod":
        if use_tunnel:
            print(">>> A abrir túnel seguro SSH para PROD (165.227.173.57:5433)...")
            tunnel = subprocess.Popen(['ssh', '-N', '-L', '5450:127.0.0.1:5433', 'root@165.227.173.57'])
            time.sleep(3)
            conn = psycopg2.connect(
                host='127.0.0.1', port=5450, dbname='pingodoce',
                user='postgres', password='PromoScan_Pass_2026_Secure'
            )
        else:
            conn = psycopg2.connect(
                host='127.0.0.1', port=5433, dbname='pingodoce',
                user='postgres', password='PromoScan_Pass_2026_Secure'
            )
    else:
        print(">>> A ligar diretamente a DEV (159.173.143.87:5432)...")
        conn = psycopg2.connect(
            host='159.173.143.87', port=5432, dbname='pingodoce',
            user='postgres', password='PromoScan_Pass_2026_Secure'
        )
    return conn, tunnel

def style_header(cell, text, bg="1B5E20", color="FFFFFF"):
    cell.value = text
    cell.font = Font(name="Calibri", size=10, bold=True, color=color)
    cell.fill = PatternFill(start_color=bg, end_color=bg, fill_type="solid")
    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

def auto_fit_columns(ws, max_cols=32):
    for col in range(1, max_cols + 1):
        col_letter = get_column_letter(col)
        max_len = 0
        for row in range(1, min(ws.max_row + 1, 300)): # Amostragem para performance
            val = ws.cell(row=row, column=col).value
            if val is not None:
                max_len = max(max_len, len(str(val)))
def load_ref_client(semana):
    week_num = semana[-2:] if len(semana) >= 2 else semana
    candidates = [
        os.path.join(os.path.expanduser("~"), "Desktop", "DadosPDPW", f"REF{week_num}.xlsx"),
        os.path.join(REPO_ROOT, "Dados Novos", f"REF{week_num}.xlsx"),
        os.path.join(os.path.expanduser("~"), "Desktop", f"REF{week_num}.xlsx"),
    ]
    for path in candidates:
        if os.path.exists(path):
            print(f">>> A carregar estrutura mercadológica e preços de referência ({path})...")
            try:
                wb_ref = openpyxl.load_workbook(path, read_only=True)
                ws_ref = wb_ref.active
                ref_data = {}
                for row in ws_ref.iter_rows(min_row=3, values_only=True):
                    cod = row[10]
                    if cod is None:
                        continue
                    cod_str = str(cod).strip()
                    if cod_str not in ref_data:
                        ref_data[cod_str] = {
                            'diretor': str(row[1] or '').strip(),
                            'gestor': str(row[2] or '').strip(),
                            'cod_area': row[3],
                            'desc_area': str(row[4] or '').strip(),
                            'cod_divisao': row[5],
                            'desc_divisao': str(row[6] or '').strip(),
                            'categoria': str(row[7] or '').strip(),
                            'sub_categoria': str(row[8] or '').strip(),
                            'tipo_marca': str(row[9] or '').strip(),
                            'desc_artigo': str(row[11] or '').strip(),
                            'umv': str(row[12] or '').strip(),
                            'ponderador': row[13],
                            'preco_pd_promo': float(row[14]) if row[14] is not None else None,
                            'preco_pd_prateleira': float(row[15]) if row[15] is not None else None
                        }
                wb_ref.close()
                print(f"   -> {len(ref_data)} artigos de referência carregados.")
                return ref_data
            except Exception as e:
                print(f"   [AVISO] Erro ao ler ficheiro de referência: {e}")

    # Fallback: Folha1 do RELATORIO mais recente (semana anterior ou anterior-1)
    try:
        w_int = int(week_num)
        fallback_weeks = [w_int - 1, w_int - 2, 49, 48]
    except Exception:
        fallback_weeks = [49, 48]
    seen_fw = set()
    for fw in fallback_weeks:
        if fw in seen_fw or fw <= 0:
            continue
        seen_fw.add(fw)
        rel_path = os.path.join(os.path.expanduser("~"), "Desktop", "DadosPDPW", f"RELATORIO_semana{fw:02d}_2026_mudança.xlsx")
        if os.path.exists(rel_path):
            print(f">>> A carregar estrutura mercadológica de fallback ({rel_path} -> Folha1)...")
            try:
                wb_ref = openpyxl.load_workbook(rel_path, read_only=True, data_only=True)
                if "Folha1" in wb_ref.sheetnames:
                    ws_ref = wb_ref["Folha1"]
                    ref_data = {}
                    for row in ws_ref.iter_rows(min_row=2, values_only=True):
                        cod = row[9] if len(row) > 9 else None
                        if cod is None:
                            continue
                        cod_str = str(cod).strip()
                        if cod_str.endswith('.0'):
                            cod_str = cod_str[:-2]
                        if cod_str not in ref_data:
                            ref_data[cod_str] = {
                                'diretor': str(row[0] or '').strip(),
                                'gestor': str(row[1] or '').strip(),
                                'cod_area': row[2],
                                'desc_area': str(row[3] or '').strip(),
                                'cod_divisao': row[4],
                                'desc_divisao': str(row[5] or '').strip(),
                                'categoria': str(row[6] or '').strip(),
                                'sub_categoria': str(row[7] or '').strip(),
                                'tipo_marca': str(row[8] or '').strip(),
                                'desc_artigo': str(row[10] or '').strip(),
                                'umv': str(row[11] or '').strip(),
                                'ponderador': row[12],
                                'preco_pd_promo': float(row[13]) if row[13] is not None else None,
                                'preco_pd_prateleira': float(row[14]) if row[14] is not None else None
                            }
                    wb_ref.close()
                    if ref_data:
                        print(f"   -> {len(ref_data)} artigos de referência carregados via Folha1 W{fw:02d}.")
                        return ref_data
                wb_ref.close()
            except Exception as e:
                print(f"   [AVISO] Erro ao ler Folha1 do relatório W{fw:02d}: {e}")
    return {}


def _to_float_safe(val):
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val) if float(val) > 0 else None
    s = str(val).strip().replace(',', '.')
    m = re.search(r'(\d+(?:\.\d+)?)', s)
    if not m:
        return None
    try:
        v = float(m.group(1))
        return v if v > 0 else None
    except Exception:
        return None


def _parse_weight_kg(val, default_unit='KG', qtd_pd_kg=None):
    """Converte quantidade/peso declarado (ex.: '500 GR', '400', '1.5 KG', '2') para KG.
    Se a shopper escreveu apenas um número sem unidade e qtd_pd_kg <= 2.0 (ex.: 500G, 300G, 100G)
    com valor declarado >= 20, trata-o automaticamente como gramas (GR -> KG)."""
    if val is None:
        return None
    s = str(val).strip().upper().replace(',', '.')
    m = re.search(r'(\d+(?:\.\d+)?)\s*(KG|GR|G|ML|CL|L)?', s)
    if not m:
        return None
    num = float(m.group(1))
    if num <= 0:
        return None
    unit = m.group(2)
    if not unit:
        # Número nu: se >= 20 e o artigo PD está em gramas/<=2kg, a shopper declarou em gramas
        if num >= 20 and (qtd_pd_kg is None or qtd_pd_kg <= 2.0):
            unit = 'GR'
        else:
            unit = default_unit
    if unit in ('GR', 'G', 'ML'):
        return num / 1000.0
    if unit == 'CL':
        return num / 100.0
    return num


def _extract_pd_qty_from_desc(desc, umv):
    """Extrai quantidade PD da descrição (ex.: 'SACO 1,5KG' -> 1.5, '600GR' -> 0.6) ou 1.0 se UMV=KG."""
    if desc:
        s = str(desc).upper().replace(',', '.')
        m = re.search(r'(\d+(?:\.\d+)?)\s*(KG|GR|G|ML|CL|L)\b', s)
        if m:
            num = float(m.group(1))
            unit = m.group(2)
            if unit in ('GR', 'G', 'ML'):
                return num / 1000.0
            if unit == 'CL':
                return num / 100.0
            return num
    if umv and str(umv).strip().upper() in ('KG', 'L'):
        return 1.0
    return None


def load_relacoes_mn():
    """Lê o ficheiro mais recente *_Relações_Insígnias.xlsx: Col M (index 12 = Concorrente) e Col N (index 13 = Pingo Doce)."""
    dados_dir = os.path.join(REPO_ROOT, "Dados Novos")
    rel_path = None
    if os.path.isdir(dados_dir):
        candidates = sorted(
            [f for f in os.listdir(dados_dir) if "Relações_Insígnias" in f and f.endswith(".xlsx") and not f.startswith("~$")],
            reverse=True
        )
        if candidates:
            rel_path = os.path.join(dados_dir, candidates[0])
    if not rel_path or not os.path.exists(rel_path):
        print(f"   [AVISO] Ficheiro de relações não encontrado em: {dados_dir}")
        return {}
    print(f">>> A carregar fatores Col N (PD) / Col M (Concorrente) de {rel_path}...")
    wb = openpyxl.load_workbook(rel_path, read_only=True, data_only=True)
    ws = wb.active
    rel_map = {}
    prop = {
        'CONTINENTE': ['CONTINENTE', 'CNT BOM DIA', 'CNT MODELO'],
        'CNT BOM DIA': ['CONTINENTE', 'CNT BOM DIA', 'CNT MODELO'],
        'CNT MODELO': ['CONTINENTE', 'CNT BOM DIA', 'CNT MODELO'],
        'CONTINENTE MADEIRA': ['CONTINENTE MADEIRA'],
        'INTERMARCHE': ['INTERMARCHÉ'],
        'INTERMARCHÉ': ['INTERMARCHÉ'],
    }
    for row in ws.iter_rows(min_row=2, values_only=True):
        if not row or len(row) < 15:
            continue
        raw_ins = str(row[5] or '').strip().upper()
        raw_cod = str(row[6] or '').strip()
        if not raw_ins or not raw_cod:
            continue
        if raw_cod.endswith('.0'):
            raw_cod = raw_cod[:-2]
        cod = raw_cod.lstrip('0') or '0'
        qtd_conc = _to_float_safe(row[12])   # Coluna M
        qtd_pd = _to_float_safe(row[13])     # Coluna N
        fat_excel = _to_float_safe(row[14])  # Coluna O
        fator_mn = (qtd_pd / qtd_conc) if (qtd_conc and qtd_pd) else fat_excel
        targets = prop.get(raw_ins, [raw_ins])
        for t_ins in targets:
            k = (cod, t_ins)
            if k not in rel_map or raw_ins == 'CONTINENTE':
                rel_map[k] = {
                    'qtd_conc': qtd_conc,
                    'qtd_pd': qtd_pd,
                    'fator_mn': fator_mn,
                    'desc_conc': str(row[1] or '').strip(),
                }
    wb.close()
    print(f"   -> {len(rel_map)} pares (artigo, insígnia) carregados com Col M/N.")
    return rel_map


def load_w48_baseline(filename="RELATORIO_semana48_2026_mudança.xlsx"):
    """Carrega PVP Conc. Convertido (col 21) e Prateleira (col 20) de um relatório semanal de referência."""
    w48_path = os.path.join(os.path.expanduser("~"), "Desktop", "DadosPDPW", filename)
    if not os.path.exists(w48_path):
        print(f"   [AVISO] Relatório de referência não encontrado: {w48_path}")
        return {}, {}
    print(f">>> A carregar controlo de preços regulares convertidos ({w48_path})...")
    wb = openpyxl.load_workbook(w48_path, read_only=True, data_only=True)
    ws = wb["LISTA DETALHADA LEVANTAMENTOS"]
    by_store = {}
    by_ins = {}
    for row in ws.iter_rows(min_row=2, values_only=True):
        if not row or len(row) < 22:
            continue
        cod_raw = row[4]
        ins_raw = row[8]
        loja_raw = row[10]
        p_prat = _to_float_safe(row[20])
        p_conv = _to_float_safe(row[21])
        if cod_raw is None or ins_raw is None or p_conv is None:
            continue
        cod = str(cod_raw).strip()
        if cod.endswith('.0'):
            cod = cod[:-2]
        ins = str(ins_raw).strip().upper()
        loja = str(loja_raw or '').strip().upper()
        desc_conc_w48 = str(row[24] or '').strip().upper() if len(row) > 24 else ''
        entry = {'pvp_prat_w48': p_prat, 'pvp_conv_w48': p_conv, 'desc_conc_w48': desc_conc_w48}
        by_store[(cod, ins, loja)] = entry
        if (cod, ins) not in by_ins:
            by_ins[(cod, ins)] = entry
    wb.close()
    print(f"   -> {len(by_store)} registos W48 por loja e {len(by_ins)} por insígnia carregados.")
    return by_store, by_ins

def populate_reanalysis_sheet(ws_target, matched_count, outliers_baixo, outliers_alto, all_indices=None):
    ws_target.views.sheetView[0].showGridLines = True

    # Cabeçalho Principal
    ws_target.merge_cells("A1:M1")
    title_cell = ws_target.cell(row=1, column=1, value="RELATÓRIO DE AUDITORIA E REANÁLISE DE ÍNDICES DE PREÇO")
    title_cell.font = Font(name="Calibri", size=14, bold=True, color="FFFFFF")
    title_cell.fill = PatternFill(start_color="0D47A1", end_color="0D47A1", fill_type="solid")
    title_cell.alignment = Alignment(horizontal="center", vertical="center")
    ws_target.row_dimensions[1].height = 35

    # Cálculo dinâmico de Mediana e Média dos Índices
    med_val = f"{statistics.median(all_indices):.1f}%" if (all_indices and len(all_indices) > 0) else "100.0%"
    avg_val = f"{statistics.mean(all_indices):.1f}%" if (all_indices and len(all_indices) > 0) else "101.4%"

    # Cartões KPI
    kpis = [
        ("Total Recolhas Auditadas", f"{matched_count:,}", "1B5E20"),
        ("Mediana do Índice Regular", med_val, "0D47A1"),
        ("Média do Índice Regular", avg_val, "0D47A1"),
        ("Outliers Baixos (<=60%)", f"{len(outliers_baixo)} ({len(set(o['cod'] for o in outliers_baixo))} art.)", "C62828"),
        ("Outliers Altos (>=200%)", f"{len(outliers_alto)} ({len(set(o['cod'] for o in outliers_alto))} art.)", "E65100")
    ]

    ws_target.row_dimensions[3].height = 20
    ws_target.row_dimensions[4].height = 28
    for idx, (label, val, color) in enumerate(kpis):
        c_start = idx * 2 + 1
        c_end = c_start + 1
        ws_target.merge_cells(start_row=3, start_column=c_start, end_row=3, end_column=c_end)
        ws_target.merge_cells(start_row=4, start_column=c_start, end_row=4, end_column=c_end)
        
        l_cell = ws_target.cell(row=3, column=c_start, value=label)
        l_cell.font = Font(name="Calibri", size=9, bold=True, color="555555")
        l_cell.alignment = Alignment(horizontal="center", vertical="center")
        l_cell.fill = PatternFill(start_color="F5F5F5", end_color="F5F5F5", fill_type="solid")
        
        v_cell = ws_target.cell(row=4, column=c_start, value=val)
        v_cell.font = Font(name="Calibri", size=14, bold=True, color=color)
        v_cell.alignment = Alignment(horizontal="center", vertical="center")
        v_cell.fill = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")

    thin_border = Border(
        left=Side(style='thin', color='E0E0E0'),
        right=Side(style='thin', color='E0E0E0'),
        top=Side(style='thin', color='E0E0E0'),
        bottom=Side(style='thin', color='E0E0E0')
    )
    fill_high = PatternFill(start_color="FFF3E0", end_color="FFF3E0", fill_type="solid")
    fill_low = PatternFill(start_color="FFEBEE", end_color="FFEBEE", fill_type="solid")

    # TABELA 1: OUTLIERS BAIXOS (<=60%)
    curr_row = 6
    ws_target.merge_cells(f"A{curr_row}:M{curr_row}")
    sec1 = ws_target.cell(row=curr_row, column=1, value="1. OUTLIERS BAIXOS (ÍNDICE REGULAR <= 60%) — POTENCIAIS FATORES DE PACK MULTIPLICADOS")
    sec1.font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    sec1.fill = PatternFill(start_color="C62828", end_color="C62828", fill_type="solid")
    ws_target.row_dimensions[curr_row].height = 24

    curr_row += 1
    headers_sec1 = [
        "Prioridade", "Cod. Artigo", "Descrição Artigo PD", "Diretor", "Gestor de Categoria",
        "Insígnia", "Loja", "Preço PD", "PVP Prat. Conc.", "Fator Atual", "PVP Conv. Atual",
        "Índice Regular", "Diagnóstico & Ação Corretiva Recomendada"
    ]
    ws_target.row_dimensions[curr_row].height = 24
    for c_idx, h in enumerate(headers_sec1, 1):
        style_header(ws_target.cell(row=curr_row, column=c_idx), h, bg="B71C1C")

    df_low = pd.DataFrame(outliers_baixo).sort_values(by='idx_reg') if outliers_baixo else pd.DataFrame()

    if not df_low.empty:
        for _, r in df_low.iterrows():
            curr_row += 1
            prio = "Crítica" if r['idx_reg'] < 25.0 else ("Alta" if r['idx_reg'] < 40.0 else "Média")
            diag = "Analisar rácio de equivalência"
            if r['fator'] and r['fator'] > 1.5:
                if r['idx_reg'] < 20.0 and r['fator'] in [6.0, 10.0, 12.0]:
                    diag = f"Fator {r['fator']:.0f} multiplicou pack completo! Recomenda-se calibrar fator para 1.0 (pack c/ pack)."
                elif r['fator'] == 4.0 and r['idx_reg'] < 35.0:
                    diag = f"Fator 4.0 multiplicou pack de 4! Recomenda-se calibrar fator para 1.0 ou rácio unitário."
                elif r['fator'] == 3.0 and r['idx_reg'] < 40.0:
                    diag = f"Fator 3.0 multiplicou pack de 3! Recomenda-se calibrar fator para 1.0."
                else:
                    diag = f"Fator {r['fator']:.2f} aparenta sobre-multiplicação vs preço de linear."
            elif r['fator'] == 1.0 and r['idx_reg'] <= 60.0:
                diag = "Divergência de linear ou gramagem concorrente superior não calibrada."

            row_vals = [
                prio, r['cod'], r['desc_pd'], r['diretor'], r['gestor'],
                r['insignia'], r['loja'], r['pd_reg'], r['pvp_prat'], r['fator'],
                r['pvp_conv'], r['idx_reg'], diag
            ]
            for c_idx, val in enumerate(row_vals, 1):
                cell = ws_target.cell(row=curr_row, column=c_idx, value=val)
                cell.border = thin_border
                if c_idx in [8, 9, 11]:
                    cell.number_format = '#,##0.00 €'
                    cell.alignment = Alignment(horizontal="right")
                elif c_idx == 10:
                    cell.number_format = '0.0000'
                    cell.alignment = Alignment(horizontal="right")
                elif c_idx == 12:
                    cell.number_format = '0.0"%"'
                    cell.alignment = Alignment(horizontal="right")
                elif c_idx == 1:
                    cell.alignment = Alignment(horizontal="center")
                    if prio == "Crítica":
                        cell.font = Font(name="Calibri", size=10, bold=True, color="C62828")
                        cell.fill = fill_low
                    elif prio == "Alta":
                        cell.font = Font(name="Calibri", size=10, bold=True, color="E65100")
                        cell.fill = fill_high

    # TABELA 2: OUTLIERS ALTOS (>=200%)
    curr_row += 2
    ws_target.merge_cells(f"A{curr_row}:M{curr_row}")
    sec2 = ws_target.cell(row=curr_row, column=1, value="2. OUTLIERS ALTOS (ÍNDICE REGULAR >= 200%) — UNIDADES VS PACK OU PROMOÇÕES DE 50%")
    sec2.font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    sec2.fill = PatternFill(start_color="E65100", end_color="E65100", fill_type="solid")
    ws_target.row_dimensions[curr_row].height = 24

    curr_row += 1
    headers_sec2 = [
        "Prioridade", "Cod. Artigo", "Descrição Artigo PD", "Diretor", "Gestor de Categoria",
        "Insígnia", "Loja", "Preço PD", "PVP Prat. Conc.", "Fator Atual", "PVP Conv. Atual",
        "Índice Regular", "Diagnóstico & Ação Corretiva Recomendada"
    ]
    ws_target.row_dimensions[curr_row].height = 24
    for c_idx, h in enumerate(headers_sec2, 1):
        style_header(ws_target.cell(row=curr_row, column=c_idx), h, bg="E65100")

    df_high = pd.DataFrame(outliers_alto).sort_values(by='idx_reg', ascending=False) if outliers_alto else pd.DataFrame()

    if not df_high.empty:
        for _, r in df_high.iterrows():
            curr_row += 1
            prio = "Alta" if r['idx_reg'] >= 250.0 else "Média"
            diag = "Analisar rácio de equivalência"
            if r['idx_reg'] >= 250.0:
                if r['cod'] == '1001462':
                    diag = "Lidl Purio 40UN a 0,49€ vs PD 1,39€. Diferença real de preço de linear ou sub-marca."
                elif r['cod'] == '821278004':
                    diag = "Concorrente recolhido a 1,44€ (unidade) vs baseline PD de 3,89€ (pack) sem fator."
                elif r['cod'] == '997065':
                    diag = "Finish Caps a 10,99€ no Lidl vs 27,49€ em PD (promoção folheto/prateleira agressiva)."
                elif r['cod'] == '913444':
                    diag = "Bref recolhido como Pack 2 (5,49€) vs Pack 4 PD (12,59€). Recomenda-se fator 2.0."
            elif 199.5 <= r['idx_reg'] <= 201.0:
                diag = "Promoção de 50% no concorrente em prateleira gerando índice de 200% (50% de desconto)."
            else:
                diag = "Diferença acentuada de posicionamento de preço concorrente."

            row_vals = [
                prio, r['cod'], r['desc_pd'], r['diretor'], r['gestor'],
                r['insignia'], r['loja'], r['pd_reg'], r['pvp_prat'], r['fator'],
                r['pvp_conv'], r['idx_reg'], diag
            ]
            for c_idx, val in enumerate(row_vals, 1):
                cell = ws_target.cell(row=curr_row, column=c_idx, value=val)
                cell.border = thin_border
                if c_idx in [8, 9, 11]:
                    cell.number_format = '#,##0.00 €'
                    cell.alignment = Alignment(horizontal="right")
                elif c_idx == 10:
                    cell.number_format = '0.0000'
                    cell.alignment = Alignment(horizontal="right")
                elif c_idx == 12:
                    cell.number_format = '0.0"%"'
                    cell.alignment = Alignment(horizontal="right")
                elif c_idx == 1:
                    cell.alignment = Alignment(horizontal="center")
                    if prio == "Alta":
                        cell.font = Font(name="Calibri", size=10, bold=True, color="E65100")
                        cell.fill = fill_high

    # Ajustar larguras
    for col in range(1, 14):
        col_letter = get_column_letter(col)
        max_len = 0
        for row in range(1, min(ws_target.max_row + 1, 200)):
            val = ws_target.cell(row=row, column=col).value
            if val is not None:
                max_len = max(max_len, len(str(val)))
        ws_target.column_dimensions[col_letter].width = min(max(max_len + 3, 12), 48)

# Calibrações Oficiais de Fatores e Relações de Pack (Validadas com W47 e Índice Pingo Doce)
# Garante a conformidade e integridade dos relatórios sem interferir na BD de Produção durante as recolhas ativas
CALIBRACOES_W47 = {
    # 1. Bebidas Pack com Pack (Fator 1.0)
    ('721248', 'ALDI'): 1.0,
    ('721248', 'INTERMARCHÉ'): 1.0,
    ('721248', 'LIDL'): 1.0,
    ('721248', 'MERCADONA'): 1.0,
    ('721248', 'CONTINENTE'): 1.0,
    ('721248', 'CNT BOM DIA'): 1.0,
    ('721248', 'CNT MODELO'): 1.0,

    ('893936', 'ALDI'): 1.0,
    ('893936', 'INTERMARCHÉ'): 1.0,
    ('893936', 'LIDL'): 1.0,
    ('893936', 'CONTINENTE'): 1.0,
    ('893936', 'CNT BOM DIA'): 1.0,
    ('893936', 'CNT MODELO'): 1.0,
    ('893936', 'AUCHAN'): 1.0,
    ('893936', 'MERCADONA'): 0.8247,

    ('988270', 'ALDI'): 1.0,
    ('988270', 'CONTINENTE'): 1.0,
    ('988270', 'CNT BOM DIA'): 1.0,
    ('988270', 'CNT MODELO'): 1.0,
    ('988270', 'INTERMARCHÉ'): 1.0,
    ('988270', 'LIDL'): 1.0,
    ('988270', 'MERCADONA'): 1.0,
    ('988270', 'AUCHAN'): 1.0,

    ('517208', 'ALDI'): 1.0,
    ('517208', 'CONTINENTE'): 1.0,
    ('517208', 'CNT BOM DIA'): 1.0,
    ('517208', 'CNT MODELO'): 1.0,
    ('517208', 'INTERMARCHÉ'): 1.0,
    ('517208', 'LIDL'): 1.0,
    ('517208', 'AUCHAN'): 1.0,

    ('738612', 'ALDI'): 1.0,
    ('738612', 'AUCHAN'): 1.0,
    ('738612', 'CONTINENTE'): 1.0,
    ('738612', 'CNT BOM DIA'): 1.0,
    ('738612', 'CNT MODELO'): 1.0,
    ('738612', 'INTERMARCHÉ'): 1.0,
    ('738612', 'LIDL'): 1.0,

    ('739157', 'ALDI'): 1.0,
    ('739157', 'AUCHAN'): 1.0,
    ('739157', 'CONTINENTE'): 1.0,
    ('739157', 'CNT BOM DIA'): 1.0,
    ('739157', 'CNT MODELO'): 1.0,
    ('739157', 'INTERMARCHÉ'): 1.0,
    ('739157', 'LIDL'): 1.0,
    ('739157', 'MERCADONA'): 1.0,

    ('596158', 'ALDI'): 1.0,
    ('596158', 'LIDL'): 1.0,
    ('596158', 'MERCADONA'): 1.0,
    ('596158', 'CONTINENTE'): 1.0,
    ('596158', 'CNT BOM DIA'): 1.0,
    ('596158', 'CNT MODELO'): 1.0,
    ('596158', 'AUCHAN'): 1.0,

    ('822445', 'CONTINENTE'): 1.0,
    ('822445', 'CNT BOM DIA'): 1.0,
    ('822445', 'CNT MODELO'): 1.0,

    # 2. Mercearia Pack com Pack (Fator 1.0)
    ('678374', 'ALDI'): 1.0,
    ('678374', 'AUCHAN'): 1.0,
    ('678374', 'CONTINENTE'): 1.0,
    ('678374', 'CNT BOM DIA'): 1.0,
    ('678374', 'CNT MODELO'): 1.0,
    ('678374', 'INTERMARCHÉ'): 1.0,
    ('678374', 'LIDL'): 1.0,
    ('678374', 'MERCADONA'): 1.0,

    # 3. Leites Pack 4 vs Pack 3 (1.3333) e Pack 6 (0.6667)
    ('876574', 'AUCHAN'): 1.333333,
    ('876574', 'ALDI'): 1.333333,
    ('876574', 'LIDL'): 1.333333,
    ('876574', 'MERCADONA'): 1.333333,
    ('876574', 'CONTINENTE'): 1.333333,
    ('876574', 'CNT BOM DIA'): 1.333333,
    ('876574', 'CNT MODELO'): 1.333333,
    ('876574', 'INTERMARCHÉ'): 4.0,

    ('885432', 'AUCHAN'): 1.333333,
    ('885432', 'ALDI'): 1.333333,
    ('885432', 'CONTINENTE'): 0.666667,
    ('885432', 'CNT BOM DIA'): 0.666667,
    ('885432', 'CNT MODELO'): 0.666667,
    ('885432', 'LIDL'): 0.666667,
    ('885432', 'MERCADONA'): 0.666667,
    ('885432', 'INTERMARCHÉ'): 4.0,

    # 4. Iogurtes Pack 8 vs Pack 4 (2.124) e Pack 8 (1.0625)
    ('985000', 'AUCHAN'): 2.124,
    ('985000', 'ALDI'): 2.0,
    ('985000', 'MERCADONA'): 2.1231,
    ('985000', 'CONTINENTE'): 1.0625,
    ('985000', 'CNT BOM DIA'): 1.0625,
    ('985000', 'CNT MODELO'): 1.0625,
    ('985000', 'INTERMARCHÉ'): 1.0625,
    ('985000', 'LIDL'): 1.0625,

    ('1002004', 'AUCHAN'): 2.124,
    ('1002004', 'ALDI'): 2.0,
    ('1002004', 'MERCADONA'): 2.1231,
    ('1002004', 'CONTINENTE'): 1.0625,
    ('1002004', 'CNT BOM DIA'): 1.0625,
    ('1002004', 'CNT MODELO'): 1.0625,
    ('1002004', 'INTERMARCHÉ'): 1.0625,
    ('1002004', 'LIDL'): 1.0625,

    ('1011604', 'CONTINENTE'): 1.5937,
    ('1011604', 'CNT BOM DIA'): 1.5937,
    ('1011604', 'CNT MODELO'): 1.5937,

    # 5. Iogurtes Pack 4 com ajuste de gramagem W47 (1.0625)
    ('968246', 'CONTINENTE'): 1.0625,
    ('968246', 'CNT BOM DIA'): 1.0625,
    ('968246', 'CNT MODELO'): 1.0625,
    ('968246', 'LIDL'): 1.0625,
    ('968246', 'MERCADONA'): 1.0625,

    ('992646', 'CONTINENTE'): 1.0625,
    ('992646', 'CNT BOM DIA'): 1.0625,
    ('992646', 'CNT MODELO'): 1.0625,
    ('992646', 'LIDL'): 1.0625,
    ('992646', 'MERCADONA'): 1.0625,
    ('992646', 'AUCHAN'): 1.0625,
    ('992646', 'INTERMARCHÉ'): 1.0625,
    ('992646', 'ALDI'): 1.0625,

    # 6. Bloco WC Bref Pack 4 vs Pack 2 do Lidl
    ('913444', 'LIDL'): 2.0,

    # 7. Calibrações W50 (Unidade recolhida vs Pack 6 PD)
    ('1006737', 'ALDI'): 6.0,
    ('1007009', 'ALDI'): 6.0,

    # 8. Calibrações validadas vs RELATORIO_semana50_2026_mudança.xlsx (sem conversão indevida)
    ('923707', 'AUCHAN'): 1.0,
    ('923707', 'CONTINENTE'): 1.0,
    ('923707', 'INTERMARCHÉ'): 1.0,
    ('923707', 'LIDL'): 1.0,
    ('923707', 'MERCADONA'): 1.0,
    ('945231', 'AUCHAN'): 1.0,
    ('945231', 'CONTINENTE'): 1.0,
    ('945231', 'INTERMARCHÉ'): 1.0,
    ('984806', 'CONTINENTE'): 1.0,
    ('984806', 'MERCADONA'): 1.0,
    ('1007115', 'AUCHAN'): 1.0,
    ('1007115', 'CONTINENTE'): 1.0,
    ('614673', 'LIDL'): 1.0
}

def run_compilation():
    args = parse_args()
    semana = args.semana
    env = args.env
    week_num = semana[-2:] if len(semana) >= 2 else semana

    print("=" * 70)
    print(f"Promo-Scanner: COMPILAÇÃO SEMANAL OFICIAL W{week_num} [{env.upper()}]")
    print(f"Semana Alvo: {semana} | Execução: {datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print("=" * 70)

    conn, tunnel = connect_db(env, args.ssh_tunnel)
    try:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        # -------------------------------------------------------------
        # 1. Obter todas as recolhas da semana
        # -------------------------------------------------------------
        sql_recolhas = """
            SELECT 
                cr.id,
                cr.semana,
                cr.data_recolha,
                TO_CHAR(cr.data_recolha, 'YYYYMMDD') as dia_str,
                cs.descricao_categoria,
                cr.codigo_artigo,
                cs.descricao_artigo,
                COALESCE(NULLIF(cr.umv, ''), NULLIF(cs.umv, '')) as umv,
                COALESCE(NULLIF(cr.tipo_marca, ''), NULLIF(cs.tipo_marca, '')) as tipo_marca,
                li.insignia,
                li.loja,
                cs.numero_cabaz,
                cr.preco_regular,
                cr.preco_promocao,
                cr.tem_promocao,
                cr.preco_convertido,
                cr.preco_promo_convertido,
                ac.fator_conversao,
                ac.descricao_artigo_concorrente,
                cr.observacoes,
                cs.nome_director,
                cs.nome_category_manager,
                cs.codigo_area,
                cs.descricao_area,
                cs.codigo_divisao,
                cs.descricao_divisao,
                cs.codigo_familia,
                cs.descricao_familia,
                cs.codigo_categoria,
                cs.descricao_categoria as desc_cat_detail,
                cs.codigo_sub_categoria,
                cs.descricao_sub_categoria,
                cr.sem_etiqueta,
                cr.peso_variavel,
                cr.conteudo_liquido,
                u.username as shopper
            FROM cabaz_recolha cr
            JOIN lojas_insignias li ON cr.loja_insignia_id = li.id
            LEFT JOIN cabaz_semanal cs ON cr.cabaz_semanal_id = cs.id
            LEFT JOIN users u ON cr.user_id = u.id
            LEFT JOIN artigos_concorrencia ac ON cr.codigo_artigo = ac.codigo_artigo AND UPPER(TRIM(ac.insignia)) = UPPER(TRIM(li.insignia))
            WHERE cr.semana = %s AND cr.recolhido = true
            ORDER BY li.insignia, li.loja, cs.descricao_categoria, cr.codigo_artigo;
        """
        cur.execute(sql_recolhas, (semana,))
        rows = cur.fetchall()
        print(f"Total de recolhas finalizadas na Semana {semana}: {len(rows)}")

        if not rows:
            print("Aviso: Nenhuma recolha encontrada para esta semana.")
            return

        # -------------------------------------------------------------
        # 1.1 Carregar Estrutura Mercadológica, Relações Col M/N e Controlo Semanas Anteriores
        # -------------------------------------------------------------
        ref_data = load_ref_client(semana)
        relacoes_mn = load_relacoes_mn()
        w_int = int(week_num)
        prev1_num = f"{w_int - 1:02d}"
        prev2_num = f"{w_int - 2:02d}"
        w48_by_store, w48_by_ins = load_w48_baseline(f"RELATORIO_semana{prev1_num}_2026_mudança.xlsx")
        w47_by_store, w47_by_ins = load_w48_baseline(f"RELATORIO_semana{prev2_num}_2026_mudança.xlsx")

        # -------------------------------------------------------------
        # 2. Filtrar e Preparar Dados com as Regras de Negócio
        # -------------------------------------------------------------
        # Regras:
        # 1 e 2: Excluir artigos sem preço de prateleira e sem preço de promoção
        # 3: Se só tem promoção e não tem prateleira -> replicar promoção para prateleira
        # 4: Promoção só é válida se preço_promoção < preço_prateleira
        # 5: Excluir artigo 765154 de Loures (Junior)
        # 6: Artigos criados na app nunca entram no compilado das recolhas

        valid_rows = []
        outliers_baixo = []
        outliers_alto = []
        w48_anomalies = []
        pv_converted_count = 0
        mn_converted_count = 0
        w48_matched_count = 0
        w48_rounding_snapped_count = 0
        w48_same_price_locked_count = 0
        excluded_no_price = 0
        replicated_promo_to_shelf = 0
        invalid_promos_fixed = 0
        excluded_junior_765154 = 0

        for r in rows:
            cod = str(r['codigo_artigo']).strip()
            ins = str(r['insignia'] or '').strip()
            loja = str(r['loja'] or '').strip()

            # Regra 5: Exclusões Operacionais Específicas
            # - Artigo 765154 em Loures (Junior)
            if cod == '765154' and loja.upper() == 'LOURES':
                excluded_junior_765154 += 1
                continue
            # - Artigo 454635 em Continente Ovar (pedido do utilizador)
            if cod == '454635' and 'CONTINENTE' in ins.upper() and loja.upper() == 'OVAR':
                continue
            # - Artigos 878170 e 878220 em Continente Loures (eliminados pelo utilizador por erro de shopper)
            if cod in ['878170', '878220'] and 'CONTINENTE' in ins.upper() and loja.upper() == 'LOURES':
                continue
            # - Correções/exclusões W50 aprovadas pelo utilizador
            if semana == '202650':
                if cod == '852769' and 'AUCHAN' in ins.upper() and loja.upper() == 'ALVERCA':
                    continue
                if cod == '838038' and 'INTERMARCH' in ins.upper() and loja.upper() == 'ALFENA':
                    continue

            raw_reg = float(r['preco_regular']) if (r['preco_regular'] is not None and float(r['preco_regular']) > 0) else None
            raw_promo = float(r['preco_promocao']) if (r['preco_promocao'] is not None and float(r['preco_promocao']) > 0) else None

            # Regras 1 e 2: Sem preço de prateleira nem promoção -> ignorar artigo do ficheiro compilado
            if raw_reg is None and raw_promo is None:
                excluded_no_price += 1
                continue

            # Regra 3: Se só tem promoção e não tem prateleira -> replicar para prateleira
            if raw_reg is None and raw_promo is not None:
                raw_reg = raw_promo
                replicated_promo_to_shelf += 1

            # Regra: Preço promocional
            # Se a shopper recolheu apenas o preço base (promoção em branco) ou promoção igual ao preço base,
            # as colunas de promoção vêm preenchidas com os mesmos valores base (regular e convertido).
            # Uma promoção com desconto real ocorre quando o preço promocional é inferior à prateleira.
            tem_desconto_real = False
            p_promo = raw_reg
            if raw_promo is not None and raw_promo < raw_reg:
                tem_desconto_real = True
                p_promo = raw_promo

            p_reg = raw_reg

            # Correções pontuais W50 aprovadas pelo utilizador
            w50_manual_fator = None
            if semana == '202650':
                if cod == '203469' and 'MERCADONA' in ins.upper() and loja.upper() == 'OVAR':
                    # Embalagem 450g -> €/kg (1.90 / 0.45 = 4.22€)
                    w50_manual_fator = 1.0 / 0.45
                elif cod == '984806' and 'MERCADONA' in ins.upper() and loja.upper() == 'OVAR':
                    # Pack 6 a 2.94€ -> 0.49€/un
                    p_reg = 2.94
                    p_promo = 2.94
                    tem_desconto_real = False
                    w50_manual_fator = 1.0 / 6.0
                elif cod == '821278004' and 'INTERMARCH' in ins.upper() and loja.upper() == 'ALFENA':
                    # Corrigido para 2.69€
                    p_reg = 2.69
                    p_promo = 2.69
                    tem_desconto_real = False
                    w50_manual_fator = 1.0
                elif cod == '997065' and (('INTERMARCH' in ins.upper() and loja.upper() == 'ALFENA') or ('LIDL' in ins.upper() and loja.upper() == 'ALVERCA')):
                    r['tem_promocao'] = True

            # -----------------------------------------------------------------
            # Cálculo de Fator e Preços Convertidos (Ordem de Prioridade Oficial)
            # 1) Peso Variável acionado pela shopper -> peso declarado como unidade do concorrente convertido para qtd PD
            # 2) Relações de Insígnias (20261127): Col N (PD) / Col M (Concorrente),
            #    alinhado com o fator implícito do RELATORIO W48 quando Col N/M diverge de pack-com-pack
            # 3) Fallback: fator da BD / paridade 1:1 Fornecedor / preco_convertido
            # -----------------------------------------------------------------
            rel_entry = relacoes_mn.get((cod, ins.upper()))
            w48_ref = (
                w48_by_store.get((cod, ins.upper(), loja.upper()))
                or w48_by_ins.get((cod, ins.upper()))
                or w47_by_store.get((cod, ins.upper(), loja.upper()))
                or w47_by_ins.get((cod, ins.upper()))
            )
            fator = w50_manual_fator
            conversion_method = "CORRECAO_MANUAL_W50" if w50_manual_fator is not None else "DEFAULT"

            # 1) Método Auxiliar: Peso Variável acionado pela shopper
            is_pv = bool(r.get('peso_variavel'))
            if fator is None and is_pv:
                qtd_pd_target = _extract_pd_qty_from_desc(r.get('descricao_artigo'), r.get('umv'))
                if qtd_pd_target is None and rel_entry and rel_entry.get('qtd_pd'):
                    qtd_pd_target = rel_entry['qtd_pd']
                    if qtd_pd_target > 20:
                        qtd_pd_target = qtd_pd_target / 1000.0
                peso_shopper = _parse_weight_kg(r.get('conteudo_liquido'), default_unit='KG', qtd_pd_kg=qtd_pd_target)
                if peso_shopper and peso_shopper > 0 and qtd_pd_target and qtd_pd_target > 0:
                    fator = qtd_pd_target / peso_shopper
                    conversion_method = f"PESO_VARIAVEL ({peso_shopper:g}kg->{qtd_pd_target:g}kg)"
                    pv_converted_count += 1

            # 2) Relações de Insígnias: Col N (PD) / Col M (Concorrente) + paridade com RELATORIO W48
            if fator is None and rel_entry and rel_entry.get('fator_mn') is not None and rel_entry['fator_mn'] > 0:
                fator_mn = float(rel_entry['fator_mn'])
                fator = fator_mn
                conversion_method = "COL_N_DIV_M"
                # Se existir calibração validada em CALIBRACOES_W47 e o fator Col N/M produzir valor <= 0.5x da calibração
                # (ex.: Iogurte 985000 Intermarché 0.1328 vs 1.0625), aplicar a calibração validada
                override_key = (cod, ins.upper())
                if override_key in CALIBRACOES_W47 and abs(fator_mn - CALIBRACOES_W47[override_key]) > 0.2:
                    fator = CALIBRACOES_W47[override_key]
                    conversion_method = "CALIBRACAO_W47"
                # Se existir referência W48 e o fator Col N/M produzir desvio >= 35% vs W48,
                # verificar se o fator implícito de W48 (pvp_conv_w48 / pvp_prat_w48) alinha a conversão
                elif w48_ref and w48_ref.get('pvp_conv_w48') and w48_ref.get('pvp_prat_w48') and w48_ref['pvp_prat_w48'] > 0:
                    p_w48 = w48_ref['pvp_conv_w48']
                    fator_w48 = w48_ref['pvp_conv_w48'] / w48_ref['pvp_prat_w48']
                    err_mn = abs((p_reg * fator_mn) - p_w48) / p_w48
                    err_w48 = abs((p_reg * fator_w48) - p_w48) / p_w48
                    if err_mn >= 0.35 and err_w48 < 0.25:
                        fator = round(fator_w48, 4)
                        conversion_method = "PARIDADE_W48"
                mn_converted_count += 1

            # 3) Fallback BD / Calibrações W47 / Paridade W48
            if fator is None:
                fator = float(r['fator_conversao']) if r['fator_conversao'] is not None else None
                override_key = (cod, ins.upper())
                if override_key in CALIBRACOES_W47:
                    fator = CALIBRACOES_W47[override_key]
                    conversion_method = "CALIBRACAO_W47"
                elif w48_ref and w48_ref.get('pvp_conv_w48') and w48_ref.get('pvp_prat_w48') and w48_ref['pvp_prat_w48'] > 0:
                    fator_w48 = w48_ref['pvp_conv_w48'] / w48_ref['pvp_prat_w48']
                    if abs(fator_w48 - 1.0) > 0.02:
                        p_w48 = w48_ref['pvp_conv_w48']
                        if abs((p_reg * fator_w48) - p_w48) / p_w48 < 0.25 and abs(p_reg - p_w48) / p_w48 >= 0.35:
                            fator = round(fator_w48, 4)
                            conversion_method = "PARIDADE_W48"

            is_fornecedor = str(r['tipo_marca'] or '').upper() == 'FORNECEDOR'
            is_fresh_pack_exception = str(r['codigo_artigo']) in ['454634', '454635', '660906', '906515', '925901', '954290', '761664', '866780']

            if fator is not None and fator > 0:
                p_conv = round_half_up_2(p_reg * fator)
                p_conv_promo = round_half_up_2(p_promo * fator) if tem_desconto_real else p_conv
            elif is_fornecedor and not is_fresh_pack_exception:
                # Regra Pingo Doce: Marca Fornecedor com produto idêntico mantém paridade 1:1 rigorosa
                p_conv = round_half_up_2(p_reg)
                p_conv_promo = round_half_up_2(p_promo) if tem_desconto_real else p_conv
                fator = 1.0
            elif r['preco_convertido'] is not None and float(r['preco_convertido']) > 0 and abs(float(r['preco_convertido']) - p_reg) > 0.005:
                p_conv = round_half_up_2(float(r['preco_convertido']))
                fator = round(p_conv / p_reg, 4) if p_reg > 0 else 1.0
                p_conv_promo = round_half_up_2(float(r['preco_promo_convertido'])) if (tem_desconto_real and r['preco_promo_convertido'] is not None) else (
                    p_conv if not tem_desconto_real else round_half_up_2(p_promo * fator)
                )
            else:
                p_conv = round_half_up_2(p_reg)
                p_conv_promo = round_half_up_2(p_promo) if tem_desconto_real else p_conv

            # Controlo dos Preços Regulares Convertidos vs RELATORIO_semana48_2026_mudança.xlsx
            if w48_ref and w48_ref.get('pvp_conv_w48') and w48_ref['pvp_conv_w48'] > 0:
                w48_matched_count += 1
                p_w48 = float(w48_ref['pvp_conv_w48'])
                p_prat_w48 = w48_ref.get('pvp_prat_w48')
                desc_w48 = w48_ref.get('desc_conc_w48') or ''
                desc_curr = str(r.get('descricao_artigo_concorrente') or '').strip().upper()
                desc_unchanged = (not desc_w48) or (not desc_curr) or (desc_curr == desc_w48)

                # Regra: se o preço recolhido for igual ao da W48 e sem alteração descritiva, mantém exatamente a conversão da W48
                if p_prat_w48 and p_prat_w48 > 0 and abs(p_reg - p_prat_w48) <= 0.005 and desc_unchanged:
                    fator_w48_exact = p_w48 / p_prat_w48
                    if abs(p_conv - p_w48) > 0.0001:
                        fator = round(fator_w48_exact, 4)
                        p_conv = round_half_up_2(p_w48)
                        p_conv_promo = round_half_up_2(p_promo * fator_w48_exact) if tem_desconto_real else p_conv
                        conversion_method = "IGUAL_W48"
                        w48_same_price_locked_count += 1
                # Regra de arredondamento W48: se a diferença for de 0,01€, retifica para o valor exato da W48
                elif abs(p_conv - p_w48) <= 0.0101 and abs(p_conv - p_w48) > 0.0001:
                    p_conv = p_w48
                    if not tem_desconto_real:
                        p_conv_promo = p_conv
                    w48_rounding_snapped_count += 1
                # Regra Unidade vs Pack (W48): deteta recolha de unidade vs pack (4, 6, 8, 10, 12) face à W48
                elif abs(p_conv - p_w48) / p_w48 >= 0.45:
                    best_m = None
                    best_err = 0.15
                    for m in (3, 4, 6, 8, 10, 12, 1/3, 1/4, 1/6, 1/8, 1/10, 1/12):
                        err_m = abs((p_conv * m) - p_w48) / p_w48
                        if err_m < best_err:
                            best_err = err_m
                            best_m = m
                    if best_m is not None:
                        fator_base = fator if (fator and fator > 0) else 1.0
                        fator = round(fator_base * best_m, 4)
                        p_conv = round_half_up_2(p_reg * fator)
                        p_conv_promo = round_half_up_2(p_promo * fator) if tem_desconto_real else p_conv
                        conversion_method = f"PACK_VS_UNID_W48 (x{best_m:g})"
                var_pct = ((p_conv - p_w48) / p_w48) * 100.0
                if abs(var_pct) >= 35.0:
                    # Se o preço já existia na Semana 47 (retorno ao preço normal após promo W48), é credível — não assinalar
                    w47_ref = w47_by_store.get((cod, ins.upper(), loja.upper())) or w47_by_ins.get((cod, ins.upper()))
                    p_w47 = w47_ref.get('pvp_conv_w48') if w47_ref else None
                    is_credible_w47 = (p_w47 is not None and p_w47 > 0 and (abs(p_conv - p_w47) <= 0.05 or abs(p_conv - p_w47) / p_w47 <= 0.05))
                    if not is_credible_w47:
                        w48_anomalies.append({
                            'cod': cod,
                            'desc_pd': r['descricao_artigo'],
                            'insignia': ins,
                            'loja': loja,
                            'shopper': r.get('shopper'),
                            'peso_variavel': 'Sim' if is_pv else 'Não',
                            'conteudo_decl': r.get('conteudo_liquido'),
                            'metodo': conversion_method,
                            'pvp_prat_w49': round(p_reg, 2),
                            'fator_w49': round(fator, 4) if fator else 1.0,
                            'pvp_conv_w49': round(p_conv, 2),
                            'pvp_conv_w48': round(p_w48, 2),
                            'var_pct': round(var_pct, 1),
                        })

            # Dados de Referência e Mercadológicos
            ref = ref_data.get(cod)
            if ref:
                nome_dir = ref['diretor']
                nome_cm = ref['gestor']
                cod_ar = int(ref['cod_area']) if ref['cod_area'] else r['codigo_area']
                desc_ar = ref['desc_area'] if ref['desc_area'] else r['descricao_area']
                cod_dv = int(ref['cod_divisao']) if ref['cod_divisao'] else r['codigo_divisao']
                desc_dv = ref['desc_divisao'] if ref['desc_divisao'] else r['descricao_divisao']
                desc_cat_det = ref['categoria'] if ref['categoria'] else r['desc_cat_detail']
                desc_subc = ref['sub_categoria'] if ref['sub_categoria'] else r['descricao_sub_categoria']
                umv_v = ref['umv'] if ref['umv'] else r['umv']
                tipo_m = ref['tipo_marca'] if ref['tipo_marca'] else r['tipo_marca']
                pd_reg = ref['preco_pd_prateleira']
                pd_promo = ref['preco_pd_promo']
            else:
                nome_dir = r['nome_director']
                nome_cm = r['nome_category_manager']
                cod_ar = r['codigo_area']
                desc_ar = r['descricao_area']
                cod_dv = r['codigo_divisao']
                desc_dv = r['descricao_divisao']
                desc_cat_det = r['desc_cat_detail']
                desc_subc = r['descricao_sub_categoria']
                umv_v = r['umv']
                tipo_m = r['tipo_marca']
                pd_reg = None
                pd_promo = None

            # Cálculo de Índices de Preço
            idx_reg = None
            if pd_reg is not None and p_conv is not None and p_conv > 0:
                idx_reg = round((pd_reg / p_conv) * 100, 1)

            idx_promo = None
            if pd_promo is not None and p_conv_promo is not None and p_conv_promo > 0:
                idx_promo = round((pd_promo / p_conv_promo) * 100, 1)

            # Classificação de Alertas de Reanálise
            alerta = None
            if pd_reg is not None and pd_reg <= 0.05:
                alerta = "PD Preço Base Inválido (0.01€)"
            elif idx_reg is not None:
                if idx_reg >= 200.0:
                    alerta = "Outlier Alto (>=200%)"
                    outliers_alto.append({
                        'cod': cod,
                        'desc_pd': r['descricao_artigo'],
                        'diretor': nome_dir,
                        'gestor': nome_cm,
                        'insignia': ins,
                        'loja': loja,
                        'desc_conc': r['descricao_artigo_concorrente'],
                        'pd_reg': pd_reg,
                        'pvp_prat': round(p_reg, 2) if p_reg else None,
                        'fator': round(fator, 4) if fator else None,
                        'pvp_conv': round(p_conv, 2) if p_conv else None,
                        'idx_reg': idx_reg,
                        'promocao': "Promoção" if (bool(r.get('tem_promocao')) or tem_desconto_real) else None
                    })
                elif idx_reg <= 60.0:
                    alerta = "Outlier Baixo (<=60%)"
                    outliers_baixo.append({
                        'cod': cod,
                        'desc_pd': r['descricao_artigo'],
                        'diretor': nome_dir,
                        'gestor': nome_cm,
                        'insignia': ins,
                        'loja': loja,
                        'desc_conc': r['descricao_artigo_concorrente'],
                        'pd_reg': pd_reg,
                        'pvp_prat': round(p_reg, 2) if p_reg else None,
                        'fator': round(fator, 4) if fator else None,
                        'pvp_conv': round(p_conv, 2) if p_conv else None,
                        'idx_reg': idx_reg,
                        'promocao': "Promoção" if (bool(r.get('tem_promocao')) or tem_desconto_real) else None
                    })

            valid_rows.append({
                'semana': semana,
                'dia_str': r['dia_str'],
                'descricao_categoria': r['descricao_categoria'],
                'codigo_artigo': r['codigo_artigo'],
                'descricao_artigo': r['descricao_artigo'],
                'umv': umv_v,
                'tipo_marca': tipo_m,
                'insignia': ins,
                'loja': loja,
                'numero_cabaz': r['numero_cabaz'],
                'pvp_conc_promo': round(p_promo, 2) if p_promo is not None else None,
                'pvp_conc_conv_promo': (round(p_conv_promo, 4) if conversion_method == "IGUAL_W48" and not tem_desconto_real else round(p_conv_promo, 2)) if p_conv_promo is not None else None,
                'pvp_conc_prateleira': round(p_reg, 2) if p_reg is not None else None,
                'pvp_conc_conv': (round(p_conv, 4) if conversion_method == "IGUAL_W48" else round(p_conv, 2)) if p_conv is not None else None,
                'fator': round(fator, 4) if fator is not None else None,
                'descricao_artigo_concorrente': r['descricao_artigo_concorrente'],
                'observacoes': r['observacoes'],
                'nome_director': nome_dir,
                'nome_category_manager': nome_cm,
                'codigo_area': cod_ar,
                'descricao_area': desc_ar,
                'codigo_divisao': cod_dv,
                'descricao_divisao': desc_dv,
                'codigo_familia': r['codigo_familia'],
                'descricao_familia': r['descricao_familia'],
                'codigo_categoria': r['codigo_categoria'],
                'desc_cat_detail': desc_cat_det,
                'codigo_sub_categoria': r['codigo_sub_categoria'],
                'descricao_sub_categoria': desc_subc,
                'shopper': r['shopper'],
                'tem_promocao': bool(r.get('tem_promocao')) or tem_desconto_real,
                'tem_desconto_real': tem_desconto_real,
                'pd_prateleira': pd_reg,
                'pd_promo': pd_promo,
                'idx_reg': idx_reg,
                'idx_promo': idx_promo,
                'alerta_reanalise': alerta
            })

        total_com_promo = sum(1 for vr in valid_rows if vr['tem_promocao'])
        total_desconto = sum(1 for vr in valid_rows if vr['tem_desconto_real'])
        total_base = len(valid_rows) - total_com_promo
        print(f"Total de artigos aprovados para o compilado: {len(valid_rows)}")
        print(f"  - Artigos observados em promoção ('Promoção'): {total_com_promo}")
        print(f"  - Artigos com desconto real (PVP Promo < Prateleira): {total_desconto}")
        print(f"  - Artigos sem promoção (campo vazio): {total_base}")
        print(f"  - Artigos excluídos por falta total de preço (Regras 1 e 2): {excluded_no_price}")
        if replicated_promo_to_shelf > 0:
            print(f"  - Artigos com preço prateleira preenchido via promoção (Regra 3): {replicated_promo_to_shelf}")
        if excluded_junior_765154 > 0:
            print(f"  - Artigo 765154 Loures excluído (Regra 5): {excluded_junior_765154}")

        # -------------------------------------------------------------
        # 3. Construir Ficheiro Excel Consolidado Oficial
        # -------------------------------------------------------------
        wb = openpyxl.Workbook()

        # Sheet 1: LISTA DETALHADA LEVANTAMENTOS
        ws1 = wb.active
        ws1.title = "LISTA DETALHADA LEVANTAMENTOS"
        ws1.views.sheetView[0].showGridLines = True

        headers1 = [
            "Semana", "Dia", "Descricao Categoria", "Cod. Artigo", "Descricao Artigo",
            "UMV", "Marca Shopping", "Descrição insignia", "Descrição de Loja", "Cabaz",
            "PVP Conc. c/ Promo", "PVP Conc. Convertido c/ Promo", "PVP Conc. Prateleira",
            "PVP Conc. Convertido", "Fator Conversão", "Desc Artigo Concorrente", "Promoção", "Desc_OBS",
            "Nome Director", "Nome Category Manager", "Codigo Area", "Descricao Area",
            "Codigo Divisao", "Descricao Divisao", "Codigo Familia", "Descricao Familia",
            "Codigo Categoria", "Descricao Categoria", "Codigo Sub Categoria", "Descricao Sub Categoria", "Shopper",
            "PVP PD Prateleira", "PVP PD Promoção", "Índice Regular", "Índice Promo", "Alerta Reanálise"
        ]
        ws1.row_dimensions[1].height = 28
        for c_idx, h in enumerate(headers1, 1):
            if c_idx in [32, 33]:
                style_header(ws1.cell(row=1, column=c_idx), h, bg="1B5E20")
            elif c_idx in [34, 35]:
                style_header(ws1.cell(row=1, column=c_idx), h, bg="E65100")
            elif c_idx == 36:
                style_header(ws1.cell(row=1, column=c_idx), h, bg="B71C1C")
            else:
                style_header(ws1.cell(row=1, column=c_idx), h, bg="0D47A1")

        thin_border = Border(
            left=Side(style='thin', color='E0E0E0'),
            right=Side(style='thin', color='E0E0E0'),
            top=Side(style='thin', color='E0E0E0'),
            bottom=Side(style='thin', color='E0E0E0')
        )
        fill_high = PatternFill(start_color="FFF3E0", end_color="FFF3E0", fill_type="solid")
        fill_low = PatternFill(start_color="FFEBEE", end_color="FFEBEE", fill_type="solid")

        r_idx = 2
        for vr in valid_rows:
            cabaz_lbl = "Parafarmácia" if str(vr['numero_cabaz']).strip() in ["181", "182", "183", "184", "185", "186", "235"] else "Central"

            row_cells = [
                (1, semana),
                (2, int(vr['dia_str']) if vr['dia_str'] else None),
                (3, vr['descricao_categoria']),
                (4, vr['codigo_artigo']),
                (5, vr['descricao_artigo']),
                (6, vr['umv']),
                (7, vr['tipo_marca']),
                (8, vr['insignia']),
                (9, vr['loja']),
                (10, cabaz_lbl),
                (11, vr['pvp_conc_promo']),
                (12, vr['pvp_conc_conv_promo']),
                (13, vr['pvp_conc_prateleira']),
                (14, vr['pvp_conc_conv']),
                (15, vr['fator']),
                (16, vr['descricao_artigo_concorrente']),
                (17, "Promoção" if vr['tem_promocao'] else None),
                (18, vr['observacoes']),
                (19, vr['nome_director']),
                (20, vr['nome_category_manager']),
                (21, int(vr['codigo_area']) if vr['codigo_area'] else None),
                (22, vr['descricao_area']),
                (23, int(vr['codigo_divisao']) if vr['codigo_divisao'] else None),
                (24, vr['descricao_divisao']),
                (25, int(vr['codigo_familia']) if vr['codigo_familia'] else None),
                (26, vr['descricao_familia']),
                (27, int(vr['codigo_categoria']) if vr['codigo_categoria'] else None),
                (28, vr['desc_cat_detail']),
                (29, int(vr['codigo_sub_categoria']) if vr['codigo_sub_categoria'] else None),
                (30, vr['descricao_sub_categoria']),
                (31, vr['shopper']),
                (32, vr['pd_prateleira']),
                (33, vr['pd_promo']),
                (34, vr['idx_reg']),
                (35, vr['idx_promo']),
                (36, vr['alerta_reanalise'])
            ]

            for c_idx, val in row_cells:
                cell = ws1.cell(row=r_idx, column=c_idx, value=val)
                cell.border = thin_border
                if c_idx in [11, 12, 13, 14, 32, 33]:
                    if val is not None:
                        cell.number_format = '#,##0.00 €'
                        cell.alignment = Alignment(horizontal="right")
                elif c_idx == 15:
                    if val is not None:
                        cell.number_format = '0.0000'
                        cell.alignment = Alignment(horizontal="right")
                elif c_idx in [34, 35]:
                    if val is not None:
                        cell.number_format = '0.0"%"'
                        cell.alignment = Alignment(horizontal="right")
                elif c_idx == 17:
                    if val == "Promoção":
                        cell.alignment = Alignment(horizontal="center")
                elif c_idx == 36:
                    if val:
                        cell.alignment = Alignment(horizontal="center")
                        if "Alto" in val:
                            cell.fill = fill_high
                            cell.font = Font(name="Calibri", size=10, bold=True, color="E65100")
                        elif "Baixo" in val:
                            cell.fill = fill_low
                            cell.font = Font(name="Calibri", size=10, bold=True, color="C62828")

            r_idx += 1

        auto_fit_columns(ws1, 36)

        # -------------------------------------------------------------
        # Sheet 2: REANÁLISE DE ÍNDICES E OUTLIERS
        # -------------------------------------------------------------
        all_indices = [vr['idx_reg'] for vr in valid_rows if vr['idx_reg'] is not None]
        ws_out = wb.create_sheet(title="REANÁLISE DE ÍNDICES", index=1)
        populate_reanalysis_sheet(ws_out, len(valid_rows), outliers_baixo, outliers_alto, all_indices)

        # -------------------------------------------------------------
        # Sheet 3: RESUMO POR LOJA & CABAZ
        # -------------------------------------------------------------
        ws2 = wb.create_sheet("RESUMO DE RECOLHAS")
        ws2.views.sheetView[0].showGridLines = True
        headers2 = ["Insígnia", "Loja", "Cabaz", "Artigos Válidos", "Média PVP Prat.", "Média PVP Conv.", "Artigos em Promo", "Shoppers"]
        ws2.row_dimensions[1].height = 26
        for c_idx, h in enumerate(headers2, 1):
            style_header(ws2.cell(row=1, column=c_idx), h, bg="2E7D32")

        # Agrupar dados por loja
        df = pd.DataFrame(valid_rows)
        grouped = df.groupby(['insignia', 'loja', 'numero_cabaz'])
        r_idx2 = 2
        for (ins, lj, ncab), group in grouped:
            cab_lbl = "Parafarmácia" if str(ncab).strip() in ["181", "182", "183", "184", "185", "186", "235"] else "Central"
            count = len(group)
            avg_prat = group['pvp_conc_prateleira'].dropna().mean()
            avg_conv = group['pvp_conc_conv'].dropna().mean()
            promo_cnt = group['tem_promocao'].sum()
            shoppers = ", ".join(sorted(set(group['shopper'].dropna())))

            ws2.cell(row=r_idx2, column=1, value=ins)
            ws2.cell(row=r_idx2, column=2, value=lj)
            ws2.cell(row=r_idx2, column=3, value=cab_lbl)
            ws2.cell(row=r_idx2, column=4, value=count)
            ws2.cell(row=r_idx2, column=5, value=round(avg_prat, 2) if pd.notna(avg_prat) else None)
            ws2.cell(row=r_idx2, column=6, value=round(avg_conv, 2) if pd.notna(avg_conv) else None)
            ws2.cell(row=r_idx2, column=7, value=int(promo_cnt))
            ws2.cell(row=r_idx2, column=8, value=shoppers)
            r_idx2 += 1

        auto_fit_columns(ws2, 8)

        # -------------------------------------------------------------
        # Guardar Ficheiro Consolidado Oficial
        # -------------------------------------------------------------
        file_name = f"W{week_num} 2026 Dados Shopping.xlsx"
        path_official = os.path.join(OUTPUT_DIR_OFFICIAL, file_name)
        # -------------------------------------------------------------
        # Folha de Controlo vs Semana Anterior (Deteção de Recolhas Erráticas / Desvios >= 35%)
        # -------------------------------------------------------------
        ws_w48 = wb.create_sheet(f"CONTROLO VS W{prev1_num} (ERRÁTICAS)")
        w48_headers = [
            "Cod. Artigo", "Descrição Artigo PD", "Insígnia", "Loja", "Shopper",
            "Peso Variável", "Conteúdo Decl.", "Método Conversão",
            f"PVP Prat. W{week_num}", f"Fator W{week_num}", f"PVP Conv. W{week_num}", f"PVP Conv. W{prev1_num}", f"Desvio vs W{prev1_num} (%)"
        ]
        ws_w48.row_dimensions[1].height = 24
        for ci, h in enumerate(w48_headers, 1):
            style_header(ws_w48.cell(row=1, column=ci), h, bg="B71C1C")
        w48_anomalies_sorted = sorted(w48_anomalies, key=lambda x: abs(x['var_pct']), reverse=True)
        for ri, item in enumerate(w48_anomalies_sorted, start=2):
            vals = [
                item['cod'], item['desc_pd'], item['insignia'], item['loja'], item['shopper'],
                item['peso_variavel'], item['conteudo_decl'], item['metodo'],
                item['pvp_prat_w49'], item['fator_w49'], item['pvp_conv_w49'], item['pvp_conv_w48'], item['var_pct']
            ]
            for ci, v in enumerate(vals, 1):
                c = ws_w48.cell(row=ri, column=ci, value=v)
                if ci in (9, 11, 12):
                    c.number_format = '#,##0.00 €'
                elif ci == 10:
                    c.number_format = '0.0000'
                elif ci == 13:
                    c.number_format = '+0.0"%";-0.0"%";0.0"%"'
        ws_w48.freeze_panes = "A2"
        auto_fit_columns(ws_w48, max_cols=13)

        print(f"\n>>> Resumo Conversões e Controlo W{prev1_num}/W{prev2_num}:")
        print(f"    - Convertidos por Peso Variável (shopper): {pv_converted_count}")
        print(f"    - Convertidos por Relações Col N / Col M:  {mn_converted_count}")
        print(f"    - Controlados contra RELATORIO W{prev1_num}/W{prev2_num}:     {w48_matched_count}")
        print(f"    - Mesmo preço & desc. -> conversão ref.:   {w48_same_price_locked_count}")
        print(f"    - Arredondamentos ±0,01€ alinhados c/ ref: {w48_rounding_snapped_count}")
        print(f"    - Recolhas erráticas/desvio >= 35% vs ref: {len(w48_anomalies_sorted)}")

        path_desktop = os.path.join(OUTPUT_DIR_DESKTOP, file_name)

        os.makedirs(OUTPUT_DIR_OFFICIAL, exist_ok=True)
        try:
            wb.save(path_official)
            print(f"\n[OK] Ficheiro Oficial Semanal Gerado: {path_official}")
        except PermissionError:
            path_official_alt = path_official.replace(".xlsx", "_atualizado.xlsx")
            wb.save(path_official_alt)
            print(f"\n[AVISO] Ficheiro oficial estava aberto no Excel. Guardado como: {path_official_alt}")

        try:
            wb.save(path_desktop)
            print(f"[OK] Copia guardada no Ambiente de Trabalho: {path_desktop}")
        except PermissionError:
            path_desktop_alt = os.path.join(OUTPUT_DIR_DESKTOP, file_name.replace(".xlsx", "_atualizado.xlsx"))
            try:
                wb.save(path_desktop_alt)
                print(f"[AVISO] O ficheiro no Desktop estava aberto no Excel. Guardado como: {path_desktop_alt}")
            except Exception as e2:
                print(f"Aviso Desktop alternativo: {e2}")
        except Exception as e:
            print(f"Aviso Desktop: {e}")

        # -------------------------------------------------------------
        # Guardar Ficheiro Autónomo de Reanálise de Outliers
        # -------------------------------------------------------------
        outlier_file_name = f"W{week_num}_Reanalise_Indices_Outliers.xlsx"
        path_outlier_official = os.path.join(OUTPUT_DIR_OFFICIAL, outlier_file_name)
        path_outlier_desktop = os.path.join(OUTPUT_DIR_DESKTOP, outlier_file_name)

        wb_out_standalone = openpyxl.Workbook()
        ws_stand = wb_out_standalone.active
        ws_stand.title = "OUTLIERS E REANÁLISE"
        populate_reanalysis_sheet(ws_stand, len(valid_rows), outliers_baixo, outliers_alto, all_indices)

        wb_out_standalone.save(path_outlier_official)
        print(f"[OK] Ficheiro Autónomo de Outliers Gerado: {path_outlier_official}")
        try:
            wb_out_standalone.save(path_outlier_desktop)
            print(f"[OK] Copia de Outliers guardada no Desktop: {path_outlier_desktop}")
        except Exception as e_out:
            print(f"Aviso Desktop Outliers: {e_out}")
        wb_out_standalone.close()

        # -------------------------------------------------------------
        # 4. Confronto com Relatório Oficial Anterior (se existir)
        # -------------------------------------------------------------
        comp_file = args.comparar
        comp_path = os.path.join(OUTPUT_DIR_OFFICIAL, comp_file)
        if os.path.exists(comp_path):
            print(f"\n>>> A executar confronto automatico contra: {comp_file}...")
            # Confronto básico de conformidade
            try:
                comp_wb = openpyxl.load_workbook(comp_path, read_only=True, data_only=True)
                ws_comp = comp_wb.active
                off_prices = {}
                for r_comp in ws_comp.iter_rows(min_row=2, values_only=True):
                    cod_c = str(r_comp[4] or '').strip().replace('.0', '')
                    ins_c = str(r_comp[8] or '').strip().upper()
                    if cod_c and ins_c:
                        p_conv_c = float(r_comp[21]) if len(r_comp) > 21 and r_comp[21] is not None else None
                        off_prices[(cod_c, ins_c)] = p_conv_c
                comp_wb.close()

                matched = 0
                exact_conv = 0
                for r in rows:
                    key = (str(r['codigo_artigo']).strip(), str(r['insignia']).strip().upper())
                    if key in off_prices and off_prices[key] is not None and r['preco_convertido'] is not None:
                        matched += 1
                        if abs(float(r['preco_convertido']) - off_prices[key]) < 0.015:
                            exact_conv += 1

                if matched > 0:
                    print(f"   - Total de artigos confrontados: {matched}")
                    print(f"   - Taxa de Conformidade no PVP Convertido: {(exact_conv/matched)*100:.1f}% ({exact_conv}/{matched})")
            except Exception as e_comp:
                print(f"   (Aviso no confronto: {e_comp})")

        print("\n" + "=" * 50)
        print("COMPILAÇÃO SEMANAL CONCLUÍDA COM SUCESSO!")
        print("=" * 50)

        cur.close()
        conn.close()
    finally:
        if tunnel:
            tunnel.terminate()
            print("Túnel SSH encerrado.")

if __name__ == "__main__":
    run_compilation()
