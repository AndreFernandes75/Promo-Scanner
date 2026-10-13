import subprocess
sql = "INSERT INTO users (username, password, email, role) VALUES ('shopper', '$2a$10$2vhbCodk5BnFPYlGyOy/buepXef8EtBCDwEcTjzAaDZFv6qBGNCN2', 'shopper@promoscanner.pt', 'Shopper') ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password;"
cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    f"docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"{sql}\""
]
res = subprocess.run(cmd, capture_output=True, text=True)
print(res.stdout, res.stderr)
