import psycopg2
import json

db_params = {
    "host": "127.0.0.1",
    "port": 5432,
    "database": "pingodoce",
    "user": "postgres"
}

def main():
    print("Iniciando atualização do histórico...")
    try:
        conn = psycopg2.connect(**db_params)
        cursor = conn.cursor()
        
        # Obter os recolhas
        cursor.execute("SELECT semana, loja_insignia_id, codigo_artigo, preco_regular, preco_promocao, cabaz_semanal_id FROM cabaz_recolha WHERE preco_regular IS NOT NULL")
        recolhas = cursor.fetchall()
        
        # Para saber qual é a insignia, precisamos fazer JOIN com lojas_insignias
        cursor.execute("SELECT id, insignia FROM lojas_insignias")
        lojas = {r[0]: r[1] for r in cursor.fetchall()}
        
        # Processar cada recolha
        updated_count = 0
        for r in recolhas:
            semana, loja_id, cod_artigo, preco_reg, preco_promo, _ = r
            insignia = lojas.get(loja_id)
            if not insignia: continue
            
            # Buscar histórico existente
            cursor.execute("SELECT historico_reg, historico_promo FROM precos_historicos_base WHERE codigo_artigo = %s AND LOWER(TRIM(insignia)) = LOWER(TRIM(%s))", (cod_artigo, insignia))
            row = cursor.fetchone()
            
            if row:
                hist_reg = json.loads(row[0]) if row[0] else []
                hist_promo = json.loads(row[1]) if row[1] else []
                
                changed = False
                # Adicionar se for diferente do último
                if preco_reg is not None and preco_reg > 0:
                    if len(hist_reg) == 0 or hist_reg[0] != float(preco_reg):
                        hist_reg.insert(0, float(preco_reg))
                        changed = True
                if preco_promo is not None and preco_promo > 0:
                    if len(hist_promo) == 0 or hist_promo[0] != float(preco_promo):
                        hist_promo.insert(0, float(preco_promo))
                        changed = True
                
                if changed:
                    hist_reg = hist_reg[:7]
                    hist_promo = hist_promo[:7]
                    
                    cursor.execute("UPDATE precos_historicos_base SET historico_reg = %s, historico_promo = %s WHERE codigo_artigo = %s AND LOWER(TRIM(insignia)) = LOWER(TRIM(%s))", 
                                   (json.dumps(hist_reg), json.dumps(hist_promo), cod_artigo, insignia))
                    updated_count += 1
            else:
                # Se não existir histórico, criar? Opcional
                pass
                
        conn.commit()
        print(f"Atualizados {updated_count} históricos.")
        
    except Exception as e:
        print(f"Erro: {e}")
        conn.rollback()
    finally:
        if 'cursor' in locals(): cursor.close()
        if 'conn' in locals(): conn.close()

if __name__ == "__main__":
    main()
