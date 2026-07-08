import os
import glob
import sys
import pandas as pd
import psycopg2
from psycopg2.extras import execute_values

db_params_5433 = {
    "host": "127.0.0.1",
    "port": 5433,
    "database": "pingodoce",
    "user": "postgres"
}

db_params_5432 = {
    "host": "127.0.0.1",
    "port": 5432,
    "database": "pingodoce",
    "user": "postgres"
}

def clean_val(val):
    if pd.isna(val) or val is None:
        return None
    if isinstance(val, float) and val.is_integer():
        return int(val)
    if isinstance(val, str):
        val = val.strip()
        if val == "" or val.lower() == "nan" or val.lower() == "none":
            return None
    return val

def clean_int(val):
    cleaned = clean_val(val)
    if cleaned is None:
        return None
    try:
        return int(cleaned)
    except:
        return None

def clean_str(val):
    cleaned = clean_val(val)
    if cleaned is None:
        return None
    import re
    s = str(cleaned)
    s = re.sub(r'^[\s\xa0\u200b\uFEFF]+|[\s\xa0\u200b\uFEFF]+$', '', s)
    return s

def clean_artigo_code(val):
    cleaned = clean_val(val)
    if cleaned is None:
        return None
    if isinstance(cleaned, float):
        cleaned = int(cleaned)
    return str(cleaned).strip()

def main():
    folder = r"C:\Users\gonca\Downloads\DPD"
    if not os.path.exists(folder):
        folder = os.path.join(os.path.dirname(os.path.abspath(__file__)), "db")

    cabaz_file = os.path.join(folder, "Cabaz de Shopping_central_20260703.xlsx")
    lojas_file = os.path.join(folder, "Lojas & Shoppers 2026.xlsx")

    if not os.path.exists(cabaz_file) or not os.path.exists(lojas_file):
        print(f"Error: Required excel files not found in {folder}.")
        sys.exit(1)

    print(f"Reading basket template from {cabaz_file}...")
    df_cabaz = pd.read_excel(cabaz_file, sheet_name=0, header=1)
    
    print(f"Reading store list and shoppers from {lojas_file}...")
    df_lojas = pd.read_excel(lojas_file, sheet_name="LOJAS")
    df_shoppers = pd.read_excel(lojas_file, sheet_name="SHOPPERS")

    password = input("Enter PostgreSQL Password [default: PromoScan_Pass_2026_Secure]: ").strip()
    if not password:
        password = "PromoScan_Pass_2026_Secure"

    conn = None
    # Try port 5433 first
    try:
        db_params_5433["password"] = password
        conn = psycopg2.connect(**db_params_5433)
        print("Connected successfully on port 5433!")
    except Exception as e5433:
        print(f"Connection on port 5433 failed: {e5433}")
        try:
            db_params_5432["password"] = password
            conn = psycopg2.connect(**db_params_5432)
            print("Connected successfully on port 5432!")
        except Exception as e5432:
            print(f"Connection on port 5432 failed: {e5432}")
            # Try fallback password 'postgres' on 5432
            try:
                db_params_5432["password"] = "postgres"
                conn = psycopg2.connect(**db_params_5432)
                print("Connected successfully on port 5432 with default password 'postgres'!")
            except Exception as e_fallback:
                print("All connection attempts failed.")
                sys.exit(1)

    cursor = conn.cursor()

    try:
        # 1. Update/Migrate Schemas
        print("Migrating schemas...")
        cursor.execute("ALTER TABLE cabaz_semanal ADD COLUMN IF NOT EXISTS numero_cabaz VARCHAR(50);")
        cursor.execute("ALTER TABLE cabaz_semanal ADD COLUMN IF NOT EXISTS descricao_cabaz VARCHAR(255);")
        cursor.execute("ALTER TABLE cabaz_semanal DROP CONSTRAINT IF EXISTS unique_cabaz_artigo;")
        cursor.execute("ALTER TABLE cabaz_semanal ADD CONSTRAINT unique_cabaz_artigo UNIQUE (semana, codigo_artigo, numero_cabaz);")
        conn.commit()

        weeks = ["2026-W25", "2026-W26", "2026-W27", "2026-W28"]

        # 2. Seed Shoppers / Users
        print("\n--- Seeding Shoppers ---")
        # Bcrypt hash for password "123456"
        default_pwd_hash = "$2a$10$8.UnVuG9HHgffUDAlk8GP.3nSXZiY/V1./gV2F3aIEO468F6gTCLm"
        for idx, row in df_shoppers.iterrows():
            name = clean_str(row.get("Nome do Shopper"))
            email = clean_str(row.get("e-mail"))
            if not email or not name:
                continue
            
            # Username is email prefix
            username = email.split("@")[0].lower()
            
            # Check if user exists
            cursor.execute("SELECT id FROM users WHERE email = %s OR username = %s", (email, username))
            existing = cursor.fetchone()
            if not existing:
                cursor.execute("""
                    INSERT INTO users (username, email, password, role)
                    VALUES (%s, %s, %s, 'SHOPPER')
                """, (username, email, default_pwd_hash))
                print(f"Created user: {username} ({email})")
            else:
                print(f"User already exists: {username} ({email})")
        conn.commit()

        # 3. Seed Lojas / Insignias
        print("\n--- Seeding Lojas & Insígnias ---")
        # Delete old stores for target weeks to prevent duplicates
        cursor.execute("DELETE FROM lojas_insignias WHERE semana IN %s", (tuple(weeks),))
        
        stores_records = []
        for week in weeks:
            for idx, row in df_lojas.iterrows():
                insignia_desc = clean_str(row.get("Descrição da Insígnia"))
                loja_desc = clean_str(row.get("Descrição da Loja"))
                if not insignia_desc or not loja_desc:
                    continue
                
                # Format to Title Case nicely
                insignia = insignia_desc.title()
                loja = loja_desc.title()
                
                stores_records.append((week, insignia, loja))

        insert_stores_query = "INSERT INTO lojas_insignias (semana, insignia, loja) VALUES %s ON CONFLICT DO NOTHING"
        execute_values(cursor, insert_stores_query, stores_records)
        print(f"Seeded {len(stores_records)} store entries for weeks {weeks}.")
        conn.commit()

        # 4. Seed Cabaz Semanal template
        print("\n--- Seeding Cabaz Semanal Templates ---")
        cursor.execute("DELETE FROM cabaz_semanal WHERE semana IN %s", (tuple(weeks),))
        conn.commit()

        cabaz_records = []
        for week in weeks:
            for idx, row in df_cabaz.iterrows():
                numero_cabaz = clean_str(row.get("Numero de Cabaz"))
                descricao_cabaz = clean_str(row.get("Descriço Cabaz"))
                codigo_artigo = clean_artigo_code(row.get("Cod. Artigo"))
                
                if not codigo_artigo or not numero_cabaz:
                    continue

                umv = clean_str(row.get("UMV"))
                codigo_area = clean_int(row.get("Codigo Area"))
                descricao_area = clean_str(row.get("Descricao Area"))
                codigo_divisao = clean_int(row.get("Codigo Divisao"))
                descricao_divisao = clean_str(row.get("Descricao Divisao"))
                codigo_familia = clean_int(row.get("Codigo Familia"))
                descricao_familia = clean_str(row.get("Descricao Familia"))
                codigo_categoria = clean_int(row.get("Codigo Categoria"))
                descricao_categoria = clean_str(row.get("Descricao Categoria"))
                codigo_sub_categoria = clean_int(row.get("Codigo Sub Categoria"))
                descricao_sub_categoria = clean_str(row.get("Descricao Sub Categoria"))
                descricao_artigo = clean_str(row.get("Descricao Artigo"))
                tipo_marca = clean_str(row.get("Tipo Marca"))
                nome_category_manager = clean_str(row.get("Nome Category Manager"))
                nome_director = clean_str(row.get("Nome Category Manager Senior"))

                # Hardcode initial store properties for templates (required by schema)
                loja = "Geral"
                insignia = "Pingo Doce"
                quantidade_liquida = "1 UN"

                cabaz_records.append((
                    week, codigo_artigo, descricao_artigo, umv, tipo_marca,
                    nome_director, nome_category_manager, codigo_area, descricao_area,
                    codigo_divisao, descricao_divisao, codigo_familia, descricao_familia,
                    codigo_categoria, descricao_categoria, codigo_sub_categoria,
                    descricao_sub_categoria, quantidade_liquida, numero_cabaz, descricao_cabaz
                ))

        insert_cabaz_query = """
        INSERT INTO cabaz_semanal (
            semana, codigo_artigo, descricao_artigo, umv, tipo_marca,
            nome_director, nome_category_manager, codigo_area, descricao_area,
            codigo_divisao, descricao_divisao, codigo_familia, descricao_familia,
            codigo_categoria, descricao_categoria, codigo_sub_categoria,
            descricao_sub_categoria, quantidade_liquida, numero_cabaz, descricao_cabaz
        ) VALUES %s ON CONFLICT (semana, codigo_artigo, numero_cabaz) DO NOTHING
        """
        execute_values(cursor, insert_cabaz_query, cabaz_records)
        print(f"Seeded {len(cabaz_records)} template entries for weeks {weeks}.")
        
        conn.commit()
        print("\nAll database seeding completed successfully!")

    except Exception as e:
        print(f"Database transaction failed: {e}")
        conn.rollback()
    finally:
        cursor.close()
        conn.close()

if __name__ == "__main__":
    main()
