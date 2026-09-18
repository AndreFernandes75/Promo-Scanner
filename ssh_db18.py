import subprocess

cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "curl -s -w \"\\nHTTP:%{http_code}\" \"http://localhost:8080/api/cabaz/offline-dictionary\""
]

res = subprocess.run(cmd, capture_output=True, text=True)
print(res.stdout)
