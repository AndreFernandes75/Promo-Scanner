import subprocess

cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"SELECT id, codigo_artigo, descricao_artigo, semana FROM cabaz_semanal WHERE codigo_artigo = '991275' LIMIT 5;\""
]
res = subprocess.run(cmd, capture_output=True, text=True)
print("CabazSemanal:", res.stdout)
