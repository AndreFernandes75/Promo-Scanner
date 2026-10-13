import os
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

def clean_str(val):
    cleaned = clean_val(val)
    if cleaned is None:
        return None
    return str(cleaned).strip()

def clean_artigo_code(val):
    cleaned = clean_val(val)
    if cleaned is None:
        return None
    if isinstance(cleaned, float):
        cleaned = int(cleaned)
    return str(cleaned).strip()

def main():
    print("=" * 60)
    print(" Importador do Cabaz Semanal - PromoScanner ")
    print("=" * 60)
    print()
    if len(sys.argv) > 1:
        excel_path = sys.argv[1]
    else:
        excel_path = input("Insira o caminho para o ficheiro Excel do Cabaz Semanal: ")
        
    excel_path = excel_path.strip().strip('"').strip("'")
    
    if not os.path.exists(excel_path):
        print(f"Erro: Ficheiro não encontrado em {excel_path}")
        sys.exit(1)
        
    # password = input("Palavra-passe da Base de Dados: ").strip()
    db_params["password"] = "PromoScan_Pass_2026_Secure"


    try:
        print("\nA ler o ficheiro Excel...")
        df = pd.read_excel(excel_path)
    except Exception as e:
        print(f"Erro a ler Excel: {e}")
        sys.exit(1)

    # Identificar colunas
    num_cabaz_col = None
    desc_cabaz_col = None
    cod_artigo_col = None
    for col in df.columns:
        cl = str(col).strip().lower()
        if "numero" in cl and "cabaz" in cl:
            num_cabaz_col = col
        elif "descri" in cl and "cabaz" in cl:
            desc_cabaz_col = col
        elif "cod" in cl and "artigo" in cl:
            cod_artigo_col = col

    if not cod_artigo_col:
        print("Erro: Não foi possível encontrar a coluna 'Cod. Artigo' no ficheiro.")
        sys.exit(1)

    print("\nA ligar à Base de Dados...")
    try:
        conn = psycopg2.connect(**db_params)
        cursor = conn.cursor()
    except Exception as e:
        print(f"Erro a ligar à Base de Dados: {e}")
        sys.exit(1)

    print("Ligado com sucesso!")
    
    try:
        records_to_insert = []
        semanas_set = set()
        for idx, row in df.iterrows():
            semana = clean_str(row.get("Semana"))
            if not semana:
                continue
            
            semanas_set.add(semana)
            
            nome_director = clean_str(row.get("Nome Director"))
            nome_cm = clean_str(row.get("Nome Category Manager"))
            cod_area = clean_str(row.get("Codigo Area"))
            desc_area = clean_str(row.get("Descricao Area"))
            cod_divisao = clean_str(row.get("Codigo Divisao"))
            desc_divisao = clean_str(row.get("Descricao Divisao"))
            cod_familia = clean_str(row.get("Codigo Familia"))
            desc_familia = clean_str(row.get("Descricao Familia"))
            cod_categoria = clean_str(row.get("Codigo Categoria"))
            desc_categoria = clean_str(row.get("Descricao Categoria"))
            cod_sub_categoria = clean_str(row.get("Codigo Sub Categoria"))
            desc_sub_categoria = clean_str(row.get("Descricao Sub Categoria"))
            
            cod_artigo = clean_artigo_code(row.get(cod_artigo_col))
            desc_artigo = clean_str(row.get("Descricao Artigo"))
            
            umv = clean_str(row.get("UMV"))
            tipo_marca = clean_str(row.get("Marca Shopping"))
            
            qtd_liq = clean_str(row.get("Conteúdo líquido"))
            if qtd_liq is None:
                qtd_liq = clean_str(row.get("Conteudo Liquido"))
            
            num_cabaz = clean_str(row.get(num_cabaz_col)) if num_cabaz_col else None
            desc_cabaz = clean_str(row.get(desc_cabaz_col)) if desc_cabaz_col else None
            
            records_to_insert.append((
                semana, nome_director, nome_cm, cod_area, desc_area,
                cod_divisao, desc_divisao, cod_familia, desc_familia,
                cod_categoria, desc_categoria, cod_sub_categoria, desc_sub_categoria,
                cod_artigo, desc_artigo, umv, tipo_marca, qtd_liq,
                num_cabaz, desc_cabaz
            ))
        
        if len(records_to_insert) > 0:
            semanas_tuple = tuple(semanas_set)
            print(f"\nA limpar registos anteriores para as semanas: {semanas_tuple}")
            cursor.execute("DELETE FROM cabaz_semanal WHERE semana IN %s", (semanas_tuple,))
            
            print(f"A inserir {len(records_to_insert)} linhas de cabaz...")
            insert_query = """
                INSERT INTO cabaz_semanal (
                    semana, nome_director, nome_category_manager, codigo_area, descricao_area,
                    codigo_divisao, descricao_divisao, codigo_familia, descricao_familia,
                    codigo_categoria, descricao_categoria, codigo_sub_categoria, descricao_sub_categoria,
                    codigo_artigo, descricao_artigo, umv, tipo_marca, quantidade_liquida,
                    numero_cabaz, descricao_cabaz
                ) VALUES %s
            """
            execute_values(cursor, insert_query, records_to_insert)
            conn.commit()
            print("Sucesso! Cabaz atualizado na base de dados.")
        else:
            print("Nenhum registo válido encontrado no Excel.")
            
    except Exception as e:
        print(f"Erro durante a importação: {e}")
        conn.rollback()
    finally:
        cursor.close()
        conn.close()

if __name__ == "__main__":
    main()
