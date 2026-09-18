import subprocess

cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "curl -s \"http://localhost:8080/api/cabaz/search?semana=2026-W27&insignia=Continente&loja=LojaTeste&codigoArtigo=991275\" -H \"Authorization: Bearer MISSING\""
]
res = subprocess.run(cmd, capture_output=True, text=True)
print("Search Response:", res.stdout)
