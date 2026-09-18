import subprocess

cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "cat /home/app/backend/src/main/java/com/promoscanner/controller/CabazSemanalController.java | head -n 30"
]

res = subprocess.run(cmd, capture_output=True, text=True)
print(res.stdout)
