import psycopg2

db_params = {
    "host": "127.0.0.1",
    "port": 5433,
    "database": "pingodoce",
    "user": "postgres",
    "password": "PromoScan_Pass_2026_Secure"
}

try:
    conn = psycopg2.connect(**db_params)
    cursor = conn.cursor()
    cursor.execute("SELECT DISTINCT descricao_divisao FROM cabaz_semanal;")
    rows = cursor.fetchall()
    print("Found divisions:")
    for r in rows:
        print(f" - {r[0]}")
    cursor.close()
    conn.close()
except Exception as e:
    print(f"Error querying: {e}")
