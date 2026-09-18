import subprocess
cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "curl -v http://localhost:8080/api/cabaz/ean/5600380896917"
]
res = subprocess.run(cmd, capture_output=True, text=True)
print("API Response:", res.stdout)
print("Stderr:", res.stderr)
