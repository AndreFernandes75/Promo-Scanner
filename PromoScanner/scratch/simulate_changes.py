import subprocess
import json
import re
from collections import defaultdict, Counter

with open(r"C:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\scratch\full_user_input.txt", "r", encoding="utf-8") as f:
    content = f.read()

match = re.search(r"<USER_REQUEST>(.*?)</USER_REQUEST>", content, re.DOTALL)
text = match.group(1) if match else content

lines = text.split("\n")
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

final_mapping = {}
for code, counter in code_counter.items():
    if len(counter) == 1:
        final_mapping[code] = list(counter.keys())[0]
    else:
        if any("Primeiro" in k for k in counter.keys()):
            pp_key = [k for k in counter.keys() if "Primeiro" in k][0]
            final_mapping[code] = pp_key
        else:
            final_mapping[code] = counter.most_common(1)[0][0]

def run_psql(query):
    cmd = [
        "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57",
        f"docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"{query}\""
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return res.stdout.decode('utf-8', errors='ignore')

# Save mapping to json
with open(r"C:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\scratch\final_mapping.json", "w", encoding="utf-8") as f:
    json.dump(final_mapping, f, ensure_ascii=False, indent=2)

print(f"Saved {len(final_mapping)} items to final_mapping.json")

# Compare with current cabaz_semanal
# Fetch current (codigo_artigo, tipo_marca) from cabaz_semanal
csv_cmd = "COPY (SELECT DISTINCT codigo_artigo, tipo_marca FROM cabaz_semanal) TO STDOUT WITH CSV HEADER;"
cmd = [
    "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57",
    f"docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"{csv_cmd}\""
]
res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
out = res.stdout.decode('utf-8', errors='ignore')

current_cs = {}
for line in out.strip().split("\n")[1:]:
    if line.strip():
        parts = line.strip().split(",")
        if len(parts) == 2:
            current_cs[parts[0]] = parts[1]

changes_cs = Counter()
for code, new_marca in final_mapping.items():
    if code in current_cs:
        old_marca = current_cs[code]
        if old_marca != new_marca:
            changes_cs[f"{old_marca} -> {new_marca}"] += 1

print("\n--- Changes in cabaz_semanal ---")
print(f"Total articles that will change in cabaz_semanal: {sum(changes_cs.values())}")
for trans, cnt in changes_cs.most_common():
    print(f"  {trans}: {cnt}")
