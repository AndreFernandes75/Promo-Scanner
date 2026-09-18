import subprocess

cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"SELECT * FROM artigos_ean WHERE ean LIKE '%5600380896917%' OR codigo_artigo LIKE '%5600380896917%';\""
]
res = subprocess.run(cmd, capture_output=True, text=True)
print("ArtigosEan STDOUT:", res.stdout)
print("ArtigosEan STDERR:", res.stderr)

cmd2 = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"SELECT * FROM cabaz_recolha WHERE codigo_artigo LIKE '%5600380896917%' OR descricao_artigo LIKE '%Prozis%' LIMIT 5;\""
]
res2 = subprocess.run(cmd2, capture_output=True, text=True)
print("Cabaz STDOUT2:", res2.stdout)
print("Cabaz STDERR2:", res2.stderr)

cmd3 = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"SELECT * FROM artigos_ean WHERE codigo_artigo LIKE '%5600380896917%' OR ean LIKE '%5600380896917%' LIMIT 5;\""
]
res3 = subprocess.run(cmd3, capture_output=True, text=True)
print("EAN STDOUT3:", res3.stdout)
print("EAN STDERR3:", res3.stderr)
