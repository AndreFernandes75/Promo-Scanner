#!/usr/bin/env python3
"""
Direct Database Cronjob Script to generate: W(Week) 2026 Dados Shopping.xlsx

Dependencies: openpyxl, psycopg2-binary
Usage:
    python export_excel_direct_cron.py [--semana 2026-W28] [--output /path/to/output_dir] [--db-url postgresql://postgres:postgres@localhost:5432/pingodoce]
"""

import os
import sys
import re
import argparse
import datetime
import openpyxl

def parse_args():
    parser = argparse.ArgumentParser(description="Direct DB Cronjob Generator for W(Week) 2026 Dados Shopping.xlsx")
    parser.add_argument("--semana", type=str, default="2026-W28", help="Week string (e.g. 2026-W28)")
    parser.add_argument("--output", type=str, default=".", help="Output directory for generated .xlsx")
    parser.add_argument("--db-host", type=str, default="localhost", help="PostgreSQL Host")
    parser.add_argument("--db-port", type=int, default=5432, help="PostgreSQL Port")
    parser.add_argument("--db-name", type=str, default="pingodoce", help="Database Name")
    parser.add_argument("--db-user", type=str, default="postgres", help="Database User")
    parser.add_argument("--db-pass", type=str, default="postgres", help="Database Password")
    return parser.parse_args()

def parse_quantity(raw, is_fralda_context=False):
    if not raw:
        return None, None
    s = str(raw).strip().upper().replace(',', '.')
    s = re.sub(r'\d+(?:\.\d+)?\s*%', ' ', s)

    try:
        if is_fralda_context or 'FRALDA' in s or 'RESGUARDO' in s or 'CUIDA BEB' in s:
            m_un = re.search(r'\b(\d+)\s*(?:UN|UD|UNID|UNIDADES)\b', s)
            if m_un:
                return float(m_un.group(1)), 'UN'

        m_pack = re.search(r'\b(\d+(?:\.\d+)?)\s*[X*]\s*(\d+(?:\.\d+)?)\s*([A-Za-z]+)(?:\d{6,})?\b', s)
        if m_pack:
            count = float(m_pack.group(1))
            val = float(m_pack.group(2))
            unit = m_pack.group(3).strip()
            norm_v, norm_u = normalize_unit(count * val, unit)
            if norm_u is not None:
                return norm_v, norm_u

        m = re.search(r'\b(\d+(?:\.\d+)?)\s*([A-Za-z]+)(?:\d{6,})?\b', s)
        if m:
            val = float(m.group(1))
            unit = m.group(2).strip()
            norm_v, norm_u = normalize_unit(val, unit)
            if norm_u is not None:
                return norm_v, norm_u

        if re.match(r'^\d+(?:\.\d+)?$', s):
            return float(s), 'PURE_NUM'
    except Exception:
        pass
    return None, None

def normalize_unit(val, unit_str):
    unit = (unit_str or "").strip().upper()
    if unit in ['KG', 'KILOS', 'KILO', 'KGS']:
        return val * 1000.0, 'G'
    elif unit in ['G', 'GR', 'GRAMAS', 'GRS', 'GRAMA']:
        return val, 'G'
    elif unit in ['L', 'LT', 'LITRO', 'LITROS', 'LTS']:
        return val * 1000.0, 'ML'
    elif unit in ['ML', 'CL', 'DL']:
        if unit == 'CL': return val * 10.0, 'ML'
        if unit == 'DL': return val * 100.0, 'ML'
        return val, 'ML'
    elif unit in ['UN', 'UNID', 'UNIDADE', 'UNIDADES', 'UD', 'ROLO', 'ROLOS', 'DOSES', 'DOSE', 'D', 'LAV', 'LAVAGENS', 'COMP', 'COMPRIMIDOS', 'CAPS', 'CAPSULAS', 'SAQ', 'SAQUETAS'] or 'CPG' in unit or 'CPP' in unit:
        return val, 'UN'
    else:
        return None, None

def calculate_converted_price(price, qtd_pd_str, qtd_conc_str, desc_artigo=None, desc_conc=None):
    if price is None or price <= 0:
        return price
    
    if not desc_conc or not str(desc_conc).strip() or str(desc_conc).strip().lower() == str(desc_artigo or '').strip().lower():
        return price

    is_fralda = False
    if desc_artigo:
        upper = str(desc_artigo).upper()
        is_fralda = 'FRALDA' in upper or 'CUIDA BEB' in upper or 'RESGUARDO' in upper

    pd_v, pd_u = parse_quantity(qtd_pd_str, is_fralda)
    if not pd_v and desc_artigo:
        pd_v, pd_u = parse_quantity(desc_artigo, is_fralda)

    conc_v, conc_u = parse_quantity(qtd_conc_str, is_fralda)
    if not conc_v and desc_conc:
        conc_v, conc_u = parse_quantity(desc_conc, is_fralda)
    
    if pd_v and conc_v and pd_v > 0 and conc_v > 0:
        compatible = (pd_u == conc_u) or (pd_u == 'PURE_NUM') or (conc_u == 'PURE_NUM')
        if not compatible:
            return price

        if abs(pd_v - conc_v) < 1e-6:
            return price

        if pd_v <= 10.0 and conc_v > 20.0 and pd_u != 'UN':
            pd_v *= 1000.0
        elif conc_v <= 10.0 and pd_v > 20.0 and conc_u != 'UN':
            conc_v *= 1000.0

        ratio = pd_v / conc_v
        if ratio > 100.0 or ratio < 0.01:
            return price

        return price * ratio
    return price

def parse_semana_to_int(semana_str):
    if not semana_str:
        return None
    clean = str(semana_str).upper().strip()
    try:
        if "-W" in clean:
            parts = clean.split("-W")
            return int(f"{parts[0]}{int(parts[1]):02d}")
        elif clean.startswith("W"):
            return int(f"2026{int(clean[1:]):02d}")
        else:
            digits = re.sub(r'[^0-9]', '', clean)
            return int(digits) if digits else None
    except Exception:
        return None

def generate_report(db_conn, semana, output_dir):
    cursor = db_conn.cursor()
    
    # Format week name for output filename (e.g. W28)
    week_num_str = "28"
    if "W" in semana.upper():
        week_num_str = semana.upper().split("W")[-1].zfill(2)
    filename = f"W{week_num_str} 2026 Dados Shopping.xlsx"
    output_path = os.path.join(output_dir, filename)
    
    wb = openpyxl.Workbook()
    
    # -------------------------------------------------------------
    # Sheet 1: LISTA DETALHADA LEVANTAMENTOS
    # -------------------------------------------------------------
    ws1 = wb.active
    ws1.title = "LISTA DETALHADA LEVANTAMENTOS"
    
    headers1 = [
        "", "semana-Data da Visita", "Dia", "Descricao Categoria", "Cod. Artigo",
        "Descricao Artigo", "UMV", "Marca Shopping", "Descrição insignia", "Descrição de Loja",
        "PVP PD c/ Promo", "PVP PD Prateleira", "PVP Conc. c/ Promo", "PVP Conc. Convertido c/ Promo",
        "PVP Conc. Prateleira", "PVP Conc. Convertido", "Desc Artigo Concorrente", "Desc_OBS",
        "Nome Director", "Nome Category Manager", "Codigo Area", "Descricao Area",
        "Codigo Divisao", "Descricao Divisao", "Codigo Familia", "Descricao Familia",
        "Codigo Categoria", "Descricao Categoria", "Codigo Sub Categoria", "Descricao Sub Categoria"
    ]
    for c_idx, h in enumerate(headers1, 1):
        if h:
            ws1.cell(row=2, column=c_idx, value=h)
            
    sql1 = """
        SELECT 
            c.semana,
            r.dia_recolha,
            c.descricao_categoria,
            c.codigo_artigo,
            c.descricao_artigo,
            COALESCE(NULLIF(r.umv, ''), NULLIF(c.umv, '')) as umv,
            COALESCE(NULLIF(r.tipo_marca, ''), NULLIF(c.tipo_marca, '')) as tipo_marca,
            r.insignia,
            r.loja,
            r.preco_regular,
            r.preco_promocao,
            r.tem_promocao,
            ac.descricao_artigo_concorrente,
            r.observacoes,
            c.nome_director,
            c.nome_category_manager,
            c.codigo_area,
            c.descricao_area,
            c.codigo_divisao,
            c.descricao_divisao,
            c.codigo_familia,
            c.descricao_familia,
            c.codigo_categoria,
            c.descricao_categoria as desc_cat_detail,
            c.codigo_sub_categoria,
            c.descricao_sub_categoria,
            c.quantidade_liquida as qtd_pd,
            COALESCE(NULLIF(r.conteudo_liquido, ''), NULLIF(ac.quantidade_liquida, '')) as qtd_conc
        FROM cabaz_recolha r
        JOIN cabaz_semanal c ON r.cabaz_semanal_id = c.id
        LEFT JOIN artigos_concorrencia ac ON c.codigo_artigo = ac.codigo_artigo AND ac.insignia = r.insignia
        WHERE c.semana = %s AND r.recolhido = true
        ORDER BY c.descricao_categoria, c.codigo_artigo, r.insignia, r.loja
    """
    cursor.execute(sql1, (semana,))
    rows1 = cursor.fetchall()
    
    semana_int = parse_semana_to_int(semana)
    r_idx = 4
    for row in rows1:
        dia_str = re.sub(r'[^0-9]', '', str(row[1] or ''))
        dia_int = int(dia_str) if dia_str else None
        
        cod_art_str = str(row[3] or '')
        cod_art_int = int(cod_art_str) if cod_art_str.isdigit() else None
        
        preco_regular = float(row[9]) if row[9] is not None else None
        preco_promocao = float(row[10]) if row[10] is not None else None
        tem_promocao = bool(row[11]) if row[11] is not None else False
        
        pvp_conc_prateleira = preco_regular
        pvp_conc_promo = preco_promocao if (tem_promocao and preco_promocao is not None) else preco_regular
        
        qtd_pd = str(row[26] or '')
        qtd_conc = str(row[27] or '')
        
        desc_artigo = str(row[4] or '')
        desc_conc = str(row[12] or '')

        pvp_conc_conv_promo = calculate_converted_price(pvp_conc_promo, qtd_pd, qtd_conc, desc_artigo, desc_conc)
        pvp_conc_conv_prateleira = calculate_converted_price(pvp_conc_prateleira, qtd_pd, qtd_conc, desc_artigo, desc_conc)
        
        # Populate row cells
        if semana_int: ws1.cell(r_idx, 2, semana_int)
        if dia_int: ws1.cell(r_idx, 3, dia_int)
        if row[2]: ws1.cell(r_idx, 4, str(row[2]))
        if cod_art_int: ws1.cell(r_idx, 5, cod_art_int)
        if row[4]: ws1.cell(r_idx, 6, str(row[4]))
        if row[5]: ws1.cell(r_idx, 7, str(row[5]))
        if row[6]: ws1.cell(r_idx, 8, str(row[6]))
        if row[7]: ws1.cell(r_idx, 9, str(row[7]))
        if row[8]: ws1.cell(r_idx, 10, str(row[8]))
        
        # Cols K (11) & L (12) left empty as requested
        
        if pvp_conc_promo is not None: ws1.cell(r_idx, 13, round(pvp_conc_promo, 4))
        if pvp_conc_conv_promo is not None: ws1.cell(r_idx, 14, round(pvp_conc_conv_promo, 4))
        if pvp_conc_prateleira is not None: ws1.cell(r_idx, 15, round(pvp_conc_prateleira, 4))
        if pvp_conc_conv_prateleira is not None: ws1.cell(r_idx, 16, round(pvp_conc_conv_prateleira, 4))
        
        if row[12]: ws1.cell(r_idx, 17, str(row[12]))
        if row[13]: ws1.cell(r_idx, 18, str(row[13]))
        if row[14]: ws1.cell(r_idx, 19, str(row[14]))
        if row[15]: ws1.cell(r_idx, 20, str(row[15]))
        if row[16] is not None: ws1.cell(r_idx, 21, int(row[16]))
        if row[17]: ws1.cell(r_idx, 22, str(row[17]))
        if row[18] is not None: ws1.cell(r_idx, 23, int(row[18]))
        if row[19]: ws1.cell(r_idx, 24, str(row[19]))
        if row[20] is not None: ws1.cell(r_idx, 25, int(row[20]))
        if row[21]: ws1.cell(r_idx, 26, str(row[21]))
        if row[22] is not None: ws1.cell(r_idx, 27, int(row[22]))
        if row[23]: ws1.cell(r_idx, 28, str(row[23]))
        if row[24] is not None: ws1.cell(r_idx, 29, int(row[24]))
        if row[25]: ws1.cell(r_idx, 30, str(row[25]))
        
        r_idx += 1
        
    # -------------------------------------------------------------
    # Sheet 2: PVP POR ARTIGO COM PROMO
    # -------------------------------------------------------------
    ws2 = wb.create_sheet("PVP POR ARTIGO COM PROMO")
    headers2 = [
        "", "Gestor de Categoria", "Cod. Área", "Desc. Área", "Cod. Divisão", "Divisão",
        "Categoria", "Sub-Categoria", "Tipo de Marca", "Cod. Artigo", "Descrição do Artigo", "UMV", "PONDERADOR"
    ]
    for c_idx, h in enumerate(headers2, 1):
        if h:
            ws2.cell(row=2, column=c_idx, value=h)
            if c_idx < len(headers2):
                ws2.cell(row=3, column=c_idx, value=h)
                
    sql2 = """
        SELECT DISTINCT 
            c.nome_category_manager,
            c.codigo_area,
            c.descricao_area,
            c.codigo_divisao,
            c.descricao_divisao,
            c.descricao_categoria,
            c.descricao_sub_categoria,
            c.tipo_marca,
            c.codigo_artigo,
            c.descricao_artigo,
            c.umv
        FROM cabaz_semanal c
        WHERE c.semana = %s
        ORDER BY c.codigo_artigo
    """
    cursor.execute(sql2, (semana,))
    rows2 = cursor.fetchall()
    
    r_idx2 = 4
    for row in rows2:
        cod_art_str = str(row[8] or '')
        cod_art_int = int(cod_art_str) if cod_art_str.isdigit() else None
        
        if row[0]: ws2.cell(r_idx2, 2, str(row[0]))
        if row[1] is not None: ws2.cell(r_idx2, 3, int(row[1]))
        if row[2]: ws2.cell(r_idx2, 4, str(row[2]))
        if row[3] is not None: ws2.cell(r_idx2, 5, int(row[3]))
        if row[4]: ws2.cell(r_idx2, 6, str(row[4]))
        if row[5]: ws2.cell(r_idx2, 7, str(row[5]))
        if row[6]: ws2.cell(r_idx2, 8, str(row[6]))
        if row[7]: ws2.cell(r_idx2, 9, str(row[7]))
        if cod_art_int: ws2.cell(r_idx2, 10, cod_art_int)
        if row[9]: ws2.cell(r_idx2, 11, str(row[9]))
        if row[10]: ws2.cell(r_idx2, 12, str(row[10]))
        
        r_idx2 += 1

    wb.save(output_path)
    print(f"Direct DB Report generated successfully: {output_path}")

def main():
    args = parse_args()
    try:
        import psycopg2
        conn = psycopg2.connect(
            host=args.db_host,
            port=args.db_port,
            dbname=args.db_name,
            user=args.db_user,
            password=args.db_pass
        )
        generate_report(conn, args.semana, args.output)
        conn.close()
    except Exception as e:
        print(f"Database connection or report generation error: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()
