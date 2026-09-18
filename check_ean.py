import sqlite3

db_path = r'C:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\backend\promo_scanner.db'
conn = sqlite3.connect(db_path)
c = conn.cursor()

c.execute("SELECT name FROM sqlite_master WHERE type='table';")
print("Tables:", c.fetchall())

try:
    c.execute("SELECT * FROM cabaz_recolha WHERE ean = '5600380896917' OR codigo_artigo = '5600380896917'")
    print("Cabaz:", c.fetchall())
except Exception as e:
    print(e)
    
try:
    c.execute("SELECT * FROM artigos_ean WHERE ean = '5600380896917' OR codigo_artigo = '5600380896917'")
    print("ArtigosEan:", c.fetchall())
except Exception as e:
    print(e)
