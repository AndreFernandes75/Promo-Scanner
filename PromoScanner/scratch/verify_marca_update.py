import subprocess

def run_psql(query):
    cmd = [
        "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57",
        f"docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"{query}\""
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return res.stdout.decode('utf-8', errors='ignore')

print("=== Distribution in cabaz_semanal after update ===")
print(run_psql("SELECT tipo_marca, count(*) FROM cabaz_semanal GROUP BY tipo_marca ORDER BY count(*) DESC;"))

print("=== Distribution in cabaz_recolha after update ===")
print(run_psql("SELECT tipo_marca, count(*) FROM cabaz_recolha GROUP BY tipo_marca ORDER BY count(*) DESC;"))

print("=== Sample of newly updated articles ===")
print(run_psql("""
SELECT codigo_artigo, descricao_artigo, tipo_marca 
FROM cabaz_semanal 
WHERE tipo_marca IN ('Perecível', 'Primeiro Preço') 
ORDER BY tipo_marca, codigo_artigo 
LIMIT 15;
"""))
