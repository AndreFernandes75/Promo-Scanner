import sys

with open('articles.txt', 'r', encoding='utf-8') as f:
    lines = f.readlines()

inserts = []
for line in lines:
    line = line.strip()
    if not line: continue
    
    parts = line.split('\t')
    if len(parts) >= 4:
        codigo = parts[0].strip()
        ean = parts[3].strip()
        
        # we will use insignia = NULL for generic EANs
        if codigo and ean:
            # We don't need id, it's probably serial
            inserts.append(f"INSERT INTO artigos_ean (codigo_artigo, ean, insignia) VALUES ('{codigo}', '{ean}', NULL);")

sql = "\n".join(inserts)

with open('insert_generic_eans.sql', 'w', encoding='utf-8') as f:
    f.write(sql)

print(f"Generated {len(inserts)} inserts")
