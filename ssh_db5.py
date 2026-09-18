import subprocess
cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"SELECT * FROM artigo_concorrencia WHERE ean LIKE '%5600380896917%' OR descricao_artigo LIKE '%Prozis%' LIMIT 5;\""
]
res = subprocess.run(cmd, capture_output=True, text=True)
print("ArtigoConcorrencia 2 STDOUT:", res.stdout)
print(res.stderr)
