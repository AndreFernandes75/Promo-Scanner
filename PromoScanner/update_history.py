# -*- coding: utf-8 -*-
import pandas as pd
import json
import codecs

file = r'C:\Users\gonca\Desktop\DadosPDPW\Registossemanashistorico.xlsx'
xl = pd.ExcelFile(file)

hist_data = {}

# We loop through all sheets
for sheet in xl.sheet_names:
    df = xl.parse(sheet)
    for i, row in df.iterrows():
        cod = str(row['Cod. Artigo']).strip()
        if cod.endswith('.0'): cod = cod[:-2]
        
        # In case the column has strange encoding, we search by position or 'insignia' in col name
        col_ins = [c for c in df.columns if 'insignia' in str(c).lower()][0]
        ins = str(row[col_ins]).strip().upper()
        if ins == 'INTERMARCHE': ins = 'INTERMARCHÉ'
        if ins == 'NAN' or not ins: continue

        key = (cod, ins)
        if key not in hist_data:
            hist_data[key] = {'reg': set(), 'promo': set()}
            
        reg = row.get('PVP Conc. Prateleira', None)
        promo = row.get('PVP Conc. c/ Promo', None)
        
        if pd.notna(reg):
            try:
                hist_data[key]['reg'].add(float(reg))
            except: pass
            
        if pd.notna(promo):
            try:
                hist_data[key]['promo'].add(float(promo))
            except: pass

sql = []
for (cod, ins), data in hist_data.items():
    reg_list = json.dumps(list(data['reg']))
    promo_list = json.dumps(list(data['promo']))
    sql.append(f"UPDATE precos_historicos_base SET historico_reg = '{reg_list}', historico_promo = '{promo_list}' WHERE codigo_artigo = '{cod}' AND insignia = '{ins}';")
    # Also INSERT if not exists? The table might not have it. Let's do INSERT ON CONFLICT DO UPDATE if we had a unique constraint, but since we are updating we might miss some. For missing ones, we can insert:
    sql.append(f"INSERT INTO precos_historicos_base (codigo_artigo, insignia, historico_reg, historico_promo) SELECT '{cod}', '{ins}', '{reg_list}', '{promo_list}' WHERE NOT EXISTS (SELECT 1 FROM precos_historicos_base WHERE codigo_artigo = '{cod}' AND insignia = '{ins}');")

with codecs.open('update_hist_data.sql', 'w', 'utf-8') as f:
    f.write("\n".join(sql))
print(f"Generated {len(sql)} SQL statements.")
