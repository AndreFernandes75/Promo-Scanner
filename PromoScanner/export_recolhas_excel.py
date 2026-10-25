import subprocess
import json
import pandas as pd
import os

sql = """
COPY (
    SELECT json_build_object(
        'ID Recolha', r.id,
        'Semana', r.semana,
        'Data Recolha', to_char(r.data_recolha, 'YYYY-MM-DD HH24:MI:SS'),
        'Dia Recolha', r.dia_recolha,
        'Shopper', u.username,
        'Shopper Email', u.email,
        'Insígnia', l.insignia,
        'Loja', l.loja,
        'Nº Cabaz', cs.numero_cabaz,
        'Descrição Cabaz', cs.descricao_cabaz,
        'Código Artigo', r.codigo_artigo,
        'Descrição Artigo (PD)', cs.descricao_artigo,
        'Descrição Artigo Concorrente', ac.descricao_artigo_concorrente,
        'EANs Concorrente', eans.ean_list,
        'Preço Regular', r.preco_regular,
        'Preço Promoção', r.preco_promocao,
        'Tem Promoção', CASE WHEN r.tem_promocao THEN 'SIM' ELSE 'NÃO' END,
        'Sem Etiqueta', CASE WHEN r.sem_etiqueta THEN 'SIM' ELSE 'NÃO' END,
        'Peso Variável', CASE WHEN r.peso_variavel THEN 'SIM' ELSE 'NÃO' END,
        'Tipo Marca', r.tipo_marca,
        'UMV', r.umv,
        'Conteúdo Líquido', r.conteudo_liquido,
        'Observações', r.observacoes,
        'Diretor', cs.nome_director,
        'Category Manager', cs.nome_category_manager,
        'Área', cs.descricao_area,
        'Divisão', cs.descricao_divisao,
        'Familia', cs.descricao_familia,
        'Categoria', cs.descricao_categoria,
        'Subcategoria', cs.descricao_sub_categoria,
        'Preço Convertido', r.preco_convertido,
        'Preço Promo Convertido', r.preco_promo_convertido
    )
    FROM cabaz_recolha r
    JOIN users u ON r.user_id = u.id
    JOIN lojas_insignias l ON r.loja_insignia_id = l.id
    LEFT JOIN cabaz_semanal cs ON r.cabaz_semanal_id = cs.id
    LEFT JOIN artigos_concorrencia ac ON r.codigo_artigo = ac.codigo_artigo AND LOWER(TRIM(ac.insignia)) = LOWER(TRIM(l.insignia))
    LEFT JOIN (
        SELECT codigo_artigo, LOWER(TRIM(insignia)) AS ins, string_agg(DISTINCT ean, ', ') AS ean_list
        FROM artigos_ean
        GROUP BY codigo_artigo, LOWER(TRIM(insignia))
    ) eans ON r.codigo_artigo = eans.codigo_artigo AND eans.ins = LOWER(TRIM(l.insignia))
    ORDER BY r.data_recolha DESC, r.id DESC
) TO STDOUT;
"""

print("A extrair dados do servidor PostgreSQL...")
proc = subprocess.Popen(
    ["ssh", "root@165.227.173.57", "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -q -t"],
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
    stderr=subprocess.PIPE,
    text=True,
    encoding='utf-8'
)

stdout, stderr = proc.communicate(input=sql)

if proc.returncode != 0:
    print("Erro ao extrair:", stderr)
    exit(1)

rows = []
for line in stdout.splitlines():
    line = line.strip()
    if line:
        try:
            rows.append(json.loads(line))
        except Exception as e:
            print("Erro ao deserializar json:", line, e)

print(f"Total de recolhas extraídas: {len(rows)}")

df = pd.DataFrame(rows)

out_folder = r"C:\Users\gonca\Desktop\DadosPDPW"
if not os.path.exists(out_folder):
    os.makedirs(out_folder, exist_ok=True)

out_path = os.path.join(out_folder, "recolhas_todas.xlsx")
desktop_path = r"C:\Users\gonca\Desktop\recolhas_todas.xlsx"

print(f"A gravar ficheiro Excel em {out_path} e {desktop_path}...")
with pd.ExcelWriter(out_path, engine='openpyxl') as writer:
    df.to_excel(writer, index=False, sheet_name='Recolhas')

# Também copiar ou gravar no Ambiente de Trabalho
df.to_excel(desktop_path, index=False, sheet_name='Recolhas')

print("Ficheiro XLSX gerado com sucesso!")
