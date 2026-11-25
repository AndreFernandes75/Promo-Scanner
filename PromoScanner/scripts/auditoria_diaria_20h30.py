#!/usr/bin/env python3
"""
Auditoria Diária de Recolhas (Promo-Scanner) - Execução às 20:30
---------------------------------------------------------------
Executa a validação diária de integridade de recolhas e conversões:
1. Resumo executivo de recolhas e % de progresso por Loja / Shopper
2. Detenção de inconformidades (falta de fator de conversão, rácios extremos, sem etiqueta)
3. Listagem das recolhas do dia
4. Artigos novos criados na app hoje

Uso:
    python auditoria_diaria_20h30.py [--semana 202648] [--env prod|dev] [--date YYYY-MM-DD]
"""

import os
import sys
import argparse
import datetime
import subprocess
import time
import pickle
import psycopg2
from psycopg2.extras import RealDictCursor
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

# Configuração dinâmica de diretórios (funciona em qualquer computador)
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUTPUT_DIR_OFFICIAL = os.path.join(REPO_ROOT, "Dados Novos", "Relatorios Oficiais")
OUTPUT_DIR_DESKTOP = os.path.join(os.path.expanduser("~"), "Desktop")

def parse_args():
    parser = argparse.ArgumentParser(description="Auditoria Diária 20h30 Promo-Scanner")
    today_str = datetime.date.today().strftime("%Y-%m-%d")
    
    # Calcular semana ISO atual (ex: 202648)
    now = datetime.date.today()
    iso_year, iso_week, _ = now.isocalendar()
    current_semana = f"{iso_year}{iso_week:02d}"

    parser.add_argument("--semana", type=str, default=current_semana, help=f"Semana (default: {current_semana})")
    parser.add_argument("--date", type=str, default=today_str, help=f"Data da auditoria YYYY-MM-DD (default: {today_str})")
    parser.add_argument("--periodo", type=str, default="hoje", choices=["hoje", "hoje_e_ontem", "all"], help="Período da auditoria: hoje, hoje_e_ontem, ou all")
    parser.add_argument("--referencia", type=str, default="W47.xlsx", help="Ficheiro oficial de referência para confronto (default: W47.xlsx)")
    parser.add_argument("--env", type=str, default="prod", choices=["prod", "dev"], help="Ambiente a auditar (prod ou dev)")
    parser.add_argument("--ssh-tunnel", action="store_true", default=True, help="Usar túnel SSH automático para PROD")
    return parser.parse_args()

def carregar_referencia_historica(ref_filename="W47.xlsx"):
    """
    Carrega o relatório oficial anterior para confronto de preços e fatores de conversão.
    Usa cache .pkl para carregamento ultra-rápido (< 0.1s).
    """
    ref_path = os.path.join(OUTPUT_DIR_OFFICIAL, ref_filename)
    if not os.path.exists(ref_path):
        for cand in ["W47.xlsx", "W47 2026 Dados Shopping.xlsx"]:
            cand_path = os.path.join(OUTPUT_DIR_OFFICIAL, cand)
            if os.path.exists(cand_path):
                ref_path = cand_path
                break

    if not os.path.exists(ref_path):
        print(f"   [AVISO] Ficheiro de referência histórica não encontrado: {ref_path}")
        return {}, {}, None

    cache_path = ref_path + ".cache.pkl"
    if os.path.exists(cache_path) and os.path.getmtime(cache_path) >= os.path.getmtime(ref_path):
        try:
            with open(cache_path, "rb") as f:
                ref_store, ref_ins = pickle.load(f)
                return ref_store, ref_ins, os.path.basename(ref_path)
        except Exception:
            pass

    print(f">>> A processar ficheiro oficial de referência ({os.path.basename(ref_path)})...")
    wb = openpyxl.load_workbook(ref_path, read_only=True, data_only=True)
    ws = wb.active
    ref_store = {}
    ref_ins = {}

    for r in ws.iter_rows(min_row=2, values_only=True):
        if len(r) <= 4 or r[4] is None:
            continue
        cod = str(r[4]).strip().replace('.0', '').lstrip('0')
        ins = str(r[8] or '').strip().upper() if len(r) > 8 else ''
        loja = str(r[10] or '').strip().upper() if len(r) > 10 else ''
        p_prat = float(r[20]) if (len(r) > 20 and r[20] is not None) else None
        p_conv = float(r[21]) if (len(r) > 21 and r[21] is not None) else None
        desc_c = str(r[24] or '').strip() if len(r) > 24 else ''

        if cod and ins and p_prat is not None:
            fator = round(p_conv / p_prat, 4) if (p_conv and p_prat > 0) else 1.0
            data = {'prat': p_prat, 'conv': p_conv, 'fator': fator, 'desc': desc_c}
            if loja:
                ref_store[(cod, ins, loja)] = data
            if (cod, ins) not in ref_ins:
                ref_ins[(cod, ins)] = data

    wb.close()
    try:
        with open(cache_path, "wb") as f:
            pickle.dump((ref_store, ref_ins), f)
    except Exception:
        pass
    print(f"   [OK] Referência carregada: {len(ref_store)} registos de loja, {len(ref_ins)} por insígnia.")
    return ref_store, ref_ins, os.path.basename(ref_path)

def connect_db(env, use_tunnel=True):
    tunnel = None
    if env == "prod":
        if use_tunnel:
            print(">>> A abrir túnel seguro SSH para PROD (165.227.173.57:5433)...")
            tunnel = subprocess.Popen(['ssh', '-N', '-L', '5446:127.0.0.1:5433', 'root@165.227.173.57'])
            time.sleep(3)
            conn = psycopg2.connect(
                host='127.0.0.1', port=5446, dbname='pingodoce',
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

def style_header_cell(cell, text, bg_color="1B5E20", font_color="FFFFFF"):
    cell.value = text
    cell.font = Font(name="Calibri", size=11, bold=True, color=font_color)
    cell.fill = PatternFill(start_color=bg_color, end_color=bg_color, fill_type="solid")
    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

def auto_fit_columns(ws, max_cols=30):
    for col in range(1, max_cols + 1):
        col_letter = get_column_letter(col)
        max_len = 0
        for row in range(1, ws.max_row + 1):
            val = ws.cell(row=row, column=col).value
            if val is not None:
                max_len = max(max_len, len(str(val)))
        ws.column_dimensions[col_letter].width = min(max(max_len + 3, 10), 45)

def run_daily_audit():
    args = parse_args()
    semana = args.semana
    audit_date = args.date
    periodo = args.periodo
    env = args.env

    # Configurar período de datas
    if periodo == "hoje_e_ontem":
        hoje_d = datetime.date.today()
        ontem_d = hoje_d - datetime.timedelta(days=1)
        data_label = f"{ontem_d.strftime('%Y-%m-%d')} e {hoje_d.strftime('%Y-%m-%d')}"
        date_where_recolhas = "cr.data_recolha::date IN (%s::date, %s::date)"
        date_params_recolhas = (ontem_d.strftime('%Y-%m-%d'), hoje_d.strftime('%Y-%m-%d'))
        file_suffix = f"{ontem_d.strftime('%Y%m%d')}_{hoje_d.strftime('%Y%m%d')}"
    elif periodo == "all":
        data_label = "Toda a Semana"
        date_where_recolhas = "true"
        date_params_recolhas = ()
        file_suffix = "SemanaCompleta"
    else:
        data_label = audit_date
        date_where_recolhas = "cr.data_recolha::date = %s::date"
        date_params_recolhas = (audit_date,)
        file_suffix = audit_date.replace("-", "")

    ref_store, ref_ins, ref_name = carregar_referencia_historica(args.referencia)

    print("=" * 70)
    print(f"Promo-Scanner: AUDITORIA DIÁRIA DAS 20:30 [{env.upper()}]")
    print(f"Período: {data_label} | Semana Alvo: {semana}")
    if ref_name:
        print(f"Referência de Confronto: {ref_name}")
    print("=" * 70)

    conn, tunnel = connect_db(env, args.ssh_tunnel)
    try:
        cur = conn.cursor(cursor_factory=RealDictCursor)

        # -------------------------------------------------------------
        # 1. Obter Recolhas do Período
        # -------------------------------------------------------------
        sql_today = f"""
            SELECT 
                cr.id,
                cr.semana,
                cr.data_recolha::date as data_recolha_dia,
                cr.data_recolha,
                u.username,
                li.insignia,
                li.loja,
                cs.numero_cabaz,
                cr.codigo_artigo,
                cs.descricao_artigo,
                cr.preco_regular,
                cr.preco_promocao,
                cr.tem_promocao,
                cr.preco_convertido,
                cr.preco_promo_convertido,
                ac.fator_conversao,
                ac.descricao_artigo_concorrente,
                cr.tipo_marca,
                cr.conteudo_liquido,
                cr.sem_etiqueta,
                cr.observacoes
            FROM cabaz_recolha cr
            JOIN lojas_insignias li ON cr.loja_insignia_id = li.id
            LEFT JOIN users u ON cr.user_id = u.id
            LEFT JOIN cabaz_semanal cs ON cr.cabaz_semanal_id = cs.id
            LEFT JOIN artigos_concorrencia ac ON cr.codigo_artigo = ac.codigo_artigo AND UPPER(TRIM(ac.insignia)) = UPPER(TRIM(li.insignia))
            WHERE cr.semana = %s 
              AND cr.recolhido = true
              AND {date_where_recolhas}
            ORDER BY li.insignia, li.loja, cr.data_recolha DESC;
        """
        cur.execute(sql_today, (semana, *date_params_recolhas))
        today_recolhas = cur.fetchall()
        print(f"Total de recolhas analisadas ({data_label}): {len(today_recolhas)}")

        # -------------------------------------------------------------
        # 2. Resumo de Progresso Semanal por Loja e Cabaz
        # -------------------------------------------------------------
        date_where_progress = date_where_recolhas.replace("cr.data_recolha", "cr_p.data_recolha")
        sql_progress = f"""
            WITH basket_totals AS (
                SELECT COALESCE(numero_cabaz, '230') as numero_cabaz, COUNT(*) as total_cabaz
                FROM cabaz_semanal
                WHERE semana = %s
                GROUP BY COALESCE(numero_cabaz, '230')
            )
            SELECT 
                li.insignia,
                li.loja,
                COALESCE(cs.numero_cabaz, '230') as numero_cabaz,
                COALESCE(bt.total_cabaz, 0) as total_cabaz,
                COUNT(cr.id) FILTER (WHERE cr.recolhido = true) as total_recolhido,
                COUNT(cr.id) FILTER (WHERE cr.recolhido = true AND {date_where_recolhas}) as recolhido_periodo,
                STRING_AGG(DISTINCT u.username, ', ') as shoppers
            FROM cabaz_recolha cr
            JOIN lojas_insignias li ON cr.loja_insignia_id = li.id
            LEFT JOIN cabaz_semanal cs ON cr.cabaz_semanal_id = cs.id
            LEFT JOIN users u ON cr.user_id = u.id
            LEFT JOIN basket_totals bt ON bt.numero_cabaz = COALESCE(cs.numero_cabaz, '230')
            WHERE cr.semana = %s
            GROUP BY li.insignia, li.loja, COALESCE(cs.numero_cabaz, '230'), bt.total_cabaz
            ORDER BY li.insignia, li.loja, numero_cabaz;
        """
        cur.execute(sql_progress, (semana, *date_params_recolhas, semana))
        progress_rows = cur.fetchall()

        # -------------------------------------------------------------
        # 3. Identificar Inconformidades / Alertas (Regras 1 a 6 + Confronto W47)
        # -------------------------------------------------------------
        alerts = []
        matched_hist = 0
        same_prat_cnt = 0
        same_fator_cnt = 0
        alerts_price_cnt = 0
        alerts_fator_cnt = 0

        for r in today_recolhas:
            cod = str(r['codigo_artigo']).strip()
            desc = r['descricao_artigo'] or ''
            ins = r['insignia']
            loja = r['loja']
            user = r['username'] or 'N/A'
            raw_reg = float(r['preco_regular']) if (r['preco_regular'] is not None and float(r['preco_regular']) > 0) else None
            raw_promo = float(r['preco_promocao']) if (r['preco_promocao'] is not None and float(r['preco_promocao']) > 0) else None
            p_conv = float(r['preco_convertido']) if r['preco_convertido'] is not None else None
            fator = float(r['fator_conversao']) if r['fator_conversao'] is not None else None
            marca = (r['tipo_marca'] or '').upper()

            # Confronto com Referência Histórica (W47)
            cod_clean = cod.lstrip('0')
            ins_upper = ins.strip().upper()
            loja_upper = loja.strip().upper()
            ref_data = ref_store.get((cod_clean, ins_upper, loja_upper))
            if not ref_data:
                ref_data = ref_ins.get((cod_clean, ins_upper))

            r['ref_prat'] = ref_data['prat'] if ref_data else None
            r['ref_conv'] = ref_data['conv'] if ref_data else None
            r['ref_fator'] = ref_data['fator'] if ref_data else None
            r['ref_desc'] = ref_data['desc'] if ref_data else None
            r['ref_var_pct'] = None

            if ref_data:
                matched_hist += 1
                p_ref = ref_data.get('prat')
                f_ref = ref_data.get('fator')

                if raw_reg and p_ref:
                    diff_val = raw_reg - p_ref
                    diff_pct = (diff_val / p_ref) * 100
                    r['ref_var_pct'] = round(diff_pct, 1)

                    if abs(diff_val) < 0.01:
                        same_prat_cnt += 1
                    elif abs(diff_pct) >= 35.0 and abs(diff_val) >= 0.50:
                        alerts_price_cnt += 1
                        ref_lbl = ref_name.replace('.xlsx', '') if ref_name else 'Ref'
                        alerts.append({
                            'gravidade': 'AVISO',
                            'tipo': f'Variação Brusca de Preço vs {ref_lbl}',
                            'codigo': cod, 'descricao': desc, 'insignia': ins, 'loja': loja, 'shopper': user,
                            'prat': raw_reg, 'conv': p_conv, 'fator': fator,
                            'detalhe': f'PVP hoje ({raw_reg:.2f}€) variou {diff_pct:+.1f}% face à {ref_lbl} ({p_ref:.2f}€).' + (f' [Ref: {ref_data.get("desc")}]' if ref_data.get("desc") else '')
                        })

                if fator and f_ref:
                    if abs(fator - f_ref) < 0.01:
                        same_fator_cnt += 1
                    elif abs(fator - f_ref) >= 0.02:
                        alerts_fator_cnt += 1
                        ref_lbl = ref_name.replace('.xlsx', '') if ref_name else 'Ref'
                        alerts.append({
                            'gravidade': 'SUSPEITO',
                            'tipo': f'Fator Alterado vs {ref_lbl}',
                            'codigo': cod, 'descricao': desc, 'insignia': ins, 'loja': loja, 'shopper': user,
                            'prat': raw_reg, 'conv': p_conv, 'fator': fator,
                            'detalhe': f'Fator atual ({fator:.4f}) difere da {ref_lbl} ({f_ref:.4f}).' + (f' [Ref: {ref_data.get("desc")}]' if ref_data.get("desc") else '')
                        })

            # Regras 1 e 2: Sem preço de prateleira nem preço de promoção
            if raw_reg is None and raw_promo is None:
                if r['sem_etiqueta']:
                    alerts.append({
                        'gravidade': 'INFO',
                        'tipo': 'Sem Etiqueta (Sem Preço)',
                        'codigo': cod, 'descricao': desc, 'insignia': ins, 'loja': loja, 'shopper': user,
                        'prat': None, 'conv': None, 'fator': fator,
                        'detalhe': 'Artigo sem preço com indicação de Sem Etiqueta. Excluído da compilação global (Regra 1).'
                    })
                else:
                    alerts.append({
                        'gravidade': 'CRÍTICO',
                        'tipo': 'Preço Nulo Não Justificado',
                        'codigo': cod, 'descricao': desc, 'insignia': ins, 'loja': loja, 'shopper': user,
                        'prat': None, 'conv': None, 'fator': fator,
                        'detalhe': 'Preço de prateleira e promoção a NULL sem indicação de Sem Etiqueta. Excluído da compilação global (Regra 2).'
                    })
                continue

            # Regra 3: Só tem preço de promoção e não tem prateleira
            if raw_reg is None and raw_promo is not None:
                alerts.append({
                    'gravidade': 'AVISO',
                    'tipo': 'Prateleira Nula (Promo Replicada)',
                    'codigo': cod, 'descricao': desc, 'insignia': ins, 'loja': loja, 'shopper': user,
                    'prat': raw_promo, 'conv': p_conv, 'fator': fator,
                    'detalhe': f'Artigo só tinha preço promoção ({raw_promo}€). Preço de prateleira replicado automaticamente (Regra 3).'
                })
                raw_reg = raw_promo

            # Alerta: Preço de promoção estritamente maior que prateleira (anomalia de digitação)
            if raw_promo is not None and raw_reg is not None and raw_promo > raw_reg:
                alerts.append({
                    'gravidade': 'AVISO',
                    'tipo': 'Preço Promoção Maior que Prateleira',
                    'codigo': cod, 'descricao': desc, 'insignia': ins, 'loja': loja, 'shopper': user,
                    'prat': raw_reg, 'conv': p_conv, 'fator': fator,
                    'detalhe': f'Preço promoção ({raw_promo}€) é superior à prateleira ({raw_reg}€).'
                })

            # Alerta: Sem etiqueta mas com preço preenchido
            if r['sem_etiqueta'] and raw_reg is not None:
                alerts.append({
                    'gravidade': 'AVISO',
                    'tipo': 'Sem Etiqueta com Preço Preenchido',
                    'codigo': cod, 'descricao': desc, 'insignia': ins, 'loja': loja, 'shopper': user,
                    'prat': raw_reg, 'conv': p_conv, 'fator': fator,
                    'detalhe': 'Marcado como sem etiqueta mas contém preço preenchido.'
                })

            # Alerta: Marca Própria sem fator de conversão
            if 'PROPRIA' in marca and fator is None:
                alerts.append({
                    'gravidade': 'IMPORTANTE',
                    'tipo': 'Marca Própria sem Fator',
                    'codigo': cod, 'descricao': desc, 'insignia': ins, 'loja': loja, 'shopper': user,
                    'prat': raw_reg, 'conv': p_conv, 'fator': fator,
                    'detalhe': 'Artigo de Marca Própria sem relação configurada em artigos_concorrencia.'
                })

            # Alerta: Rácio suspeito de conversão (PVP Convertido > 4.5x PVP Prateleira ou < 0.12x)
            if raw_reg and p_conv and raw_reg > 0:
                ratio = p_conv / raw_reg
                if ratio > 4.5 or ratio < 0.12:
                    alerts.append({
                        'gravidade': 'SUSPEITO',
                        'tipo': 'Rácio de Conversão Extremo',
                        'codigo': cod, 'descricao': desc, 'insignia': ins, 'loja': loja, 'shopper': user,
                        'prat': raw_reg, 'conv': p_conv, 'fator': fator,
                        'detalhe': f'Preço convertido ({p_conv}€) tem rácio de {ratio:.2f}x face à prateleira ({raw_reg}€).'
                    })

        # -------------------------------------------------------------
        # 4. Artigos Novos Criados na App no Período
        # -------------------------------------------------------------
        date_where_novos = date_where_recolhas.replace("cr.data_recolha", "a.data_criacao")
        sql_novos = f"""
            SELECT 
                a.id, a.semana, a.data_criacao, u.username,
                a.insignia, a.loja, a.ean, a.codigo_artigo,
                a.descricao_artigo, a.tipo_marca, a.conteudo_liquido,
                a.umv, a.preco_regular, a.preco_promocao, a.tem_promocao,
                a.sem_etiqueta, a.validado
            FROM artigos_criados_app a
            LEFT JOIN users u ON a.user_id = u.id
            WHERE a.semana = %s AND {date_where_novos}
            ORDER BY a.data_criacao DESC;
        """
        cur.execute(sql_novos, (semana, *date_params_recolhas))
        novos_rows = cur.fetchall()

        # -------------------------------------------------------------
        # GERAÇÃO DO FICHEIRO EXCEL PROFISSIONAL
        # -------------------------------------------------------------
        wb = openpyxl.Workbook()

        # Folha 1: Resumo Executivo Lojas
        ws1 = wb.active
        ws1.title = "1. Resumo Lojas"
        ws1.views.sheetView[0].showGridLines = True

        ws1.merge_cells("A1:H1")
        ws1["A1"] = f"PROMO-SCANNER — AUDITORIA DIÁRIA DAS 20:30 (Semana {semana} | Data: {audit_date})"
        ws1["A1"].font = Font(name="Calibri", size=14, bold=True, color="FFFFFF")
        ws1["A1"].fill = PatternFill(start_color="0D47A1", end_color="0D47A1", fill_type="solid")
        ws1["A1"].alignment = Alignment(horizontal="center", vertical="center")
        ws1.row_dimensions[1].height = 35

        headers_ws1 = ["Insígnia", "Loja", "Cabaz", "Total Previsto", "Recolhido Semana", "Recolhido Período", "% Concluído", "Shoppers"]
        ws1.row_dimensions[2].height = 24
        for col_idx, h in enumerate(headers_ws1, 1):
            style_header_cell(ws1.cell(row=2, column=col_idx), h, bg_color="1565C0")

        r_idx = 3
        for r in progress_rows:
            tot = r['total_cabaz'] or 0
            rec = r['total_recolhido'] or 0
            rec_periodo = r.get('recolhido_periodo') if r.get('recolhido_periodo') is not None else (r.get('recolhido_hoje') or 0)
            pct = (rec / tot * 100) if tot > 0 else 0
            num_c = str(r['numero_cabaz'] or '')
            cabaz_label = "Parafarmácia" if num_c in ["185", "235"] or (tot < 150) else "Cabaz Central"

            ws1.cell(row=r_idx, column=1, value=r['insignia'])
            ws1.cell(row=r_idx, column=2, value=r['loja'])
            ws1.cell(row=r_idx, column=3, value=cabaz_label)
            ws1.cell(row=r_idx, column=4, value=tot)
            ws1.cell(row=r_idx, column=5, value=rec)
            ws1.cell(row=r_idx, column=6, value=rec_periodo)
            
            c_pct = ws1.cell(row=r_idx, column=7, value=f"{pct:.1f}%")
            if pct >= 99.0:
                c_pct.fill = PatternFill(start_color="C8E6C9", end_color="C8E6C9", fill_type="solid")
                c_pct.font = Font(bold=True, color="2E7D32")
            elif pct > 0:
                c_pct.fill = PatternFill(start_color="FFF9C4", end_color="FFF9C4", fill_type="solid")
                c_pct.font = Font(bold=True, color="F57F17")
            else:
                c_pct.fill = PatternFill(start_color="FFCDD2", end_color="FFCDD2", fill_type="solid")
                c_pct.font = Font(color="C62828")

            ws1.cell(row=r_idx, column=8, value=r['shoppers'] or "Nenhum")
            r_idx += 1

        # Tabela de Confronto com Referência Histórica (W47)
        if ref_name and matched_hist > 0:
            r_idx += 2
            ws1.merge_cells(f"A{r_idx}:D{r_idx}")
            ws1[f"A{r_idx}"] = f"CONFRONTO DE CONFORMIDADE VS {ref_name.replace('.xlsx', '')}"
            ws1[f"A{r_idx}"].font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
            ws1[f"A{r_idx}"].fill = PatternFill(start_color="37474F", end_color="37474F", fill_type="solid")
            ws1[f"A{r_idx}"].alignment = Alignment(horizontal="center", vertical="center")
            ws1.row_dimensions[r_idx].height = 24

            kpis = [
                ("Artigos Confrontados com Histórico", matched_hist),
                ("Paridade Estrita de PVP Prateleira", f"{(same_prat_cnt/matched_hist)*100:.1f}% ({same_prat_cnt}/{matched_hist})"),
                ("Paridade Estrita de Fator de Conversão", f"{(same_fator_cnt/matched_hist)*100:.1f}% ({same_fator_cnt}/{matched_hist})"),
                ("Alertas de Variação Brusca de Preço (>35%)", alerts_price_cnt),
                ("Alertas de Fator Divergente", alerts_fator_cnt),
            ]
            for lbl, val in kpis:
                r_idx += 1
                ws1.merge_cells(f"A{r_idx}:C{r_idx}")
                c_lbl = ws1[f"A{r_idx}"]
                c_lbl.value = lbl
                c_lbl.font = Font(name="Calibri", size=10, bold=True)
                c_val = ws1[f"D{r_idx}"]
                c_val.value = val
                c_val.font = Font(name="Calibri", size=10, bold=True)
                c_val.alignment = Alignment(horizontal="center")

        auto_fit_columns(ws1, 8)

        # Folha 2: Alertas e Incongruências
        ws2 = wb.create_sheet("2. Incongruências & Alertas")
        ws2.views.sheetView[0].showGridLines = True
        ws2.merge_cells("A1:J1")
        ws2["A1"] = f"AUDITORIA 20:30 — INCONGRUÊNCIAS DETETADAS HOJE ({len(alerts)} Casos)"
        ws2["A1"].font = Font(name="Calibri", size=13, bold=True, color="FFFFFF")
        bg_al = "C62828" if alerts else "2E7D32"
        ws2["A1"].fill = PatternFill(start_color=bg_al, end_color=bg_al, fill_type="solid")
        ws2["A1"].alignment = Alignment(horizontal="center", vertical="center")
        ws2.row_dimensions[1].height = 30

        headers_ws2 = ["Gravidade", "Tipo de Incongruência", "Código", "Descrição", "Insígnia", "Loja", "Shopper", "PVP Prat.", "PVP Conv.", "Detalhe Técnico"]
        ws2.row_dimensions[2].height = 24
        for col_idx, h in enumerate(headers_ws2, 1):
            style_header_cell(ws2.cell(row=2, column=col_idx), h, bg_color="D32F2F" if alerts else "388E3C")

        r_idx2 = 3
        for a in alerts:
            c_grav = ws2.cell(row=r_idx2, column=1, value=a['gravidade'])
            if a['gravidade'] == 'CRÍTICO':
                c_grav.fill = PatternFill(start_color="FFCDD2", end_color="FFCDD2", fill_type="solid")
                c_grav.font = Font(bold=True, color="B71C1C")
            elif a['gravidade'] == 'SUSPEITO':
                c_grav.fill = PatternFill(start_color="FFE0B2", end_color="FFE0B2", fill_type="solid")
                c_grav.font = Font(bold=True, color="E65100")
            elif a['gravidade'] == 'IMPORTANTE':
                c_grav.fill = PatternFill(start_color="E1BEE7", end_color="E1BEE7", fill_type="solid")
                c_grav.font = Font(bold=True, color="6A1B9A")
            else:
                c_grav.fill = PatternFill(start_color="FFF9C4", end_color="FFF9C4", fill_type="solid")
                c_grav.font = Font(bold=True, color="F57F17")

            ws2.cell(row=r_idx2, column=2, value=a['tipo'])
            ws2.cell(row=r_idx2, column=3, value=a['codigo'])
            ws2.cell(row=r_idx2, column=4, value=a['descricao'])
            ws2.cell(row=r_idx2, column=5, value=a['insignia'])
            ws2.cell(row=r_idx2, column=6, value=a['loja'])
            ws2.cell(row=r_idx2, column=7, value=a['shopper'])
            ws2.cell(row=r_idx2, column=8, value=a['prat'])
            ws2.cell(row=r_idx2, column=9, value=a['conv'])
            ws2.cell(row=r_idx2, column=10, value=a['detalhe'])
            r_idx2 += 1

        if not alerts:
            ws2.cell(row=3, column=1, value="Nenhuma incongruência detetada nas recolhas de hoje. Parabéns!")
            ws2.merge_cells("A3:J3")
            ws2["A3"].font = Font(italic=True, color="2E7D32", bold=True)
            ws2["A3"].alignment = Alignment(horizontal="center")

        auto_fit_columns(ws2, 10)

        # Folha 3: Todas as Recolhas Hoje
        ws3 = wb.create_sheet("3. Todas as Recolhas Hoje")
        ws3.views.sheetView[0].showGridLines = True
        ref_hdr = ref_name.replace(".xlsx", "") if ref_name else "Ref"
        headers_ws3 = [
            "Hora", "Shopper", "Insígnia", "Loja", "Cabaz", "Código", "Descrição", "Tipo Marca",
            "PVP Prat.", "PVP Promo", "PVP Conv.", "Fator BD", "Concorrente", "Sem Etiqueta",
            f"PVP {ref_hdr}", f"PVP Conv {ref_hdr}", f"Fator {ref_hdr}", f"Var % {ref_hdr}"
        ]
        ws3.row_dimensions[1].height = 24
        for col_idx, h in enumerate(headers_ws3, 1):
            style_header_cell(ws3.cell(row=1, column=col_idx), h, bg_color="37474F")

        r_idx3 = 2
        for r in today_recolhas:
            h_str = r['data_recolha'].strftime("%H:%M:%S") if r['data_recolha'] else ""
            cabaz_label = "Parafarmácia" if str(r['numero_cabaz']) == "235" else "Central"
            ws3.cell(row=r_idx3, column=1, value=h_str)
            ws3.cell(row=r_idx3, column=2, value=r['username'])
            ws3.cell(row=r_idx3, column=3, value=r['insignia'])
            ws3.cell(row=r_idx3, column=4, value=r['loja'])
            ws3.cell(row=r_idx3, column=5, value=cabaz_label)
            ws3.cell(row=r_idx3, column=6, value=r['codigo_artigo'])
            ws3.cell(row=r_idx3, column=7, value=r['descricao_artigo'])
            ws3.cell(row=r_idx3, column=8, value=r['tipo_marca'])
            ws3.cell(row=r_idx3, column=9, value=float(r['preco_regular']) if r['preco_regular'] is not None else None)
            ws3.cell(row=r_idx3, column=10, value=float(r['preco_promocao']) if r['preco_promocao'] is not None else None)
            ws3.cell(row=r_idx3, column=11, value=float(r['preco_convertido']) if r['preco_convertido'] is not None else None)
            ws3.cell(row=r_idx3, column=12, value=float(r['fator_conversao']) if r['fator_conversao'] is not None else None)
            ws3.cell(row=r_idx3, column=13, value=r['descricao_artigo_concorrente'])
            ws3.cell(row=r_idx3, column=14, value="SIM" if r['sem_etiqueta'] else "")
            
            # Colunas de Confronto com Referência
            ws3.cell(row=r_idx3, column=15, value=r.get('ref_prat'))
            ws3.cell(row=r_idx3, column=16, value=r.get('ref_conv'))
            ws3.cell(row=r_idx3, column=17, value=r.get('ref_fator'))
            c_var = ws3.cell(row=r_idx3, column=18, value=f"{r['ref_var_pct']:+.1f}%" if r.get('ref_var_pct') is not None else "")
            if r.get('ref_var_pct') is not None:
                if abs(r['ref_var_pct']) >= 35.0:
                    c_var.fill = PatternFill(start_color="FFE0B2", end_color="FFE0B2", fill_type="solid")
                    c_var.font = Font(bold=True, color="E65100")
                elif abs(r['ref_var_pct']) < 0.01:
                    c_var.font = Font(color="2E7D32")
            r_idx3 += 1

        auto_fit_columns(ws3, 18)

        # Folha 4: Artigos Novos Criados Hoje
        ws4 = wb.create_sheet("4. Artigos Novos Criados")
        ws4.views.sheetView[0].showGridLines = True
        headers_ws4 = ["Data/Hora", "Shopper", "Insígnia", "Loja", "EAN", "Código PD", "Descrição Artigo Novo", "Marca", "Gramagem", "PVP Prat.", "PVP Promo", "Sem Etiqueta"]
        ws4.row_dimensions[1].height = 24
        for col_idx, h in enumerate(headers_ws4, 1):
            style_header_cell(ws4.cell(row=1, column=col_idx), h, bg_color="4A148C")

        r_idx4 = 2
        for n in novos_rows:
            d_str = n['data_criacao'].strftime("%Y-%m-%d %H:%M") if n['data_criacao'] else ""
            ws4.cell(row=r_idx4, column=1, value=d_str)
            ws4.cell(row=r_idx4, column=2, value=n['username'])
            ws4.cell(row=r_idx4, column=3, value=n['insignia'])
            ws4.cell(row=r_idx4, column=4, value=n['loja'])
            ws4.cell(row=r_idx4, column=5, value=n['ean'])
            ws4.cell(row=r_idx4, column=6, value=n['codigo_artigo'])
            ws4.cell(row=r_idx4, column=7, value=n['descricao_artigo'])
            ws4.cell(row=r_idx4, column=8, value=n['tipo_marca'])
            ws4.cell(row=r_idx4, column=9, value=n['conteudo_liquido'])
            ws4.cell(row=r_idx4, column=10, value=float(n['preco_regular']) if n['preco_regular'] is not None else None)
            ws4.cell(row=r_idx4, column=11, value=float(n['preco_promocao']) if n['preco_promocao'] is not None else None)
            ws4.cell(row=r_idx4, column=12, value="SIM" if n['sem_etiqueta'] else "")
            r_idx4 += 1

        if not novos_rows:
            ws4.cell(row=2, column=1, value="Nenhum artigo novo criado na app nesta data.")
            ws4.merge_cells("A2:L2")
            ws4["A2"].font = Font(italic=True, color="6A1B9A")
            ws4["A2"].alignment = Alignment(horizontal="center")

        auto_fit_columns(ws4, 12)

        # -------------------------------------------------------------
        # Salvar Ficheiros
        # -------------------------------------------------------------
        file_name = f"Auditoria_Diaria_W{semana[-2:]}_{file_suffix}_20h30.xlsx"
        path_official = os.path.join(OUTPUT_DIR_OFFICIAL, file_name)
        path_desktop = os.path.join(OUTPUT_DIR_DESKTOP, file_name)

        os.makedirs(OUTPUT_DIR_OFFICIAL, exist_ok=True)
        wb.save(path_official)
        print(f"\n[OK] Relatorio guardado na Pasta Oficial: {path_official}")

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
        # Sumário no Terminal
        # -------------------------------------------------------------
        print("\n" + "=" * 50)
        print(f"RESUMO EXECUTIVO DAS 20:30 ({data_label}):")
        print("=" * 50)
        print(f"* Total Recolhas Analisadas: {len(today_recolhas)}")
        print(f"* Incongruencias Detetadas:  {len(alerts)} casos")
        print(f"* Artigos Novos Criados:     {len(novos_rows)}")
        if ref_name and matched_hist > 0:
            print(f"\n* Confronto com Referência ({ref_name.replace('.xlsx', '')}):")
            print(f"   - Artigos com Histórico:      {matched_hist}")
            print(f"   - Paridade PVP Prateleira:    {(same_prat_cnt/matched_hist)*100:.1f}% ({same_prat_cnt}/{matched_hist})")
            print(f"   - Paridade Fator Conversão:   {(same_fator_cnt/matched_hist)*100:.1f}% ({same_fator_cnt}/{matched_hist})")
            print(f"   - Alertas Variação de Preço:  {alerts_price_cnt} casos")
            print(f"   - Alertas Fator Divergente:   {alerts_fator_cnt} casos")
        print("\n* Lojas Trabalhadas:")
        stores_today = set((r['insignia'], r['loja']) for r in today_recolhas)
        for ins, lj in sorted(stores_today):
            cnt = sum(1 for r in today_recolhas if r['insignia'] == ins and r['loja'] == lj)
            print(f"   - {ins} ({lj}): {cnt} recolhas")
        print("=" * 50)

        cur.close()
        conn.close()
    finally:
        if tunnel:
            tunnel.terminate()
            print("Túnel SSH encerrado com sucesso.")

if __name__ == "__main__":
    run_daily_audit()
