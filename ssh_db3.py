import subprocess

cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"\\d cabaz_recolha\""
]
res = subprocess.run(cmd, capture_output=True, text=True)
print("Cabaz STDOUT:", res.stdout)
