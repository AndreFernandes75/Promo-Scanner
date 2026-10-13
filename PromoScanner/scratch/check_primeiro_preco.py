import subprocess

with open(r"C:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\scratch\full_user_input.txt", "r", encoding="utf-8") as f:
    text = f.read()

pp_codes = set()
for line in text.split("\n"):
    parts = line.strip().split("\t")
    if len(parts) >= 2 and "Primeiro" in parts[1]:
        pp_codes.add(parts[0].strip())

print("Articles with 'Primeiro Preço':", pp_codes)

def run_psql(query):
    cmd = [
        "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57",
        f"docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"{query}\""
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return res.stdout.decode('utf-8', errors='ignore')

q = f"SELECT codigo_artigo, descricao_artigo, tipo_marca FROM cabaz_semanal WHERE codigo_artigo IN ({','.join([repr(c) for c in pp_codes])});"
print(run_psql(q))
