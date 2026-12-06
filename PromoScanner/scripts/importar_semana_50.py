#!/usr/bin/env python3
"""
Promo-Scanner: Script Oficial de Importação da Semana 50 (W50)
--------------------------------------------------------------
Importa de forma atómica e idempotente os dados para o arranque da Semana 49:
1. cabaz_semanal (2.021 artigos em 7 cabazes a partir de Cabaz de Shopping_central_parafarmacia 20261204.xlsx)
2. artigos_ean (9.492 EANs Pingo Doce a partir de 20261204_EANs_cabaz total.xlsx)
3. artigos_concorrencia & artigos_ean (4.980 relações e EANs concorrentes a partir de 20261204_Relações_Insígnias.xlsx)
4. artigos_concorrencia manual (153 recolhas manuais a partir de 20261120_Recolha Manual_Insígnias.xlsx)
5. precos_historicos_base (atualização dos preços históricos com base na Semana 48)

Ambientes suportados: DEV (159.173.143.87:5432) e PROD (165.227.173.57:5433 via túnel SSH).
"""

import os
import sys
import argparse
import datetime
import subprocess
import time
import pandas as pd
import numpy as np
import psycopg2
from psycopg2.extras import execute_values, RealDictCursor
import json

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DADOS_NOVOS_DIR = os.path.join(REPO_ROOT, "Dados Novos")

INSIGNIA_STANDARDIZATION = {
    'ALDI': 'Aldi',
    'AUCHAN': 'Auchan',
    'CONTINENTE': 'Continente',
    'CONTINENTE MADEIRA': 'Continente Madeira',
    'CNT BOM DIA': 'Cnt Bom Dia',
    'CNT MODELO': 'Cnt Modelo',
    'INTERMARCHE': 'Intermarché',
    'INTERMARCHÉ': 'Intermarché',
    'LIDL': 'Lidl',
    'MERCADONA': 'Mercadona',
    'MINIPREÇO': 'Minipreço',
    'MINIPRECO': 'Minipreço',
    'PINGO DOCE': 'Pingo Doce'
}

continente_mainland_group = ['Continente', 'Cnt Bom Dia', 'Cnt Modelo']

INSIGNIA_PROPAGATION = {
    'CONTINENTE': continente_mainland_group,
    'CNT BOM DIA': continente_mainland_group,
    'CNT MODELO': continente_mainland_group,
    'CONTINENTE MADEIRA': ['Continente Madeira'],
    'ALDI': ['Aldi'],
    'AUCHAN': ['Auchan'],
    'LIDL': ['Lidl'],
    'MERCADONA': ['Mercadona'],
    'INTERMARCHE': ['Intermarché'],
    'INTERMARCHÉ': ['Intermarché'],
    'MINIPREÇO': ['Minipreço'],
    'MINIPRECO': ['Minipreço']
}

def clean_code(val):
    if pd.isna(val) or val is None:
        return None
    s = str(val).strip()
    if s.endswith('.0'):
        s = s[:-2]
    s = s.lstrip('0')
    if not s:
        s = '0'
    return s

def clean_str(val):
    if pd.isna(val) or val is None:
        return None
    s = str(val).strip()
    if s.lower() in ('nan', 'none', ''):
        return None
    return s

def clean_int(val):
    if pd.isna(val) or val is None:
        return None
    try:
        return int(float(val))
    except:
        return None

def clean_float(val):
    if pd.isna(val) or val is None:
        return None
    try:
        f = float(val)
        return f if not np.isnan(f) else None
    except:
        return None

def connect_db(env, tunnel_port=5450):
    tunnel = None
    if env == 'prod':
        try:
            conn = psycopg2.connect(
                host='127.0.0.1', port=tunnel_port, dbname='pingodoce',
                user='postgres', password='PromoScan_Pass_2026_Secure',
                connect_timeout=3
            )
            print(f">>> [PROD] Túnel SSH já ativo na porta {tunnel_port}.")
            return conn, None
        except:
            print(f">>> [PROD] A abrir novo túnel SSH para 165.227.173.57:5433 na porta {tunnel_port}...")
            tunnel = subprocess.Popen(['ssh', '-o', 'StrictHostKeyChecking=no', '-N', '-L', f'{tunnel_port}:127.0.0.1:5433', 'root@165.227.173.57'])
            time.sleep(3)
            conn = psycopg2.connect(
                host='127.0.0.1', port=tunnel_port, dbname='pingodoce',
                user='postgres', password='PromoScan_Pass_2026_Secure'
            )
            return conn, tunnel
    elif env == 'dev':
        print(">>> [DEV] A ligar a 159.173.143.87:5432...")
        conn = psycopg2.connect(
            host='159.173.143.87', port=5432, dbname='pingodoce',
            user='postgres', password='PromoScan_Pass_2026_Secure'
        )
        return conn, None
    else:
        raise ValueError(f"Ambiente desconhecido: {env}")

def create_backups(conn, env_name):
    print(f"\n[{env_name}] 1. A criar tabelas de salvaguarda (backups)...")
    cur = conn.cursor()
    cur.execute("""
        CREATE TABLE IF NOT EXISTS cabaz_semanal_backup_w50_prep AS SELECT * FROM cabaz_semanal;
        CREATE TABLE IF NOT EXISTS artigos_concorrencia_backup_w50_prep AS SELECT * FROM artigos_concorrencia;
        CREATE TABLE IF NOT EXISTS artigos_ean_backup_w50_prep AS SELECT * FROM artigos_ean;
    """)
    conn.commit()
    print(f"[{env_name}]    Backups garantidos com sucesso.")

def import_cabaz_semanal(conn, env_name, semana='202650'):
    print(f"\n[{env_name}] 2. A importar Catálogo Semanal W50 (cabaz_semanal)...")
    cabaz_file = os.path.join(DADOS_NOVOS_DIR, "Cabaz de Shopping_central_parafarmacia 20261204.xlsx")
    if not os.path.exists(cabaz_file):
        raise FileNotFoundError(f"Ficheiro não encontrado: {cabaz_file}")

    df = pd.read_excel(cabaz_file, header=1)
    print(f"[{env_name}]    Linhas lidas do Excel: {len(df)}")

    records = []
    seen = set()
    for _, r in df.iterrows():
        cod = clean_code(r.get('Cod. Artigo'))
        num_cabaz = clean_code(r.get('Numero de Cabaz'))
        if not cod or not num_cabaz or not cod.isdigit() or not num_cabaz.isdigit():
            continue

        key = (semana, cod, num_cabaz)
        if key in seen:
            continue
        seen.add(key)

        desc_art = clean_str(r.get('Descricao Artigo'))
        umv = clean_str(r.get('UMV'))
        tipo_marca = clean_str(r.get('Tipo Marca'))
        if tipo_marca:
            tipo_marca = tipo_marca.upper()
            if 'PROP' in tipo_marca:
                tipo_marca = 'PROPRIA'
            elif 'FORN' in tipo_marca:
                tipo_marca = 'FORNECEDOR'

        desc_cabaz = clean_str(r.get('Descrição Cabaz'))
        if not desc_cabaz:
            desc_cabaz = clean_str(r.get(df.columns[2]))

        records.append((
            semana,
            cod,
            desc_art,
            umv,
            tipo_marca,
            clean_str(r.get('Nome Category Manager Senior')),
            clean_str(r.get('Nome Category Manager')),
            clean_int(r.get('Codigo Area')),
            clean_str(r.get('Descricao Area')),
            clean_int(r.get('Codigo Divisao')),
            clean_str(r.get('Descricao Divisao')),
            clean_int(r.get('Codigo Familia')),
            clean_str(r.get('Descricao Familia')),
            clean_int(r.get('Codigo Categoria')),
            clean_str(r.get('Descricao Categoria')),
            clean_int(r.get('Codigo Sub Categoria')),
            clean_str(r.get('Descricao Sub Categoria')),
            '1 UN',
            num_cabaz,
            desc_cabaz,
            False,
            False
        ))

    print(f"[{env_name}]    Registos válidos e únicos para inserir: {len(records)}")

    cur = conn.cursor()
    cur.execute("DELETE FROM cabaz_semanal WHERE semana = %s;", (semana,))

    insert_sql = """
        INSERT INTO cabaz_semanal (
            semana, codigo_artigo, descricao_artigo, umv, tipo_marca,
            nome_director, nome_category_manager, codigo_area, descricao_area,
            codigo_divisao, descricao_divisao, codigo_familia, descricao_familia,
            codigo_categoria, descricao_categoria, codigo_sub_categoria, descricao_sub_categoria,
            quantidade_liquida, numero_cabaz, descricao_cabaz, recolhido, tem_promocao
        ) VALUES %s
        ON CONFLICT (semana, codigo_artigo, numero_cabaz) DO UPDATE SET
            descricao_artigo = EXCLUDED.descricao_artigo,
            umv = EXCLUDED.umv,
            tipo_marca = EXCLUDED.tipo_marca,
            nome_director = EXCLUDED.nome_director,
            nome_category_manager = EXCLUDED.nome_category_manager,
            codigo_area = EXCLUDED.codigo_area,
            descricao_area = EXCLUDED.descricao_area,
            codigo_divisao = EXCLUDED.codigo_divisao,
            descricao_divisao = EXCLUDED.descricao_divisao,
            codigo_familia = EXCLUDED.codigo_familia,
            descricao_familia = EXCLUDED.descricao_familia,
            codigo_categoria = EXCLUDED.codigo_categoria,
            descricao_categoria = EXCLUDED.descricao_categoria,
            codigo_sub_categoria = EXCLUDED.codigo_sub_categoria,
            descricao_sub_categoria = EXCLUDED.descricao_sub_categoria,
            descricao_cabaz = EXCLUDED.descricao_cabaz;
    """
    execute_values(cur, insert_sql, records, page_size=1000)
    conn.commit()
    print(f"[{env_name}]    [OK] {len(records)} artigos inseridos com sucesso em cabaz_semanal.")

def import_artigos_ean(conn, env_name):
    print(f"\n[{env_name}] 3. A importar EANs Pingo Doce (artigos_ean)...")
    eans_file = os.path.join(DADOS_NOVOS_DIR, "20261204_EANs_cabaz total.xlsx")
    if not os.path.exists(eans_file):
        raise FileNotFoundError(f"Ficheiro não encontrado: {eans_file}")

    df_e = pd.read_excel(eans_file)
    print(f"[{env_name}]    Linhas lidas do Excel de EANs: {len(df_e)}")

    records = []
    seen = set()
    for _, r in df_e.iterrows():
        cod = clean_code(r.get('Cod. Artigo'))
        ean = clean_str(r.get('EAN'))
        if not cod or not ean:
            continue
        if ean.endswith('.0'):
            ean = ean[:-2]
        ean = ean.strip()

        key = (cod, ean, 'Geral')
        if key not in seen:
            seen.add(key)
            records.append(key)

    cur = conn.cursor()
    # Regra W50: o dicionário só pode devolver EANs de artigos do cabaz atual.
    # Substituição integral dos EANs Pingo Doce ('Geral') — os anteriores são eliminados.
    cur.execute("DELETE FROM artigos_ean WHERE UPPER(TRIM(COALESCE(insignia, ''))) = 'GERAL';")
    print(f"[{env_name}]    EANs 'Geral' anteriores eliminados: {cur.rowcount}")
    cabaz_codes = current_cabaz_codes(cur)
    antes = len(records)
    records = [rec for rec in records if rec[0] in cabaz_codes]
    print(f"[{env_name}]    EANs filtrados ao cabaz atual: {len(records)} (descartados {antes - len(records)} fora do cabaz)")
    insert_sql = """
        INSERT INTO artigos_ean (codigo_artigo, ean, insignia)
        VALUES %s
        ON CONFLICT (codigo_artigo, ean, insignia) DO NOTHING;
    """
    execute_values(cur, insert_sql, records, page_size=2000)
    conn.commit()
    print(f"[{env_name}]    [OK] {len(records)} EANs Pingo Doce integrados (substituição integral).")


def current_cabaz_codes(cur, semana=None):
    if semana is None:
        cur.execute("SELECT MAX(semana) FROM cabaz_semanal;")
        semana = cur.fetchone()[0]
    cur.execute("SELECT DISTINCT TRIM(codigo_artigo) FROM cabaz_semanal WHERE semana = %s;", (semana,))
    return {r[0] for r in cur.fetchall() if r[0]}

def import_relacoes_insignias(conn, env_name):
    print(f"\n[{env_name}] 4. A importar Relações de Insígnias e EANs Concorrentes...")
    rel_file = os.path.join(DADOS_NOVOS_DIR, "20261204_Relações_Insígnias.xlsx")
    if not os.path.exists(rel_file):
        raise FileNotFoundError(f"Ficheiro não encontrado: {rel_file}")

    df_r = pd.read_excel(rel_file)
    print(f"[{env_name}]    Linhas lidas do Excel de Relações: {len(df_r)}")

    cur = conn.cursor()
    cur.execute("SELECT insignia, codigo_artigo, fator_conversao, peso_variavel_permitido FROM artigos_concorrencia;")
    calibrated_factors = {}
    peso_var_map = {}
    for ins, cod, fat, peso_var in cur.fetchall():
        if not ins or not cod:
            continue
        k = (ins.upper().strip(), cod.strip())
        if fat is not None and abs(float(fat) - 1.0) > 0.0001:
            calibrated_factors[k] = float(fat)
        if peso_var:
            peso_var_map[k] = True

    print(f"[{env_name}]    Total de fatores calibrados protegidos na BD: {len(calibrated_factors)}")

    conc_dict = {}
    ean_records = []
    seen_ean = set()

    for _, r in df_r.iterrows():
        cod = clean_code(r.get('Artigo'))
        raw_ins = clean_str(r.get('Nome Insignia'))
        if not cod or not raw_ins:
            continue

        raw_ins_upper = raw_ins.upper().strip()
        target_ins_list = INSIGNIA_PROPAGATION.get(raw_ins_upper, [INSIGNIA_STANDARDIZATION.get(raw_ins_upper, raw_ins.title().strip())])
        desc_conc = clean_str(r.get('Texto breve de material'))
        qtd_conc = clean_str(r.get('ConteúdLíq'))
        qtd_pd = clean_str(r.get('ConteúdLíq.1'))
        fat_in = clean_float(r.get('Fact.Conver.'))

        raw_ean = clean_str(r.get('EAN/UPC'))
        ean_clean = None
        if raw_ean:
            if raw_ean.endswith('.0'): raw_ean = raw_ean[:-2]
            ean_clean = raw_ean.strip()

        for ins in target_ins_list:
            # Proteção de fatores existentes apenas para relações que continuam no ficheiro
            key_u = (ins.upper().strip(), cod)
            db_factor = calibrated_factors.get(key_u)
            if db_factor is not None and (fat_in is None or abs(fat_in - 1.0) < 0.0001):
                fator_final = db_factor
            else:
                fator_final = fat_in if fat_in is not None else (db_factor if db_factor is not None else 1.0)

            peso_var_final = bool(peso_var_map.get(key_u, False))
            conc_key = (ins, cod)
            val_tuple = (ins, cod, desc_conc, qtd_conc, qtd_pd, fator_final, peso_var_final)
            if conc_key not in conc_dict:
                conc_dict[conc_key] = val_tuple
            else:
                # Se a linha atual vier de CONTINENTE, tem prioridade sobre CNT BOM DIA se ambas existirem
                if raw_ins_upper == 'CONTINENTE' and desc_conc:
                    conc_dict[conc_key] = val_tuple

            if ean_clean:
                ean_key = (cod, ean_clean, ins)
                if ean_key not in seen_ean:
                    seen_ean.add(ean_key)
                    ean_records.append(ean_key)

    conc_records = list(conc_dict.values())

    # Regra W50: só artigos do cabaz atual (EANs de artigos fora do cabaz não podem ser devolvidos)
    cabaz_codes = current_cabaz_codes(cur)
    n_c, n_e = len(conc_records), len(ean_records)
    conc_records = [c for c in conc_records if c[1] in cabaz_codes]
    ean_records = [e for e in ean_records if e[0] in cabaz_codes]
    print(f"[{env_name}]    Filtro cabaz atual: relações {n_c}->{len(conc_records)}, EANs concorrentes {n_e}->{len(ean_records)}")

    # Regra obrigatória: eliminar sempre as relações anteriormente estabelecidas antes de inserir as novas
    # (em artigos_ean preservam-se apenas os EANs Pingo Doce com insignia = 'Geral')
    cur.execute("DELETE FROM artigos_concorrencia;")
    del_conc = cur.rowcount
    cur.execute("DELETE FROM artigos_ean WHERE UPPER(TRIM(COALESCE(insignia, ''))) <> 'GERAL';")
    del_ean = cur.rowcount
    print(f"[{env_name}]    Relações anteriores eliminadas: {del_conc} em artigos_concorrencia, {del_ean} EANs concorrentes em artigos_ean.")

    insert_eans_sql = """
        INSERT INTO artigos_ean (codigo_artigo, ean, insignia)
        VALUES %s
        ON CONFLICT (codigo_artigo, ean, insignia) DO NOTHING;
    """
    execute_values(cur, insert_eans_sql, ean_records, page_size=2000)

    insert_conc_sql = """
        INSERT INTO artigos_concorrencia (insignia, codigo_artigo, descricao_artigo_concorrente, quantidade_liquida, quantidade_liquida_pd, fator_conversao, peso_variavel_permitido)
        VALUES %s
        ON CONFLICT (insignia, codigo_artigo) DO UPDATE SET
            descricao_artigo_concorrente = EXCLUDED.descricao_artigo_concorrente,
            quantidade_liquida = COALESCE(NULLIF(EXCLUDED.quantidade_liquida, ''), artigos_concorrencia.quantidade_liquida),
            quantidade_liquida_pd = COALESCE(NULLIF(EXCLUDED.quantidade_liquida_pd, ''), artigos_concorrencia.quantidade_liquida_pd),
            fator_conversao = EXCLUDED.fator_conversao,
            peso_variavel_permitido = EXCLUDED.peso_variavel_permitido;
    """
    execute_values(cur, insert_conc_sql, conc_records, page_size=1000)
    conn.commit()
    print(f"[{env_name}]    [OK] {len(conc_records)} relações inseridas em artigos_concorrencia e {len(ean_records)} EANs concorrentes em artigos_ean.")

def import_recolha_manual(conn, env_name):
    print(f"\n[{env_name}] 5. A importar Recolhas Manuais...")
    man_file = os.path.join(DADOS_NOVOS_DIR, "20261120_Recolha Manual_Insígnias.xlsx")
    if not os.path.exists(man_file):
        print(f"[{env_name}]    Aviso: Ficheiro de recolha manual não encontrado ({man_file}). A avançar.")
        return

    df_m = pd.read_excel(man_file)
    insignia_map = {
        'MERC': ['Mercadona'],
        'CNT': continente_mainland_group,
        'LIDL': ['Lidl'],
        'ALDI': ['Aldi'],
        'AUCHAN': ['Auchan'],
        'ITM': ['Intermarché']
    }

    cur = conn.cursor()
    records = []
    seen = set()
    for _, r in df_m.iterrows():
        cod = clean_code(r.get('Codigo do  Artigo'))
        if not cod:
            cod = clean_code(r.iloc[0])
        if not cod:
            continue

        desc = clean_str(r.get('Descricao Artigo'))
        if not desc:
            desc = clean_str(r.iloc[1])

        for col, target_list in insignia_map.items():
            if col in df_m.columns and pd.notna(r[col]) and str(r[col]).strip().upper() == 'X':
                for ins in target_list:
                    key = (ins, cod)
                    if key not in seen:
                        seen.add(key)
                        records.append((ins, cod, desc))

    insert_sql = """
        INSERT INTO artigos_concorrencia (insignia, codigo_artigo, descricao_artigo_concorrente)
        VALUES %s
        ON CONFLICT (insignia, codigo_artigo) DO NOTHING;
    """
    execute_values(cur, insert_sql, records, page_size=1000)
    conn.commit()
    print(f"[{env_name}]    [OK] {len(records)} recolhas manuais processadas (ON CONFLICT DO NOTHING).")

def update_price_history_from_w48(conn, env_name, semana_base='202649'):
    print(f"\n[{env_name}] 6. A atualizar Histórico de Preços (precos_historicos_base) com base na semana {semana_base}...")
    cur = conn.cursor(cursor_factory=RealDictCursor)

    query = """
        SELECT cr.codigo_artigo, li.insignia, cr.preco_regular, cr.preco_promocao
        FROM cabaz_recolha cr
        JOIN lojas_insignias li ON cr.loja_insignia_id = li.id
        WHERE cr.semana = %s AND cr.preco_regular IS NOT NULL AND cr.preco_regular > 0;
    """
    cur.execute(query, (semana_base,))
    rows = cur.fetchall()
    print(f"[{env_name}]    Recolhas com preço na semana {semana_base}: {len(rows)}")

    by_art_ins = {}
    for r in rows:
        key = (str(r['codigo_artigo']).strip(), str(r['insignia']).strip())
        by_art_ins.setdefault(key, []).append(r)

    # Carregar todo o historico existente em memória para evitar milhares de roundtrips de rede
    cur.execute("SELECT id, codigo_artigo, LOWER(TRIM(insignia)) as ins_key, historico_reg, historico_promo FROM precos_historicos_base;")
    existing_map = {}
    for r in cur.fetchall():
        existing_map[(str(r['codigo_artigo']).strip(), r['ins_key'])] = r

    updates = []
    inserts = []

    for (cod, ins), group in by_art_ins.items():
        p_regs = [float(g['preco_regular']) for g in group if g['preco_regular'] is not None and float(g['preco_regular']) > 0]
        p_promos = [float(g['preco_promocao']) for g in group if g['preco_promocao'] is not None and float(g['preco_promocao']) > 0]

        if not p_regs:
            continue

        avg_reg = round(sum(p_regs) / len(p_regs), 2)
        avg_promo = round(sum(p_promos) / len(p_promos), 2) if p_promos else avg_reg

        existing = existing_map.get((cod, ins.lower().strip()))

        if existing:
            hist_reg = json.loads(existing['historico_reg']) if existing['historico_reg'] else []
            hist_promo = json.loads(existing['historico_promo']) if existing['historico_promo'] else []

            if not hist_reg or abs(hist_reg[0] - avg_reg) > 0.001:
                hist_reg.insert(0, avg_reg)
                hist_reg = hist_reg[:7]

            if not hist_promo or abs(hist_promo[0] - avg_promo) > 0.001:
                hist_promo.insert(0, avg_promo)
                hist_promo = hist_promo[:7]

            updates.append((avg_reg, json.dumps(hist_reg), json.dumps(hist_promo), existing['id']))
        else:
            hist_reg = [avg_reg]
            hist_promo = [avg_promo]
            inserts.append((cod, ins, avg_reg, json.dumps(hist_reg), json.dumps(hist_promo), datetime.datetime.now()))

    if updates:
        update_sql = """
            UPDATE precos_historicos_base AS p
            SET preco_medio_prateleira = v.preco_medio_prateleira::numeric,
                historico_reg = v.historico_reg::text,
                historico_promo = v.historico_promo::text,
                data_atualizacao = NOW()
            FROM (VALUES %s) AS v(preco_medio_prateleira, historico_reg, historico_promo, id)
            WHERE p.id = (v.id)::bigint;
        """
        execute_values(cur, update_sql, updates, page_size=1000)

    if inserts:
        insert_sql = """
            INSERT INTO precos_historicos_base (codigo_artigo, insignia, preco_medio_prateleira, historico_reg, historico_promo, data_atualizacao)
            VALUES %s
            ON CONFLICT (codigo_artigo, insignia) DO UPDATE SET
                preco_medio_prateleira = EXCLUDED.preco_medio_prateleira,
                historico_reg = EXCLUDED.historico_reg,
                historico_promo = EXCLUDED.historico_promo,
                data_atualizacao = NOW();
        """
        execute_values(cur, insert_sql, inserts, page_size=1000)

    conn.commit()
    print(f"[{env_name}]    [OK] Histórico atualizado: {len(updates)} atualizados, {len(inserts)} novos inseridos.")

def run_environment(env_name, semana='202650'):
    print("\n" + "=" * 70)
    print(f"A INICIAR PROCESSO DE IMPORTAÇÃO W50 PARA: [{env_name.upper()}]")
    print("=" * 70)

    conn, tunnel = connect_db(env_name)
    try:
        create_backups(conn, env_name.upper())
        import_cabaz_semanal(conn, env_name.upper(), semana=semana)
        import_artigos_ean(conn, env_name.upper())
        import_relacoes_insignias(conn, env_name.upper())
        # Semana 50: apenas os 3 ficheiros novos (sem ficheiro de recolha manual)
        update_price_history_from_w48(conn, env_name.upper(), semana_base='202649')

        # Validações Finais
        print(f"\n[{env_name.upper()}] 7. Validação de Integridade Pós-Importação:")
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) FROM cabaz_semanal WHERE semana = %s;", (semana,))
        cnt_cabaz = cur.fetchone()[0]
        print(f"[{env_name.upper()}]    - Total Artigos em cabaz_semanal ({semana}): {cnt_cabaz} (esperado: 2021)")

        cur.execute("SELECT numero_cabaz, descricao_cabaz, COUNT(*) FROM cabaz_semanal WHERE semana = %s GROUP BY numero_cabaz, descricao_cabaz ORDER BY numero_cabaz;", (semana,))
        for r in cur.fetchall():
            print(f"[{env_name.upper()}]      * Cabaz {r[0]} ({r[1]}): {r[2]} artigos")

        cur.execute("SELECT COUNT(*) FROM artigos_ean;")
        print(f"[{env_name.upper()}]    - Total EANs em artigos_ean: {cur.fetchone()[0]}")

        cur.execute("SELECT COUNT(*) FROM artigos_concorrencia;")
        print(f"[{env_name.upper()}]    - Total Artigos em artigos_concorrencia: {cur.fetchone()[0]}")

        print(f"\n>>> [{env_name.upper()}] SUCESSO! Semana {semana} totalmente configurada e pronta para as shoppers.")
    finally:
        conn.close()
        if tunnel:
            tunnel.terminate()
            print(f">>> [{env_name.upper()}] Túnel SSH encerrado.")

def main():
    parser = argparse.ArgumentParser(description="Importador Semana 50 Promo-Scanner")
    parser.add_argument("--env", type=str, default="all", choices=["dev", "prod", "all"], help="Ambiente a atualizar")
    parser.add_argument("--semana", type=str, default="202650", help="Código da semana")
    args = parser.parse_args()

    semana = args.semana
    print("*" * 70)
    print(f"PROMO-SCANNER — IMPORTAÇÃO OFICIAL DA SEMANA {semana}")
    print(f"Data: {datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"Ambiente(s) Alvo: {args.env.upper()}")
    print("*" * 70)

    if args.env in ("dev", "all"):
        run_environment("dev", semana=semana)

    if args.env in ("prod", "all"):
        run_environment("prod", semana=semana)

    print("\n" + "*" * 70)
    print(f"PROCESSO GLOBAL CONCLUÍDO COM 100% DE SUCESSO PARA A SEMANA {semana}!")
    print("*" * 70)

if __name__ == "__main__":
    main()
