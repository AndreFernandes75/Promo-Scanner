import json
import subprocess
import os

with open(r"C:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\scratch\final_mapping.json", "r", encoding="utf-8") as f:
    mapping = json.load(f)

print(f"Total articles to update: {len(mapping)}")

sql_lines = []
sql_lines.append("BEGIN;")
sql_lines.append("CREATE TEMP TABLE temp_marca_update (codigo_artigo VARCHAR(50), tipo_marca VARCHAR(100)) ON COMMIT DROP;")
sql_lines.append("INSERT INTO temp_marca_update (codigo_artigo, tipo_marca) VALUES")

values_entries = []
for code, marca in mapping.items():
    # escape single quotes
    code_esc = code.replace("'", "''")
    marca_esc = marca.replace("'", "''")
    values_entries.append(f"('{code_esc}', '{marca_esc}')")

sql_lines.append(",\n".join(values_entries) + ";")

sql_lines.append("""
-- Update cabaz_semanal
WITH updated_cs AS (
    UPDATE cabaz_semanal cs
    SET tipo_marca = t.tipo_marca
    FROM temp_marca_update t
    WHERE cs.codigo_artigo = t.codigo_artigo
      AND (cs.tipo_marca IS DISTINCT FROM t.tipo_marca)
    RETURNING cs.id
)
SELECT count(*) as cabaz_semanal_updated FROM updated_cs;

-- Update cabaz_recolha
WITH updated_cr AS (
    UPDATE cabaz_recolha cr
    SET tipo_marca = t.tipo_marca
    FROM temp_marca_update t
    WHERE cr.codigo_artigo = t.codigo_artigo
      AND (cr.tipo_marca IS DISTINCT FROM t.tipo_marca)
    RETURNING cr.id
)
SELECT count(*) as cabaz_recolha_updated FROM updated_cr;
""")

sql_lines.append("COMMIT;")

sql_content = "\n".join(sql_lines)
sql_file = r"C:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\scratch\execute_update_marca.sql"
with open(sql_file, "w", encoding="utf-8") as f:
    f.write(sql_content)

print(f"Saved SQL script to {sql_file}. Size: {len(sql_content)} bytes.")

# Upload to server
print("Uploading SQL file to server...")
scp_proc = subprocess.run([
    "scp", "-o", "StrictHostKeyChecking=no", sql_file, "root@165.227.173.57:/tmp/execute_update_marca.sql"
], capture_output=True, text=True)
if scp_proc.returncode != 0:
    print("SCP Error:", scp_proc.stderr)
    exit(1)
print("SCP success.")

# Execute SQL file inside docker postgres
print("Executing SQL in postgres_pingodoce...")
run_cmd = "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -f /tmp/execute_update_marca.sql"
ssh_proc = subprocess.run([
    "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57", run_cmd
], capture_output=True, text=True)

print("EXEC STDOUT:\n", ssh_proc.stdout)
if ssh_proc.returncode != 0:
    print("EXEC STDERR:\n", ssh_proc.stderr)
