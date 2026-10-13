# -*- coding: utf-8 -*-
import pandas as pd
import codecs

df_manual = pd.read_excel(r'C:\Users\gonca\Downloads\Dados_integrar\Recolha Manual_Insignias20260929.xlsx')
insignia_map = {
    'MERC': 'MERCADONA',
    'CNT': 'CONTINENTE',
    'LIDL': 'LIDL',
    'ALDI': 'ALDI',
    'AUCHAN': 'AUCHAN',
    'ITM': 'INTERMARCHÉ'
}

sql = []
sql.append("TRUNCATE TABLE artigos_concorrencia RESTART IDENTITY CASCADE;")
sql.append("TRUNCATE TABLE artigos_ean RESTART IDENTITY CASCADE;")

seen_conc = set()
seen_ean = set()

for i, row in df_manual.iterrows():
    cod = str(row.iloc[0]).strip()
    if not cod or cod == 'nan': continue
    if cod.endswith('.0'): cod = cod[:-2]
    desc = str(row.iloc[1]).strip().replace("'", "''")
    for col, ins in insignia_map.items():
        if col in df_manual.columns and pd.notna(row[col]) and str(row[col]).strip().upper() == 'X':
            key = (ins, cod)
            if key not in seen_conc:
                sql.append(f"INSERT INTO artigos_concorrencia (insignia, codigo_artigo, descricao_artigo_concorrente) VALUES ('{ins}', '{cod}', '{desc}');")
                seen_conc.add(key)

df_rel = pd.read_excel(r'C:\Users\gonca\Downloads\Dados_integrar\Relações_Insígnias_20260929.xlsx')
for i, row in df_rel.iterrows():
    ean = str(row['EAN/UPC']).strip()
    if ean.endswith('.0'): ean = ean[:-2]
    desc = str(row['Texto breve de material']).strip().replace("'", "''")
    ins = str(row['Insi.Descr']).strip().upper()
    if ins == 'INTERMARCHE': ins = 'INTERMARCHÉ'
    cod = str(row['Artigo']).strip()
    if cod.endswith('.0'): cod = cod[:-2]
    
    # Optional quantity if exists
    qtd = ''
    if 'ConteúdLíq' in df_rel.columns:
        q = str(row.get('ConteúdLíq', '')).strip()
        if q != 'nan': qtd = q

    if cod and cod != 'nan':
        key = (ins, cod)
        if key not in seen_conc:
            sql.append(f"INSERT INTO artigos_concorrencia (insignia, codigo_artigo, descricao_artigo_concorrente, quantidade_liquida) VALUES ('{ins}', '{cod}', '{desc}', '{qtd}');")
            seen_conc.add(key)
        
        if ean and ean != 'nan':
            key_e = (cod, ean, ins)
            if key_e not in seen_ean:
                sql.append(f"INSERT INTO artigos_ean (codigo_artigo, ean, insignia) VALUES ('{cod}', '{ean}', '{ins}');")
                seen_ean.add(key_e)

with codecs.open('insert_data.sql', 'w', 'utf-8') as f:
    f.write("\n".join(sql))
print(f"Generated {len(sql)} SQL statements.")
