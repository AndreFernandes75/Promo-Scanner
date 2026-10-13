import subprocess

def run_psql(query):
    cmd = [
        "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57",
        f"docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"{query}\""
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return res.stdout.decode('utf-8', errors='ignore')

print("Total unique articles in cabaz_semanal:")
print(run_psql("SELECT count(DISTINCT codigo_artigo) FROM cabaz_semanal;"))

print("Total unique articles in cabaz_recolha:")
print(run_psql("SELECT count(DISTINCT codigo_artigo) FROM cabaz_recolha;"))
