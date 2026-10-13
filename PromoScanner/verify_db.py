import psycopg2

conn = psycopg2.connect(host="127.0.0.1", port=5433, database="pingodoce", user="postgres", password="PromoScan_Pass_2026_Secure")
cursor = conn.cursor()

cursor.execute("SELECT codigo_artigo, insignia, historico_reg, historico_promo FROM precos_historicos_base WHERE codigo_artigo='651101'")
rows = cursor.fetchall()
print(f"Precos Historicos Base for 651101: {rows}")

cursor.execute("SELECT codigo_artigo, descricao_artigo, insignia, loja FROM cabaz_semanal WHERE codigo_artigo='651101' LIMIT 5")
rows = cursor.fetchall()
print(f"Cabaz Semanal for 651101: {rows}")
