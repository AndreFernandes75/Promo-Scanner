import subprocess
cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"\\d artigos_concorrencia\""
]
res = subprocess.run(cmd, capture_output=True, text=True)
print("ArtigosConcorrencia:", res.stdout)
