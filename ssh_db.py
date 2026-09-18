import subprocess

cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"SELECT id, ean, codigo_artigo, descricao_artigo, nao_encontrado FROM artigos_ean WHERE ean LIKE '%5600380896917%' OR codigo_artigo LIKE '%5600380896917%';\""
]

res = subprocess.run(cmd, capture_output=True, text=True)
print("STDOUT:", res.stdout)
print("STDERR:", res.stderr)

cmd2 = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"SELECT id, ean, codigo_artigo, descricao_artigo FROM cabaz_recolha WHERE ean LIKE '%5600380896917%' OR codigo_artigo LIKE '%5600380896917%';\""
]

res2 = subprocess.run(cmd2, capture_output=True, text=True)
print("STDOUT2:", res2.stdout)
print("STDERR2:", res2.stderr)
