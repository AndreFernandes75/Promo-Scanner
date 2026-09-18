import subprocess
cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"SELECT COUNT(*) FROM artigos_concorrencia; SELECT COUNT(*) FROM artigos_ean;\""
]
res = subprocess.run(cmd, capture_output=True, text=True)
print("Counts:", res.stdout)
