# -*- coding: utf-8 -*-
import pandas as pd
import json
import codecs
import numpy as np

# 1. Parse Recolha Manual
df_manual = pd.read_excel(r'C:\Users\gonca\Downloads\Dados_integrar\Recolha Manual_Insignias20260929.xlsx')
insignia_map = {
    'MERC': 'MERCADONA',
    'CNT': 'CONTINENTE',
    'LIDL': 'LIDL',
    'ALDI': 'ALDI',
    'AUCHAN': 'AUCHAN',
    'ITM': 'INTERMARCHÉ'
}

sql_statements = []
sql_statements.append("TRUNCATE TABLE artigos_concorrencia RESTART IDENTITY CASCADE;")
sql_statements.append("TRUNCATE TABLE artigos_ean RESTART IDENTITY CASCADE;")

# Sets to avoid duplicates
seen_concorrencia = set()
seen_ean = set()

# Process Manual
for index, row in df_manual.iterrows():
    cod_artigo = str(row.iloc[0]).strip()
    if not cod_artigo or cod_artigo == 'nan': continue
    desc_artigo = str(row.iloc[1]).strip().replace("'", "''")
    
    for col, insignia in insignia_map.items():
        if col in df_manual.columns and pd.notna(row[col]):
            val = str(row[col]).strip().upper()
            if val == 'X':
                key = (insignia, cod_artigo)
                if key not in seen_concorrencia:
                    sql_statements.append(f"INSERT INTO artigos_concorrencia (insignia, codigo_artigo, descricao_artigo_concorrente) VALUES ('{insignia}', '{cod_artigo}', '{desc_artigo}');")
                    seen_concorrencia.add(key)

# 2. Parse Relacoes Insignias
df_relacoes = pd.read_excel(r'C:\Users\gonca\Downloads\Dados_integrar\Relações_Insígnias_20260929.xlsx')

for index, row in df_relacoes.iterrows():
    ean = str(row['EAN/UPC']).strip()
    if ean.endswith('.0'): ean = ean[:-2]
    desc_concorrente = str(row['Texto breve de material']).strip().replace("'", "''")
    insignia = str(row['Insi.Descr']).strip().upper()
    if insignia == 'INTERMARCHE':
        insignia = 'INTERMARCHÉ'
    cod_artigo = str(row['Artigo']).strip()
    if cod_artigo.endswith('.0'): cod_artigo = cod_artigo[:-2]
    qtd = str(row.get('ContedLq', '')).strip()
    if qtd == 'nan': qtd = ''
    
    if cod_artigo and cod_artigo != 'nan':
        key_conc = (insignia, cod_artigo)
        if key_conc not in seen_concorrencia:
            sql_statements.append(f"INSERT INTO artigos_concorrencia (insignia, codigo_artigo, descricao_artigo_concorrente, quantidade_liquida) VALUES ('{insignia}', '{cod_artigo}', '{desc_concorrente}', '{qtd}');")
            seen_concorrencia.add(key_conc)
        
        if ean and ean != 'nan':
            key_ean = (cod_artigo, ean, insignia)
            if key_ean not in seen_ean:
                sql_statements.append(f"INSERT INTO artigos_ean (codigo_artigo, ean, insignia) VALUES ('{cod_artigo}', '{ean}', '{insignia}');")
                seen_ean.add(key_ean)

with codecs.open('insert_concorrencia.sql', 'w', 'utf-8') as f:
    f.write('\n'.join(sql_statements))
    
print("SQL script generated with", len(sql_statements), "statements.")
