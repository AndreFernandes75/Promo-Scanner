import subprocess
import json
import re

with open(r"C:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\scratch\full_user_input.txt", "r", encoding="utf-8") as f:
    content = f.read()

match = re.search(r"<USER_REQUEST>(.*?)</USER_REQUEST>", content, re.DOTALL)
text = match.group(1) if match else content

lines = text.split("\n")
code_marca = {}
# If conflict, let's see which was the last or most frequent
conflicts = {}

from collections import defaultdict, Counter
code_counter = defaultdict(Counter)

for line in lines:
    line = line.strip()
    if not line or "Aqui tens uma" in line:
        continue
    parts = re.split(r"\t+|\s{2,}", line)
    if len(parts) >= 2:
        c, m = parts[0].strip(), parts[1].strip()
        code_counter[c][m] += 1
    else:
        parts = line.split(" ", 1)
        if len(parts) == 2:
            c, m = parts[0].strip(), parts[1].strip()
            code_counter[c][m] += 1

# If a code has multiple marcas, prioritize 'Primeiro Preço' if present or most common
final_mapping = {}
for code, counter in code_counter.items():
    if len(counter) == 1:
        final_mapping[code] = list(counter.keys())[0]
    else:
        # If 'Primeiro Preço' is one of them, Dorita/Supreme/Melissa are Primeiro Preço
        if any("Primeiro" in k for k in counter.keys()):
            # Find the Primeiro Preco key
            pp_key = [k for k in counter.keys() if "Primeiro" in k][0]
            final_mapping[code] = pp_key
        else:
            final_mapping[code] = counter.most_common(1)[0][0]

print(f"Total mapped unique articles: {len(final_mapping)}")

# Check against database
def run_psql(query):
    cmd = [
        "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57",
        f"docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"{query}\""
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return res.stdout.decode('utf-8', errors='ignore')

# Check how many exist in cabaz_semanal
codes_list = list(final_mapping.keys())
# Batch query
codes_sql = "','".join(codes_list)
q_cs = f"SELECT count(DISTINCT codigo_artigo) FROM cabaz_semanal WHERE codigo_artigo IN ('{codes_sql}');"
print("In cabaz_semanal:", run_psql(q_cs))

q_cr = f"SELECT count(DISTINCT codigo_artigo) FROM cabaz_recolha WHERE codigo_artigo IN ('{codes_sql}');"
print("In cabaz_recolha:", run_psql(q_cr))

q_ac = f"SELECT count(DISTINCT codigo_artigo) FROM artigos_concorrencia WHERE codigo_artigo IN ('{codes_sql}');"
print("In artigos_concorrencia:", run_psql(q_ac))

q_ae = f"SELECT count(DISTINCT codigo_artigo) FROM artigos_ean WHERE codigo_artigo IN ('{codes_sql}');"
print("In artigos_ean:", run_psql(q_ae))
