# -*- coding: utf-8 -*-
import pandas as pd
import codecs

df = pd.read_excel(r'C:\Users\gonca\Downloads\Dados_integrar\CabazesParafarmacia20260929.xlsx')

sql = []
# Ensure we don't duplicate them if they already exist for week 202641
# The unique constraint is (semana, codigo_artigo, numero_cabaz)
# We will use INSERT ... ON CONFLICT DO NOTHING

seen = set()
for i, row in df.iterrows():
    cabaz = str(row.iloc[0]).strip().replace("'", "''")
    cod = str(row.iloc[1]).strip()
    if not cod or cod == 'nan': continue
    if cod.endswith('.0'): cod = cod[:-2]
    
    desc = str(row.iloc[2]).strip().replace("'", "''")
    umv = str(row.iloc[3]).strip()
    ean = str(row.iloc[5]).strip()
    if ean.endswith('.0'): ean = ean[:-2]
    if ean == 'nan': ean = ''
    
    # We set area='PARAFARMÁCIA', divisao='OUTROS', categoria='OUTROS'
    area = 'PARAFARMÁCIA'
    divisao = 'OUTROS'
    categoria = 'OUTROS'
    
    # cabaz typically holds `numero_cabaz` and `descricao_cabaz`
    # Let's just put the cabaz name in both, or extract the number.
    # We will just put the whole string in descricao_cabaz and numero_cabaz.
    num_cabaz = cabaz
    
    key = (cod, num_cabaz)
    if key not in seen:
        sql.append(f"INSERT INTO cabaz_semanal (semana, codigo_artigo, descricao_artigo, umv, descricao_area, descricao_divisao, descricao_categoria, numero_cabaz, descricao_cabaz, ean) VALUES ('202641', '{cod}', '{desc}', '{umv}', '{area}', '{divisao}', '{categoria}', '{num_cabaz}', '{cabaz}', '{ean}') ON CONFLICT (semana, codigo_artigo, numero_cabaz) DO NOTHING;")
        seen.add(key)

with codecs.open('insert_parafarmacia.sql', 'w', 'utf-8') as f:
    f.write("\n".join(sql))
print(f"Generated {len(sql)} SQL statements.")
