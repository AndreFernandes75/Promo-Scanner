import os
import glob
import sys
import pandas as pd
import psycopg2
from psycopg2.extras import execute_values

db_params = {
    "host": "127.0.0.1",
    "port": 5433,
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

def seed_file(excel_path, cursor):
    print(f"Reading excel sheet from {excel_path}...")
    try:
        df = pd.read_excel(excel_path, sheet_name='LISTA DETALHADA LEVANTAMENTOS', header=1)
    except Exception as e:
        print(f"Error reading Excel sheet: {e}")
        return

    print(f"Loaded {len(df)} rows. Mapping columns...")
    
    # Map headers dynamically
    headers = [str(c).strip().lower() for c in df.columns]
    
    def find_col(keyword):
        for i, h in enumerate(headers):
            if keyword in h:
                return df.columns[i]
        return None

    semana_col = find_col("semana")
    loja_col = find_col("loja")
    insignia_col = find_col("insignia") or find_col("insig")
    director_col = find_col("director")
    manager_col = find_col("manager")
    
    area_cod_col = None
    area_desc_col = None
    for i, h in enumerate(headers):
        if "area" in h or "área" in h:
            if "cod" in h or "cód" in h:
                area_cod_col = df.columns[i]
            elif "desc" in h:
                area_desc_col = df.columns[i]

    divisao_cod_col = None
    divisao_desc_col = None
    for i, h in enumerate(headers):
        if "divisao" in h or "divisão" in h:
            if "cod" in h or "cód" in h:
                divisao_cod_col = df.columns[i]
            elif "desc" in h:
                divisao_desc_col = df.columns[i]

    familia_cod_col = None
    familia_desc_col = None
    for i, h in enumerate(headers):
        if "familia" in h or "família" in h:
            if "cod" in h or "cód" in h:
                familia_cod_col = df.columns[i]
            elif "desc" in h:
                familia_desc_col = df.columns[i]

    categoria_cod_col = None
    categoria_desc_col = None
    for i, h in enumerate(headers):
        if "categoria" in h:
            if "cod" in h or "cód" in h:
                categoria_cod_col = df.columns[i]
            elif "desc" in h:
                categoria_desc_col = df.columns[i]

    sub_categoria_cod_col = None
    sub_categoria_desc_col = None
    for i, h in enumerate(headers):
        if "sub" in h:
            if "cod" in h or "cód" in h:
                sub_categoria_cod_col = df.columns[i]
            elif "desc" in h:
                sub_categoria_desc_col = df.columns[i]

    artigo_cod_col = None
    artigo_desc_col = None
    for i, h in enumerate(headers):
        if "artigo" in h:
            if "cod" in h or "cód" in h:
                artigo_cod_col = df.columns[i]
            elif "desc" in h and "concorrente" not in h and "conc" not in h:
                artigo_desc_col = df.columns[i]

    artigo_concorrente_col = find_col("concorrente") or find_col("conc")
    umv_col = find_col("umv")
    marca_col = find_col("marca") or find_col("tipo")
    obs_col = find_col("obs") or find_col("observacoes")

    records = []
    for idx, row in df.iterrows():
        semana = clean_str(row.get(semana_col))
        loja = clean_str(row.get(loja_col))
        insignia = clean_str(row.get(insignia_col))
        
        if not semana:
            continue
            
        nome_director = clean_str(row.get(director_col))
        nome_category_manager = clean_str(row.get(manager_col))
        codigo_area = clean_int(row.get(area_cod_col))
        descricao_area = clean_str(row.get(area_desc_col))
        codigo_divisao = clean_int(row.get(divisao_cod_col))
        descricao_divisao = clean_str(row.get(divisao_desc_col))
        codigo_familia = clean_int(row.get(familia_cod_col))
        descricao_familia = clean_str(row.get(familia_desc_col))
        codigo_categoria = clean_int(row.get(categoria_cod_col))
        descricao_categoria = clean_str(row.get(categoria_desc_col))
        codigo_sub_categoria = clean_int(row.get(sub_categoria_cod_col))
        descricao_sub_categoria = clean_str(row.get(sub_categoria_desc_col))
        
        # Article code is parsed as clean string (integers kept without zero-padding)
        artigo_cod_raw = row.get(artigo_cod_col)
        if pd.isna(artigo_cod_raw) or artigo_cod_raw is None:
            continue
        if isinstance(artigo_cod_raw, float):
            artigo_cod_raw = int(artigo_cod_raw)
        codigo_artigo = str(artigo_cod_raw).strip()
            
        descricao_artigo = clean_str(row.get(artigo_desc_col))
        descricao_artigo_concorrente = clean_str(row.get(artigo_concorrente_col))
        umv = clean_str(row.get(umv_col))
        tipo_marca = clean_str(row.get(marca_col))
        observacoes = clean_str(row.get(obs_col))
        
        quantidade_liquida = None
        if umv == "KG":
            quantidade_liquida = "1"
        else:
            is_direct = not descricao_artigo_concorrente
            
            is_fruit_veg = False
            for field in [descricao_divisao, descricao_categoria, descricao_familia, descricao_artigo]:
                if field:
                    val = field.upper()
                    if any(k in val for k in ["FRUTA", "VEGETAL", "LEGUME", "PERECIVEL", "ABOBORA", "CEBOLA", "BATATA", "CENOURA", "BANANA", "MACA", "PERA"]):
                        is_fruit_veg = True
                        break
            
            desc_to_parse = descricao_artigo_concorrente if descricao_artigo_concorrente else descricao_artigo
            
            has_digits = False
            if desc_to_parse:
                has_digits = any(char.isdigit() for char in desc_to_parse)
                
            if is_direct and (not has_digits or is_fruit_veg):
                quantidade_liquida = "1"
            else:
                if desc_to_parse:
                    import re
                    match = re.search(r'(\d+(?:[.,]\d+)?)\s*(LT|L|CL|KG|ML|GR|G|UN)\b', desc_to_parse, re.IGNORECASE)
                    if match:
                        quantidade_liquida = match.group(1).replace(',', '.')
        
        preco_regular = None
        preco_promocao = None
        tem_promocao = False
        recolhido = False
        data_recolha = None
        ean = None
        conteudo_liquido = None
        
        records.append((
            semana, loja, insignia, nome_director, nome_category_manager,
            codigo_area, descricao_area, codigo_divisao, descricao_divisao,
            codigo_familia, descricao_familia, codigo_categoria, descricao_categoria,
            codigo_sub_categoria, descricao_sub_categoria,
            preco_regular, preco_promocao, tem_promocao, recolhido, data_recolha,
            codigo_artigo, descricao_artigo, descricao_artigo_concorrente,
            ean, tipo_marca, conteudo_liquido, umv, observacoes, quantidade_liquida
        ))
        
    # Ensure tables exist with the updated structures
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS lojas_insignias (
        id SERIAL PRIMARY KEY,
        semana VARCHAR(20) NOT NULL,
        insignia VARCHAR(100) NOT NULL,
        loja VARCHAR(100) NOT NULL,
        CONSTRAINT unique_loja_insignia UNIQUE (semana, insignia, loja)
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS cabaz_semanal (
        id SERIAL PRIMARY KEY,
        semana VARCHAR(20) NOT NULL,
        codigo_artigo VARCHAR(50) NOT NULL,
        descricao_artigo VARCHAR(255),
        umv VARCHAR(20),
        tipo_marca VARCHAR(100),
        nome_director VARCHAR(100),
        nome_category_manager VARCHAR(100),
        codigo_area INTEGER,
        descricao_area VARCHAR(100),
        codigo_divisao INTEGER,
        descricao_divisao VARCHAR(100),
        codigo_familia INTEGER,
        descricao_familia VARCHAR(100),
        codigo_categoria INTEGER,
        descricao_categoria VARCHAR(100),
        codigo_sub_categoria INTEGER,
        descricao_sub_categoria VARCHAR(100),
        quantidade_liquida VARCHAR(50),
        CONSTRAINT unique_cabaz_artigo UNIQUE (semana, codigo_artigo)
    );
    """)
    cursor.execute("ALTER TABLE cabaz_semanal ADD COLUMN IF NOT EXISTS quantidade_liquida VARCHAR(50);")

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS artigos_concorrencia (
        id SERIAL PRIMARY KEY,
        semana VARCHAR(20) NOT NULL,
        insignia VARCHAR(100) NOT NULL,
        codigo_artigo VARCHAR(50) NOT NULL,
        descricao_artigo_concorrente VARCHAR(255),
        quantidade_liquida VARCHAR(50),
        CONSTRAINT unique_artigo_concorrente UNIQUE (semana, insignia, codigo_artigo)
    );
    """)
    cursor.execute("ALTER TABLE artigos_concorrencia ADD COLUMN IF NOT EXISTS quantidade_liquida VARCHAR(50);")

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS cabaz_recolha (
        id SERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL,
        loja_insignia_id BIGINT NOT NULL,
        semana VARCHAR(20) NOT NULL,
        codigo_artigo VARCHAR(50) NOT NULL,
        preco_regular NUMERIC(10, 2),
        preco_promocao NUMERIC(10, 2),
        tem_promocao BOOLEAN DEFAULT FALSE,
        recolhido BOOLEAN DEFAULT TRUE,
        data_recolha TIMESTAMP,
        dia_recolha VARCHAR(10),
        tipo_marca VARCHAR(100),
        conteudo_liquido VARCHAR(50),
        umv VARCHAR(20),
        observacoes TEXT,
        CONSTRAINT unique_recolha UNIQUE (user_id, loja_insignia_id, codigo_artigo)
    );
    """)

    # Create indexes to optimize database queries
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_cabaz_semanal_semana ON cabaz_semanal (semana);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_artigos_concorrencia_lookup_v2 ON artigos_concorrencia (codigo_artigo, semana, insignia);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_cabaz_recolha_lookup ON cabaz_recolha (codigo_artigo, user_id, semana, loja_insignia_id);")

    if not records:
        print("No records found in this file.")
        return

    weeks_to_import = list(set(rec[0] for rec in records))
    print(f"Weeks found in file: {weeks_to_import}")
    
    # Delete existing records of ONLY these weeks
    if len(weeks_to_import) == 1:
        cursor.execute("DELETE FROM cabaz_semanal WHERE semana = %s", (weeks_to_import[0],))
        cursor.execute("DELETE FROM lojas_insignias WHERE semana = %s", (weeks_to_import[0],))
        cursor.execute("DELETE FROM artigos_concorrencia WHERE semana = %s", (weeks_to_import[0],))
        cursor.execute("DELETE FROM cabaz_recolha WHERE semana = %s", (weeks_to_import[0],))
    else:
        cursor.execute("DELETE FROM cabaz_semanal WHERE semana IN %s", (tuple(weeks_to_import),))
        cursor.execute("DELETE FROM lojas_insignias WHERE semana IN %s", (tuple(weeks_to_import),))
        cursor.execute("DELETE FROM artigos_concorrencia WHERE semana IN %s", (tuple(weeks_to_import),))
        cursor.execute("DELETE FROM cabaz_recolha WHERE semana IN %s", (tuple(weeks_to_import),))
    print(f"Deleted old records for weeks: {weeks_to_import}")

    # Extract distinct stores & brand metadata
    lojas_insignias_records = list(set((rec[0], rec[2], rec[1]) for rec in records if rec[1] and rec[2]))
    if lojas_insignias_records:
        lojas_query = "INSERT INTO lojas_insignias (semana, insignia, loja) VALUES %s ON CONFLICT DO NOTHING"
        execute_values(cursor, lojas_query, lojas_insignias_records)
        print(f"Successfully inserted {len(lojas_insignias_records)} lojas/insígnias.")

    # Deduplicate product templates (unique per week and codigo_artigo)
    seen_articles = set()
    unique_semanal = []
    for rec in records:
        key = (rec[0], rec[20]) # (semana, codigo_artigo)
        if key not in seen_articles:
            seen_articles.add(key)
            unique_semanal.append((
                rec[0], rec[20], rec[21], rec[26], rec[24], rec[3], rec[4],
                rec[5], rec[6], rec[7], rec[8], rec[9], rec[10],
                rec[11], rec[12], rec[13], rec[14], rec[28]
            ))
            
    insert_semanal_query = """
    INSERT INTO cabaz_semanal (
        semana, codigo_artigo, descricao_artigo, umv, tipo_marca, nome_director, nome_category_manager,
        codigo_area, descricao_area, codigo_divisao, descricao_divisao, codigo_familia, descricao_familia,
        codigo_categoria, descricao_categoria, codigo_sub_categoria, descricao_sub_categoria, quantidade_liquida
    ) VALUES %s ON CONFLICT (semana, codigo_artigo) DO NOTHING
    """
    execute_values(cursor, insert_semanal_query, unique_semanal)
    print(f"Successfully inserted {len(unique_semanal)} Pingo Doce products into cabaz_semanal.")

    # Deduplicate competitor mappings (unique per week, insignia, and codigo_artigo)
    seen_concorrencia = set()
    unique_concorrencia = []
    for rec in records:
        key = (rec[0], rec[2], rec[20]) # (semana, insignia, codigo_artigo)
        if key not in seen_concorrencia and rec[2] and rec[22]: # has insignia and competitor description
            seen_concorrencia.add(key)
            unique_concorrencia.append((
                rec[0], rec[2], rec[20], rec[22], rec[28]
            ))
            
    if unique_concorrencia:
        insert_concorrencia_query = """
        INSERT INTO artigos_concorrencia (
            semana, insignia, codigo_artigo, descricao_artigo_concorrente, quantidade_liquida
        ) VALUES %s ON CONFLICT (semana, insignia, codigo_artigo) DO NOTHING
        """
        execute_values(cursor, insert_concorrencia_query, unique_concorrencia)
        print(f"Successfully inserted {len(unique_concorrencia)} competitor articles into artigos_concorrencia.")

def main():
    db_folder = "/home/app/db"
    excel_files = glob.glob(os.path.join(db_folder, "*.xlsx"))
    
    if not excel_files:
        print(f"No Excel files found in {db_folder}.")
        sys.exit(1)
        
    print(f"Found {len(excel_files)} Excel files to seed: {excel_files}")
    
    password = input("Enter PostgreSQL Password [default: postgres]: ").strip()
    if password:
        db_params["password"] = password
    else:
        db_params["password"] = "postgres"
        
    try:
        conn = psycopg2.connect(**db_params)
        cursor = conn.cursor()
        
        print("Resetting database tables to configure new unique constraints...")
        cursor.execute("DROP TABLE IF EXISTS cabaz_recolha CASCADE;")
        cursor.execute("DROP TABLE IF EXISTS artigos_concorrencia CASCADE;")
        cursor.execute("DROP TABLE IF EXISTS cabaz_semanal CASCADE;")
        cursor.execute("DROP TABLE IF EXISTS lojas_insignias CASCADE;")
        conn.commit()
        
        for file_path in excel_files:
            print("-" * 50)
            seed_file(file_path, cursor)
            
        conn.commit()
        print("-" * 50)
        print("All Excel files processed and database changes committed successfully!")
        
        cursor.close()
        conn.close()
    except Exception as e:
        print(f"Database error: {e}")

if __name__ == "__main__":
    main()
