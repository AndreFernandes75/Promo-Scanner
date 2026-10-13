import subprocess

def run_psql(query):
    cmd = [
        "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57",
        f"docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"{query}\""
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return res.stdout.decode('utf-8', errors='ignore')

q = "SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND column_name ILIKE '%marca%' ORDER BY table_name, column_name;"
print(run_psql(q))
