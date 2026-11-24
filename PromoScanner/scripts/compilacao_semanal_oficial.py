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

OUTPUT_DIR_OFFICIAL = r"C:\Users\gonca\Desktop\site\Promo-Scanner\Dados Novos\Relatorios Oficiais"
OUTPUT_DIR_DESKTOP = r"C:\Users\gonca\Desktop"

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
        ws.column_dimensions[col_letter].width = min(max(max_len + 3, 10), 40)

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
        # 2. Construir Ficheiro Excel Consolidado Oficial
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
            "PVP Conc. Convertido", "Fator Conversão", "Desc Artigo Concorrente", "Desc_OBS",
            "Nome Director", "Nome Category Manager", "Codigo Area", "Descricao Area",
            "Codigo Divisao", "Descricao Divisao", "Codigo Familia", "Descricao Familia",
            "Codigo Categoria", "Descricao Categoria", "Codigo Sub Categoria", "Descricao Sub Categoria", "Shopper"
        ]
        ws1.row_dimensions[1].height = 28
        for c_idx, h in enumerate(headers1, 1):
            style_header(ws1.cell(row=1, column=c_idx), h, bg="0D47A1")

        r_idx = 2
        for r in rows:
            p_reg = float(r['preco_regular']) if r['preco_regular'] is not None else None
            p_promo = float(r['preco_promocao']) if (r['tem_promocao'] and r['preco_promocao'] is not None) else p_reg
            p_conv = float(r['preco_convertido']) if r['preco_convertido'] is not None else p_reg
            p_conv_promo = float(r['preco_promo_convertido']) if (r['tem_promocao'] and r['preco_promo_convertido'] is not None) else (
                round(p_promo * float(r['fator_conversao']), 2) if (p_promo and r['fator_conversao']) else p_promo
            )
            fator = float(r['fator_conversao']) if r['fator_conversao'] is not None else None
            cabaz_lbl = "Parafarmácia" if str(r['numero_cabaz']) in ["185", "235"] else "Central"

            ws1.cell(row=r_idx, column=1, value=semana)
            ws1.cell(row=r_idx, column=2, value=int(r['dia_str']) if r['dia_str'] else None)
            ws1.cell(row=r_idx, column=3, value=r['descricao_categoria'])
            ws1.cell(row=r_idx, column=4, value=r['codigo_artigo'])
            ws1.cell(row=r_idx, column=5, value=r['descricao_artigo'])
            ws1.cell(row=r_idx, column=6, value=r['umv'])
            ws1.cell(row=r_idx, column=7, value=r['tipo_marca'])
            ws1.cell(row=r_idx, column=8, value=r['insignia'])
            ws1.cell(row=r_idx, column=9, value=r['loja'])
            ws1.cell(row=r_idx, column=10, value=cabaz_lbl)
            ws1.cell(row=r_idx, column=11, value=round(p_promo, 2) if p_promo is not None else None)
            ws1.cell(row=r_idx, column=12, value=round(p_conv_promo, 2) if p_conv_promo is not None else None)
            ws1.cell(row=r_idx, column=13, value=round(p_reg, 2) if p_reg is not None else None)
            ws1.cell(row=r_idx, column=14, value=round(p_conv, 2) if p_conv is not None else None)
            ws1.cell(row=r_idx, column=15, value=round(fator, 4) if fator is not None else None)
            ws1.cell(row=r_idx, column=16, value=r['descricao_artigo_concorrente'])
            ws1.cell(row=r_idx, column=17, value=r['observacoes'])
            ws1.cell(row=r_idx, column=18, value=r['nome_director'])
            ws1.cell(row=r_idx, column=19, value=r['nome_category_manager'])
            ws1.cell(row=r_idx, column=20, value=int(r['codigo_area']) if r['codigo_area'] else None)
            ws1.cell(row=r_idx, column=21, value=r['descricao_area'])
            ws1.cell(row=r_idx, column=22, value=int(r['codigo_divisao']) if r['codigo_divisao'] else None)
            ws1.cell(row=r_idx, column=23, value=r['descricao_divisao'])
            ws1.cell(row=r_idx, column=24, value=int(r['codigo_familia']) if r['codigo_familia'] else None)
            ws1.cell(row=r_idx, column=25, value=r['descricao_familia'])
            ws1.cell(row=r_idx, column=26, value=int(r['codigo_categoria']) if r['codigo_categoria'] else None)
            ws1.cell(row=r_idx, column=27, value=r['desc_cat_detail'])
            ws1.cell(row=r_idx, column=28, value=int(r['codigo_sub_categoria']) if r['codigo_sub_categoria'] else None)
            ws1.cell(row=r_idx, column=29, value=r['descricao_sub_categoria'])
            ws1.cell(row=r_idx, column=30, value=r['shopper'])
            r_idx += 1

        auto_fit_columns(ws1, 30)

        # -------------------------------------------------------------
        # Sheet 2: RESUMO POR LOJA & CABAZ
        # -------------------------------------------------------------
        ws2 = wb.create_sheet("RESUMO DE RECOLHAS")
        ws2.views.sheetView[0].showGridLines = True
        headers2 = ["Insígnia", "Loja", "Cabaz", "Artigos Recolhidos", "Média PVP Prat.", "Média PVP Conv.", "Artigos em Promo", "Shoppers"]
        ws2.row_dimensions[1].height = 26
        for c_idx, h in enumerate(headers2, 1):
            style_header(ws2.cell(row=1, column=c_idx), h, bg="2E7D32")

        # Agrupar dados por loja
        df = pd.DataFrame(rows)
        grouped = df.groupby(['insignia', 'loja', 'numero_cabaz'])
        r_idx2 = 2
        for (ins, lj, ncab), group in grouped:
            cab_lbl = "Parafarmácia" if str(ncab) in ["185", "235"] else "Central"
            count = len(group)
            avg_prat = group['preco_regular'].dropna().mean()
            avg_conv = group['preco_convertido'].dropna().mean()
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
        # Sheet 3: ARTIGOS CRIADOS NA APP
        # -------------------------------------------------------------
        sql_app = """
            SELECT 
                a.data_criacao, u.username, a.insignia, a.loja, a.ean, a.codigo_artigo,
                a.descricao_artigo, a.tipo_marca, a.conteudo_liquido, a.umv,
                a.preco_regular, a.preco_promocao, a.tem_promocao, a.sem_etiqueta,
                CASE WHEN a.validado = true THEN 'VALIDADO' ELSE 'PENDENTE' END as status
            FROM artigos_criados_app a
            LEFT JOIN users u ON a.user_id = u.id
            WHERE a.semana = %s
            ORDER BY a.data_criacao DESC;
        """
        cur.execute(sql_app, (semana,))
        app_articles = cur.fetchall()

        if app_articles:
            ws3 = wb.create_sheet("ARTIGOS CRIADOS NA APP")
            ws3.views.sheetView[0].showGridLines = True
            headers3 = ["Data Criação", "Shopper", "Insígnia", "Loja", "EAN", "Cód. Artigo", "Descrição", "Tipo Marca", "Conteúdo", "UMV", "PVP Prat.", "PVP Promo", "Sem Etiqueta", "Estado"]
            ws3.row_dimensions[1].height = 26
            for c_idx, h in enumerate(headers3, 1):
                style_header(ws3.cell(row=1, column=c_idx), h, bg="4A148C")

            r_idx3 = 2
            for a in app_articles:
                d_str = a['data_criacao'].strftime("%Y-%m-%d %H:%M") if a['data_criacao'] else ""
                ws3.cell(row=r_idx3, column=1, value=d_str)
                ws3.cell(row=r_idx3, column=2, value=a['username'])
                ws3.cell(row=r_idx3, column=3, value=a['insignia'])
                ws3.cell(row=r_idx3, column=4, value=a['loja'])
                ws3.cell(row=r_idx3, column=5, value=a['ean'])
                ws3.cell(row=r_idx3, column=6, value=a['codigo_artigo'])
                ws3.cell(row=r_idx3, column=7, value=a['descricao_artigo'])
                ws3.cell(row=r_idx3, column=8, value=a['tipo_marca'])
                ws3.cell(row=r_idx3, column=9, value=a['conteudo_liquido'])
                ws3.cell(row=r_idx3, column=10, value=a['umv'])
                ws3.cell(row=r_idx3, column=11, value=float(a['preco_regular']) if a['preco_regular'] is not None else None)
                ws3.cell(row=r_idx3, column=12, value=float(a['preco_promocao']) if a['preco_promocao'] is not None else None)
                ws3.cell(row=r_idx3, column=13, value="SIM" if a['sem_etiqueta'] else "")
                ws3.cell(row=r_idx3, column=14, value=a['status'])
                r_idx3 += 1

            auto_fit_columns(ws3, 14)

        # -------------------------------------------------------------
        # Guardar Ficheiro Consolidado
        # -------------------------------------------------------------
        file_name = f"W{week_num} 2026 Dados Shopping.xlsx"
        path_official = os.path.join(OUTPUT_DIR_OFFICIAL, file_name)
        path_desktop = os.path.join(OUTPUT_DIR_DESKTOP, file_name)

        os.makedirs(OUTPUT_DIR_OFFICIAL, exist_ok=True)
        wb.save(path_official)
        print(f"\n[OK] Ficheiro Oficial Semanal Gerado: {path_official}")

        try:
            wb.save(path_desktop)
            print(f"[OK] Copia guardada no Ambiente de Trabalho: {path_desktop}")
        except Exception as e:
            print(f"Aviso Desktop: {e}")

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
