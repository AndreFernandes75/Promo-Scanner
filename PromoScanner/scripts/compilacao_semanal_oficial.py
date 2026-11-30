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
        # 2. Filtrar e Preparar Dados com as Regras de Negócio
        # -------------------------------------------------------------
        # Regras:
        # 1 e 2: Excluir artigos sem preço de prateleira e sem preço de promoção
        # 3: Se só tem promoção e não tem prateleira -> replicar promoção para prateleira
        # 4: Promoção só é válida se preço_promoção < preço_prateleira
        # 5: Excluir artigo 765154 de Loures (Junior)
        # 6: Artigos criados na app nunca entram no compilado das recolhas

        valid_rows = []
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

            fator = float(r['fator_conversao']) if r['fator_conversao'] is not None else None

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

            # Cálculo de Preços Convertidos
            is_fornecedor = str(r['tipo_marca'] or '').upper() == 'FORNECEDOR'
            is_fresh_pack_exception = str(r['codigo_artigo']) in ['454634', '454635', '660906', '906515', '925901', '954290', '761664', '866780']

            if fator is not None and fator > 0 and abs(fator - 1.0) > 0.0001:
                p_conv = round(p_reg * fator, 2)
                p_conv_promo = round(p_promo * fator, 2) if tem_desconto_real else p_conv
            elif is_fornecedor and not is_fresh_pack_exception:
                # Regra Pingo Doce: Marca Fornecedor com produto idêntico mantém paridade 1:1 rigorosa
                p_conv = p_reg
                p_conv_promo = p_promo if tem_desconto_real else p_reg
                fator = 1.0
            elif r['preco_convertido'] is not None and float(r['preco_convertido']) > 0 and abs(float(r['preco_convertido']) - p_reg) > 0.005:
                p_conv = float(r['preco_convertido'])
                fator = round(p_conv / p_reg, 4) if p_reg > 0 else 1.0
                p_conv_promo = float(r['preco_promo_convertido']) if (tem_desconto_real and r['preco_promo_convertido'] is not None) else (
                    p_conv if not tem_desconto_real else round(p_promo * fator, 2)
                )
            else:
                p_conv = p_reg
                p_conv_promo = p_promo if tem_desconto_real else p_reg

            valid_rows.append({
                'semana': semana,
                'dia_str': r['dia_str'],
                'descricao_categoria': r['descricao_categoria'],
                'codigo_artigo': r['codigo_artigo'],
                'descricao_artigo': r['descricao_artigo'],
                'umv': r['umv'],
                'tipo_marca': r['tipo_marca'],
                'insignia': ins,
                'loja': loja,
                'numero_cabaz': r['numero_cabaz'],
                'pvp_conc_promo': round(p_promo, 2) if p_promo is not None else None,
                'pvp_conc_conv_promo': round(p_conv_promo, 2) if p_conv_promo is not None else None,
                'pvp_conc_prateleira': round(p_reg, 2) if p_reg is not None else None,
                'pvp_conc_conv': round(p_conv, 2) if p_conv is not None else None,
                'fator': round(fator, 4) if fator is not None else None,
                'descricao_artigo_concorrente': r['descricao_artigo_concorrente'],
                'observacoes': r['observacoes'],
                'nome_director': r['nome_director'],
                'nome_category_manager': r['nome_category_manager'],
                'codigo_area': r['codigo_area'],
                'descricao_area': r['descricao_area'],
                'codigo_divisao': r['codigo_divisao'],
                'descricao_divisao': r['descricao_divisao'],
                'codigo_familia': r['codigo_familia'],
                'descricao_familia': r['descricao_familia'],
                'codigo_categoria': r['codigo_categoria'],
                'desc_cat_detail': r['desc_cat_detail'],
                'codigo_sub_categoria': r['codigo_sub_categoria'],
                'descricao_sub_categoria': r['descricao_sub_categoria'],
                'shopper': r['shopper'],
                'tem_promocao': bool(r.get('tem_promocao')) or tem_desconto_real,
                'tem_desconto_real': tem_desconto_real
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
            "Codigo Categoria", "Descricao Categoria", "Codigo Sub Categoria", "Descricao Sub Categoria", "Shopper"
        ]
        ws1.row_dimensions[1].height = 28
        for c_idx, h in enumerate(headers1, 1):
            style_header(ws1.cell(row=1, column=c_idx), h, bg="0D47A1")

        r_idx = 2
        for vr in valid_rows:
            cabaz_lbl = "Parafarmácia" if str(vr['numero_cabaz']) in ["185", "235"] else "Central"

            ws1.cell(row=r_idx, column=1, value=semana)
            ws1.cell(row=r_idx, column=2, value=int(vr['dia_str']) if vr['dia_str'] else None)
            ws1.cell(row=r_idx, column=3, value=vr['descricao_categoria'])
            ws1.cell(row=r_idx, column=4, value=vr['codigo_artigo'])
            ws1.cell(row=r_idx, column=5, value=vr['descricao_artigo'])
            ws1.cell(row=r_idx, column=6, value=vr['umv'])
            ws1.cell(row=r_idx, column=7, value=vr['tipo_marca'])
            ws1.cell(row=r_idx, column=8, value=vr['insignia'])
            ws1.cell(row=r_idx, column=9, value=vr['loja'])
            ws1.cell(row=r_idx, column=10, value=cabaz_lbl)
            ws1.cell(row=r_idx, column=11, value=vr['pvp_conc_promo'])
            ws1.cell(row=r_idx, column=12, value=vr['pvp_conc_conv_promo'])
            ws1.cell(row=r_idx, column=13, value=vr['pvp_conc_prateleira'])
            ws1.cell(row=r_idx, column=14, value=vr['pvp_conc_conv'])
            ws1.cell(row=r_idx, column=15, value=vr['fator'])
            ws1.cell(row=r_idx, column=16, value=vr['descricao_artigo_concorrente'])
            c_promo = ws1.cell(row=r_idx, column=17, value="Promoção" if vr['tem_promocao'] else None)
            if vr['tem_promocao']:
                c_promo.alignment = Alignment(horizontal="center")
            ws1.cell(row=r_idx, column=18, value=vr['observacoes'])
            ws1.cell(row=r_idx, column=19, value=vr['nome_director'])
            ws1.cell(row=r_idx, column=20, value=vr['nome_category_manager'])
            ws1.cell(row=r_idx, column=21, value=int(vr['codigo_area']) if vr['codigo_area'] else None)
            ws1.cell(row=r_idx, column=22, value=vr['descricao_area'])
            ws1.cell(row=r_idx, column=23, value=int(vr['codigo_divisao']) if vr['codigo_divisao'] else None)
            ws1.cell(row=r_idx, column=24, value=vr['descricao_divisao'])
            ws1.cell(row=r_idx, column=25, value=int(vr['codigo_familia']) if vr['codigo_familia'] else None)
            ws1.cell(row=r_idx, column=26, value=vr['descricao_familia'])
            ws1.cell(row=r_idx, column=27, value=int(vr['codigo_categoria']) if vr['codigo_categoria'] else None)
            ws1.cell(row=r_idx, column=28, value=vr['desc_cat_detail'])
            ws1.cell(row=r_idx, column=29, value=int(vr['codigo_sub_categoria']) if vr['codigo_sub_categoria'] else None)
            ws1.cell(row=r_idx, column=30, value=vr['descricao_sub_categoria'])
            ws1.cell(row=r_idx, column=31, value=vr['shopper'])
            r_idx += 1

        auto_fit_columns(ws1, 31)

        # -------------------------------------------------------------
        # Sheet 2: RESUMO POR LOJA & CABAZ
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
            cab_lbl = "Parafarmácia" if str(ncab) in ["185", "235"] else "Central"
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
