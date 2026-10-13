import subprocess
import json
from collections import Counter

with open(r"C:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\scratch\final_mapping.json", "r", encoding="utf-8") as f:
    final_mapping = json.load(f)

csv_cmd = "COPY (SELECT DISTINCT codigo_artigo, tipo_marca FROM cabaz_recolha) TO STDOUT WITH CSV HEADER;"
cmd = [
    "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57",
    f"docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"{csv_cmd}\""
]
res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
out = res.stdout.decode('utf-8', errors='ignore')

current_cr = {}
for line in out.strip().split("\n")[1:]:
    if line.strip():
        parts = line.strip().split(",")
        if len(parts) == 2:
            current_cr[parts[0]] = parts[1]

changes_cr = Counter()
for code, new_marca in final_mapping.items():
    if code in current_cr:
        old_marca = current_cr[code]
        if old_marca != new_marca:
            changes_cr[f"{old_marca} -> {new_marca}"] += 1

print("\n--- Changes in cabaz_recolha ---")
print(f"Total articles that will change in cabaz_recolha: {sum(changes_cr.values())}")
for trans, cnt in changes_cr.most_common():
    print(f"  {trans}: {cnt}")
