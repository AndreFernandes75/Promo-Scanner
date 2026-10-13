# -*- coding: utf-8 -*-
import json
import codecs

lines = []
with codecs.open('update_hist_data.sql', 'r', 'utf-8') as f:
    for line in f:
        if line.startswith("INSERT INTO"):
            # INSERT INTO precos_historicos_base (codigo_artigo, insignia, historico_reg, historico_promo) SELECT ...
            # We need to add preco_medio_prateleira
            line = line.replace("historico_reg, historico_promo)", "historico_reg, historico_promo, preco_medio_prateleira)")
            line = line.replace("SELECT '", "SELECT '", 1) # Find the SELECT
            # the last values are '{reg_list}', '{promo_list}'
            # we need to append , 0.00
            line = line.replace("' WHERE NOT EXISTS", "', 0.00 WHERE NOT EXISTS")
        lines.append(line.strip())

with codecs.open('update_hist_data2.sql', 'w', 'utf-8') as f:
    f.write("\n".join(lines))
