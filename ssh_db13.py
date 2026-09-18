import subprocess

cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"SELECT semana, numero_cabaz, count(*) FROM cabaz_semanal WHERE codigo_artigo = '991275' GROUP BY semana, numero_cabaz;\""
]
res = subprocess.run(cmd, capture_output=True, text=True)
print("Semanas:", res.stdout)
