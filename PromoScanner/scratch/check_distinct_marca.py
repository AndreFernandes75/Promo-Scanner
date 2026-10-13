import subprocess

def run_psql(query):
    cmd = [
        "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57",
        f"docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"{query}\""
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return res.stdout.decode('utf-8', errors='ignore')

print("=== cabaz_semanal distinct tipo_marca ===")
print(run_psql("SELECT tipo_marca, count(*) FROM cabaz_semanal GROUP BY tipo_marca ORDER BY count(*) DESC;"))

print("=== cabaz_recolha distinct tipo_marca ===")
print(run_psql("SELECT tipo_marca, count(*) FROM cabaz_recolha GROUP BY tipo_marca ORDER BY count(*) DESC;"))
