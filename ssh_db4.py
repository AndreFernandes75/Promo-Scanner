import subprocess

cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"SELECT * FROM artigo_concorrencia WHERE codigo_artigo = '991275';\""
]
res = subprocess.run(cmd, capture_output=True, text=True)
print("ArtigoConcorrencia STDOUT:", res.stdout)
