import sys
import pandas as pd
import psycopg2
from psycopg2.extras import execute_values
import numpy as np

excel_path = r"c:\Users\gonca\Desktop\site\Promo-Scanner\frontend_extracted\Promo-Scanner-feat_improves_front\PromoScanner\db\W18 2026 Dados Shopping.xlsx"

db_params = {
    "dbname": "pingodoce",
    "user": "postgres",
    "password": "postgres",
    "host": "127.0.0.1",
    "port": "5433"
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
        return int(float(cleaned))
    except:
        return None

def clean_str(val):
    cleaned = clean_val(val)
    if cleaned is None:
        return None
    return str(cleaned)

def main():
    print(f"Reading excel sheet from {excel_path}...")
    try:
        df = pd.read_excel(excel_path, sheet_name='LISTA DETALHADA LEVANTAMENTOS', header=1)
    except Exception as e:
        print(f"Error reading Excel: {e}")
        sys.exit(1)
        
    print(f"Loaded {len(df)} rows. Mapping columns...")
    
    # Let's find columns by lowercase name mapping
    cols = [str(c).strip() for c in df.columns]
    df.columns = cols
    
    # Helper to find column by name match
    def find_col(substring, exact=False):
        for c in cols:
            if exact and c.lower() == substring.lower():
                return c
            elif not exact and substring.lower() in c.lower():
                return c
        return None

    # Resolve all columns
    semana_col = find_col("semana-Data da Visita")
    insignia_col = find_col("insignia") or find_col("insig")
    loja_col = find_col("de Loja") or find_col("loja")
    director_col = find_col("Director")
    manager_col = find_col("Category Manager")
    area_cod_col = find_col("Codigo Area")
    area_desc_col = find_col("Descricao Area")
    divisao_cod_col = find_col("Codigo Divisao")
    divisao_desc_col = find_col("Descricao Divisao")
    familia_cod_col = find_col("Codigo Familia")
    familia_desc_col = find_col("Descricao Familia")
    
    # There are multiple "Descricao Categoria"
    # The first one is at the beginning, the second one is at the end (Descricao Categoria.1)
    # We want "Codigo Categoria" and "Descricao Categoria.1"
    categoria_cod_col = find_col("Codigo Categoria")
    
    # Let's find Descricao Categoria.1 or the second match of Descricao Categoria
    desc_cat_cols = [c for c in cols if "descricao categoria" in c.lower()]
    categoria_desc_col = desc_cat_cols[-1] if desc_cat_cols else None
    
    sub_categoria_cod_col = find_col("Codigo Sub Categoria")
    sub_categoria_desc_col = find_col("Descricao Sub Categoria")
    
    artigo_cod_col = find_col("Cod. Artigo") or find_col("codigo_artigo")
    artigo_desc_col = find_col("Descricao Artigo") or find_col("descricao_artigo")
    artigo_concorrente_col = find_col("Artigo Concorrente") or find_col("descricao_artigo_concorrente")
    
    umv_col = find_col("UMV", exact=True) or find_col("umv")
    marca_col = find_col("Marca Shopping") or find_col("tipo_marca")
    obs_col = find_col("Desc_OBS") or find_col("observacoes")

    print(f"Mapped columns:")
    print(f" - semana: {semana_col}")
    print(f" - insignia: {insignia_col}")
    print(f" - loja: {loja_col}")
    print(f" - artigo_codigo: {artigo_cod_col}")
    print(f" - artigo_desc: {artigo_desc_col}")
    print(f" - artigo_concorrente: {artigo_concorrente_col}")
    print(f" - sub_categoria_desc: {sub_categoria_desc_col}")
    
    records = []
    for idx, row in df.iterrows():
        # Get raw week value
        raw_sem = clean_val(row[semana_col])
        if raw_sem is None:
            continue
        
        # Convert week, e.g. 202618.0 -> "2026-W18"
        try:
            sem_str = str(int(float(raw_sem)))
            if len(sem_str) == 6:
                year = sem_str[:4]
                week = sem_str[4:]
                semana = f"{year}-W{week}"
            else:
                semana = sem_str
        except:
            semana = str(raw_sem)
            
        loja = clean_str(row[loja_col])
        insignia = clean_str(row[insignia_col])
        
        # We must have week, loja, insignia
        if not loja or not insignia:
            continue
            
        # Extract fields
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
        
        codigo_artigo = clean_int(row.get(artigo_cod_col))
        descricao_artigo = clean_str(row.get(artigo_desc_col))
        descricao_artigo_concorrente = clean_str(row.get(artigo_concorrente_col))
        
        umv = clean_str(row.get(umv_col))
        tipo_marca = clean_str(row.get(marca_col))
        observacoes = clean_str(row.get(obs_col))
        
        # Parse quantity if UMV is UN or KG
        quantidade_liquida = None
        if umv == "KG":
            quantidade_liquida = "1"
        elif umv == "UN" and descricao_artigo:
            import re
            match = re.search(r'(\d+(?:[.,]\d+)?)\s*(CL|L|G|KG|ML|GR|UN)\b', descricao_artigo, re.IGNORECASE)
            if match:
                quantidade_liquida = f"{match.group(1).replace(',', '.')}{match.group(2).upper()}"
        
        # Price and status fields (uncollected initially)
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
        
    print(f"Prepared {len(records)} records. Connecting to PostgreSQL...")
    try:
        conn = psycopg2.connect(**db_params)
        cursor = conn.cursor()
        print("Connected. Clearing existing records in cabaz_semanal...")
        cursor.execute("TRUNCATE TABLE cabaz_semanal RESTART IDENTITY CASCADE;")
        
        insert_query = """
        INSERT INTO cabaz_semanal (
            semana, loja, insignia, nome_director, nome_category_manager,
            codigo_area, descricao_area, codigo_divisao, descricao_divisao,
            codigo_familia, descricao_familia, codigo_categoria, descricao_categoria,
            codigo_sub_categoria, descricao_sub_categoria,
            preco_regular, preco_promocao, tem_promocao, recolhido, data_recolha,
            codigo_artigo, descricao_artigo, descricao_artigo_concorrente,
            ean, tipo_marca, conteudo_liquido, umv, observacoes, quantidade_liquida
        ) VALUES %s
        """
        
        print("Inserting records in batch...")
        execute_values(cursor, insert_query, records)
        conn.commit()
        print(f"Seeding completed successfully! Inserted {len(records)} records.")
        
        cursor.close()
        conn.close()
    except Exception as e:
        print(f"Error seeding database: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()
