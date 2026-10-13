import subprocess

def run_psql(query):
    cmd = [
        "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57",
        f"docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"{query}\""
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return res.stdout.decode('utf-8', errors='ignore')

print("shopping_livre_recolha count:")
print(run_psql("SELECT count(*) FROM shopping_livre_recolha;"))

print("artigos_criados_app count:")
print(run_psql("SELECT count(*) FROM artigos_criados_app;"))
