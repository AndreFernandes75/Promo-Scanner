import subprocess
cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"SELECT id, codigo_artigo, descricao_artigo, ean FROM artigos_concorrencia WHERE ean LIKE '%5600380896917%' OR codigo_artigo = '991275' OR descricao_artigo LIKE '%Prozis%';\""
]
res = subprocess.run(cmd, capture_output=True, text=True)
print("ArtigosConcorrencia:", res.stdout)
print(res.stderr)
