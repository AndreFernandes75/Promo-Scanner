import sys

with open('articles.txt', 'r', encoding='utf-8') as f:
    lines = f.readlines()

insignias = ['PINGO DOCE', 'CONTINENTE', 'MERCADONA', 'LIDL', 'AUCHAN', 'ALDI', 'INTERMARCHÉ', 'MINIPREÇO']
inserts = []
for line in lines:
    line = line.strip()
    if not line: continue
    
    parts = line.split('\t')
    if len(parts) >= 4:
        codigo = parts[0].strip()
        ean = parts[3].strip()
        
        if codigo and ean:
            for ins in insignias:
                inserts.append(f"INSERT INTO artigos_ean (codigo_artigo, ean, insignia) VALUES ('{codigo}', '{ean}', '{ins}');")

sql = "\n".join(inserts)

with open('insert_generic_eans_all.sql', 'w', encoding='utf-8') as f:
    f.write(sql)

print(f"Generated {len(inserts)} inserts")
