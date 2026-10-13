import subprocess

run_cmd = "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce < /tmp/execute_update_marca.sql"
ssh_proc = subprocess.run([
    "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57", run_cmd
], capture_output=True, text=True)

print("EXEC STDOUT:\n", ssh_proc.stdout)
if ssh_proc.returncode != 0:
    print("EXEC STDERR:\n", ssh_proc.stderr)
