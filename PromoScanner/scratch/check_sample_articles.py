import subprocess

def run_psql(query):
    cmd = [
        "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57",
        f"docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"{query}\""
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return res.stdout.decode('utf-8', errors='ignore')

q = "SELECT id, semana, codigo_artigo, descricao_artigo, tipo_marca FROM cabaz_semanal WHERE codigo_artigo IN ('893465', '305235', '702193', '660281');"
print(run_psql(q))
