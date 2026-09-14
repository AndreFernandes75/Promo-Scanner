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

    try:
        password = input("Enter PostgreSQL Password [default: PromoScan_Pass_2026_Secure]: ").strip()
    except EOFError:
        password = ""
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
        
        # Remove semana from lojas_insignias
        cursor.execute("DELETE FROM lojas_insignias;")
        cursor.execute("ALTER TABLE lojas_insignias DROP CONSTRAINT IF EXISTS unique_loja_insignia;")
        cursor.execute("ALTER TABLE lojas_insignias DROP COLUMN IF EXISTS semana;")
        cursor.execute("ALTER TABLE lojas_insignias ADD CONSTRAINT unique_loja_insignia UNIQUE (insignia, loja);")

        # Remove semana from artigos_concorrencia
        cursor.execute("DELETE FROM artigos_concorrencia;")
        cursor.execute("ALTER TABLE artigos_concorrencia DROP CONSTRAINT IF EXISTS unique_artigo_concorrente;")
        cursor.execute("ALTER TABLE artigos_concorrencia DROP COLUMN IF EXISTS semana;")
        cursor.execute("ALTER TABLE artigos_concorrencia ADD CONSTRAINT unique_artigo_concorrente UNIQUE (insignia, codigo_artigo);")

        # Add columns to cabaz_recolha
        cursor.execute("ALTER TABLE cabaz_recolha ADD COLUMN IF NOT EXISTS peso_variavel BOOLEAN DEFAULT FALSE;")
        cursor.execute("ALTER TABLE cabaz_recolha ADD COLUMN IF NOT EXISTS cabaz_semanal_id BIGINT;")
        conn.commit()

        # Delete old basket records
        print("Cleaning up old weekly basket entries...")
        cursor.execute("DELETE FROM cabaz_semanal;")
        conn.commit();

        weeks = ["2026-W27"]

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
        
        # Seed user 'goncalo' with password '123'
        goncalo_username = "goncalo"
        goncalo_email = "goncalo@promoscanner.com"
        goncalo_pwd_hash = "$2b$10$Lu7lcajTtv5F8cBY4WFY1.0yfXe0.8/uZHsSzuDjc3zyQV66PmeNi"
        
        cursor.execute("SELECT id FROM users WHERE username = %s OR email = %s", (goncalo_username, goncalo_email))
        existing_goncalo = cursor.fetchone()
        if not existing_goncalo:
            cursor.execute("""
                INSERT INTO users (username, email, password, role)
                VALUES (%s, %s, %s, 'SHOPPER')
            """, (goncalo_username, goncalo_email, goncalo_pwd_hash))
            print(f"Created user: {goncalo_username} ({goncalo_email})")
        else:
            cursor.execute("""
                UPDATE users SET password = %s WHERE username = %s
            """, (goncalo_pwd_hash, goncalo_username))
            print(f"Updated password for user: {goncalo_username}")
            
        conn.commit()

        # 3. Seed Lojas / Insignias (Ignoring week ID completely)
        print("\n--- Seeding Lojas & Insígnias ---")
        cursor.execute("DELETE FROM lojas_insignias;")
        
        stores_records = []
        for idx, row in df_lojas.iterrows():
            insignia_desc = clean_str(row.get("Descrição da Insígnia"))
            loja_desc = clean_str(row.get("Descrição da Loja"))
            if not insignia_desc or not loja_desc:
                continue
            
            # Format to Title Case nicely
            insignia = insignia_desc.title()
            loja = loja_desc.title()
            
            stores_records.append((insignia, loja))

        insert_stores_query = "INSERT INTO lojas_insignias (insignia, loja) VALUES %s ON CONFLICT DO NOTHING"
        execute_values(cursor, insert_stores_query, stores_records)
        print(f"Seeded {len(stores_records)} stores.")
        conn.commit()

        # 4. Seed Cabaz Semanal template (Only for W27)
        print("\n--- Seeding Cabaz Semanal Templates (W27) ---")
        cursor.execute("DELETE FROM cabaz_semanal WHERE semana IN %s", (tuple(weeks),))
        conn.commit()

        # Map headers dynamically to avoid encoding mismatch bugs
        num_cabaz_col = None
        desc_cabaz_col = None
        cod_artigo_col = None
        
        for col in df_cabaz.columns:
            col_lower = str(col).strip().lower()
            if "numero" in col_lower and "cabaz" in col_lower:
                num_cabaz_col = col
            elif "descri" in col_lower and "cabaz" in col_lower:
                desc_cabaz_col = col
            elif "cod" in col_lower and "artigo" in col_lower:
                cod_artigo_col = col

        # Rest of columns
        headers = [str(c).strip().lower() for c in df_cabaz.columns]
        def find_col(keyword_list):
            for i, h in enumerate(headers):
                if any(kw in h for kw in keyword_list):
                    return df_cabaz.columns[i]
            return None
        umv_col = find_col(["umv"])
        cod_area_col = find_col(["codigo area", "cod area"])
        desc_area_col = find_col(["descricao area", "desc area"])
        cod_div_col = find_col(["codigo divisao", "cod divisao"])
        desc_div_col = find_col(["descricao divisao", "desc divisao"])
        cod_fam_col = find_col(["codigo familia", "cod familia"])
        desc_fam_col = find_col(["descricao familia", "desc familia"])
        cod_cat_col = find_col(["codigo categoria", "cod categoria"])
        desc_cat_col = find_col(["descricao categoria", "desc categoria"])
        cod_subcat_col = find_col(["codigo sub categoria", "cod subcat"])
        desc_subcat_col = find_col(["descricao sub categoria", "desc subcat"])
        desc_artigo_col = find_col(["descricao artigo", "desc artigo"])
        tipo_marca_col = find_col(["tipo marca"])
        mgr_col = find_col(["nome category manager", "category manager"])
        director_col = find_col(["nome category manager senior", "senior manager"])

        cabaz_records = []
        for week in weeks:
            for idx, row in df_cabaz.iterrows():
                numero_cabaz = clean_str(row.get(num_cabaz_col))
                descricao_cabaz = clean_str(row.get(desc_cabaz_col))
                codigo_artigo = clean_artigo_code(row.get(cod_artigo_col))
                
                if not codigo_artigo or not numero_cabaz:
                    continue

                umv = clean_str(row.get(umv_col))
                codigo_area = clean_int(row.get(cod_area_col))
                descricao_area = clean_str(row.get(desc_area_col))
                codigo_divisao = clean_int(row.get(cod_div_col))
                descricao_divisao = clean_str(row.get(desc_div_col))
                codigo_familia = clean_int(row.get(cod_fam_col))
                descricao_familia = clean_str(row.get(desc_fam_col))
                codigo_categoria = clean_int(row.get(cod_cat_col))
                descricao_categoria = clean_str(row.get(desc_cat_col))
                codigo_sub_categoria = clean_int(row.get(cod_subcat_col))
                descricao_sub_categoria = clean_str(row.get(desc_subcat_col))
                descricao_artigo = clean_str(row.get(desc_artigo_col))
                tipo_marca = clean_str(row.get(tipo_marca_col))
                nome_category_manager = clean_str(row.get(mgr_col))
                nome_director = clean_str(row.get(director_col))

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

        # 5. Seed competitor articles reference
        print("\n--- Seeding Competitor Articles Reference ---")
        downloads_folder = r"C:\Users\gonca\Downloads"
        if not os.path.exists(downloads_folder):
            downloads_folder = os.path.join(os.path.dirname(os.path.abspath(__file__)), "db")
        
        import glob
        import re
        xlsx_pattern = os.path.join(downloads_folder, "W* 2026 Dados Shopping.xlsx")
        found_files = glob.glob(xlsx_pattern)
        
        files = {}
        for fp in found_files:
            basename = os.path.basename(fp)
            m = re.search(r'W(\d+)', basename)
            if m:
                week_num = m.group(1)
                files[f"2026-W{week_num}"] = fp
        
        if not files:
            files = {
                "2026-W23": os.path.join(downloads_folder, "W23 2026 Dados Shopping.xlsx"),
                "2026-W24": os.path.join(downloads_folder, "W24 2026 Dados Shopping.xlsx"),
                "2026-W25": os.path.join(downloads_folder, "W25 2026 Dados Shopping.xlsx"),
                "2026-W28": os.path.join(downloads_folder, "W28 2026 Dados Shopping.xlsx")
            }

        # Clear existing competitor article references
        cursor.execute("DELETE FROM artigos_concorrencia;")

        comp_records = []
        for comp_week, filepath in files.items():
            if not os.path.exists(filepath):
                print(f"Warning: Competitor reference file not found at: {filepath}")
                continue
            
            print(f"Reading competitor data from {filepath}...")
            try:
                # The headers are on Row 1 (header=1)
                df_comp = pd.read_excel(filepath, sheet_name='LISTA DETALHADA LEVANTAMENTOS', header=1)
                
                # Map headers dynamically
                comp_headers = [str(c).strip().lower() for c in df_comp.columns]
                def find_comp_col(keyword_list):
                    for i, h in enumerate(comp_headers):
                        if any(kw in h for kw in keyword_list):
                            return df_comp.columns[i]
                    return None

                insignia_col = find_comp_col(["insignia", "insígnia"])
                cod_artigo_col = find_comp_col(["cod. artigo", "codigo artigo", "cod artigo"])
                desc_conc_col = find_comp_col(["desc artigo concorrente", "concorrente"])
                umv_col = find_comp_col(["umv"])

                for idx, row in df_comp.iterrows():
                    insignia_val = clean_str(row.get(insignia_col))
                    codigo_artigo = clean_artigo_code(row.get(cod_artigo_col))
                    desc_concorrente = clean_str(row.get(desc_conc_col))
                    umv_val = clean_str(row.get(umv_col)) or "UN"

                    if not codigo_artigo or not insignia_val or not desc_concorrente:
                        continue

                    # Format insignia to Title Case
                    insignia = insignia_val.title()

                    # Parse competitor's liquid quantity from desc_concorrente
                    quantidade_liquida = None
                    if umv_val == "KG":
                        quantidade_liquida = "1"
                    elif desc_concorrente:
                        import re
                        match = re.search(r'(\d+(?:[.,]\d+)?)\s*(CL|L|G|KG|ML|GR|UN)\b', desc_concorrente, re.IGNORECASE)
                        if match:
                            quantidade_liquida = f"{match.group(1).replace(',', '.')}{match.group(2).upper()}"

                    comp_records.append((insignia, codigo_artigo, desc_concorrente, quantidade_liquida))
            except Exception as e:
                print(f"Error parsing competitor file {filepath}: {e}")

        if comp_records:
            # Deduplicate competitor records
            seen_comp = set()
            unique_comp = []
            for r in comp_records:
                key = (r[0], r[1]) # (insignia, codigo_artigo)
                if key not in seen_comp:
                    seen_comp.add(key)
                    unique_comp.append(r)

            insert_comp_query = """
            INSERT INTO artigos_concorrencia (
                insignia, codigo_artigo, descricao_artigo_concorrente, quantidade_liquida
            ) VALUES %s ON CONFLICT (insignia, codigo_artigo) DO NOTHING
            """
            execute_values(cursor, insert_comp_query, unique_comp)
            print(f"Seeded {len(unique_comp)} competitor articles reference entries.")
            conn.commit()

        # 6. Seed EAN mapping table
        print("\n--- Seeding EAN Mapping Table ---")
        ean_candidates = [
            os.path.join(os.path.dirname(os.path.abspath(__file__)), "cabazes", "EANs_CNT.xlsx"),
            os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cabazes", "EANs_CNT.xlsx"),
            os.path.join(folder, "EANs_CNT.xlsx"),
            os.path.join(folder, "..", "cabazes", "EANs_CNT.xlsx")
        ]
        ean_file = None
        for candidate in ean_candidates:
            if os.path.exists(candidate):
                ean_file = candidate
                break

        if ean_file:
            print(f"Reading EAN mapping from {ean_file}...")
            try:
                cursor.execute("""
                CREATE TABLE IF NOT EXISTS artigos_ean (
                    id SERIAL PRIMARY KEY,
                    codigo_artigo VARCHAR(50) NOT NULL,
                    ean VARCHAR(100) NOT NULL,
                    insignia VARCHAR(100) NOT NULL,
                    CONSTRAINT unique_artigo_ean_insignia UNIQUE (codigo_artigo, ean, insignia)
                );
                CREATE INDEX IF NOT EXISTS idx_artigos_ean_lookup ON artigos_ean (ean, insignia);
                CREATE INDEX IF NOT EXISTS idx_artigos_ean_artigo ON artigos_ean (codigo_artigo);
                """)
                conn.commit()

                # Clear table
                cursor.execute("DELETE FROM artigos_ean;")
                conn.commit()

                df_ean = pd.read_excel(ean_file, sheet_name=0)
                ean_headers = [str(c).strip().lower() for c in df_ean.columns]
                def find_ean_col(keyword_list):
                    for i, h in enumerate(ean_headers):
                        if any(kw in h for kw in keyword_list):
                            return df_ean.columns[i]
                    return None

                artigo_col = find_ean_col(["artigo"])
                ean_col = find_ean_col(["ean"])
                insignia_col = find_ean_col(["insignia", "insígnia"])

                ean_records = []
                for idx, row in df_ean.iterrows():
                    artigo_code = clean_artigo_code(row.get(artigo_col))
                    ean_code = clean_artigo_code(row.get(ean_col))
                    insignia_val = clean_str(row.get(insignia_col))

                    if not artigo_code or not ean_code or not insignia_val:
                        continue

                    insignia = insignia_val.title()
                    ean_records.append((artigo_code, ean_code, insignia))

                if ean_records:
                    seen_ean = set()
                    unique_ean = []
                    for r in ean_records:
                        key = (r[0], r[1], r[2])
                        if key not in seen_ean:
                            seen_ean.add(key)
                            unique_ean.append(r)

                    insert_ean_query = """
                    INSERT INTO artigos_ean (
                        codigo_artigo, ean, insignia
                    ) VALUES %s ON CONFLICT (codigo_artigo, ean, insignia) DO NOTHING
                    """
                    execute_values(cursor, insert_ean_query, unique_ean)
                    print(f"Seeded {len(unique_ean)} EAN mapping entries.")
                    conn.commit()
            except Exception as e:
                print(f"Error seeding EAN mapping: {e}")
        else:
            print("Warning: EANs_CNT.xlsx file not found.")
        
        print("\nAll database seeding completed successfully!")

    except Exception as e:
        print(f"Database transaction failed: {e}")
        conn.rollback()
    finally:
        cursor.close()
        conn.close()

if __name__ == "__main__":
    main()
