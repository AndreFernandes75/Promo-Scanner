import argparse
import sys
import logging

import pandas as pd
from sqlalchemy import create_engine, text

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
log = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Mapeamento das colunas do Excel
# ---------------------------------------------------------------------------
#
# NOTA IMPORTANTE sobre colunas duplicadas:
# Quando o ficheiro tem duas colunas com o MESMO nome no cabeçalho
# (ex.: "Descricao Categoria" aparece 2x), o próprio pandas já as
# desduplica automaticamente ao ler com pd.read_excel(), usando o
# sufixo ".1", ".2", etc. (comportamento "mangle_dupe_cols", que é o
# default). Ou seja, df.columns NUNCA chega a ter duplicados literais
# como "Descricao Categoria" repetido duas vezes - já chega como
# "Descricao Categoria" e "Descricao Categoria.1".
#
# Por isso o mapeamento abaixo usa a chave ".1" (sufixo do pandas),
# e NÃO "_right" (que era um sufixo manual que o código antigo tentava
# aplicar, mas que nunca chegava a ser usado porque o pandas já tinha
# resolvido o duplicado antes desse código correr).

COLUMN_MAP = {
    "Cod. Artigo": "codigo_artigo",
    "Descricao Artigo": "descricao_artigo",
    "Descrição Artigo": "descricao_artigo",
    "UMV": "umv",
    "Marca Shopping": "tipo_marca",
    "Descrição insignia": "insignia",
    "Descrição de Loja": "loja",

    "Nome Director": "nome_director",
    "Nome Category Manager": "nome_category_manager",

    "Codigo Area": "codigo_area",
    "Descricao Area": "descricao_area",

    "Codigo Divisao": "codigo_divisao",
    "Descricao Divisao": "descricao_divisao",

    "Codigo Familia": "codigo_familia",
    "Descricao Familia": "descricao_familia",

    "Codigo Categoria": "codigo_categoria",
    # FIX: era "Descricao Categoria_right" -> nunca existia de facto.
    # O pandas desduplica para "Descricao Categoria.1".
    "Descricao Categoria.1": "descricao_categoria",

    "Codigo Sub Categoria": "codigo_sub_categoria",
    "Descricao Sub Categoria": "descricao_sub_categoria",

    "EAN": "ean",
    "Conteudo Liquido": "conteudo_liquido",
    "Quantidade Liquida": "quantidade_liquida",

    "Desc Artigo Concorrente": "descricao_artigo_concorrente",

    "Desc_OBS": "observacoes",
}


# ---------------------------------------------------------------------------
# Encontrar cabeçalho
# ---------------------------------------------------------------------------

def find_header_row(df_raw):
    candidates = {
        "Cod. Artigo",
        "Cod Artigo",
        "COD. ARTIGO"
    }

    for i, row in df_raw.head(15).iterrows():
        values = {str(v).strip() for v in row.values}

        if candidates & values:
            log.info(f"Cabeçalho encontrado na linha {i+1}")
            return i

    raise ValueError(
        "Não foi possível encontrar a coluna 'Cod. Artigo'"
    )


# ---------------------------------------------------------------------------
# Ler Excel
# ---------------------------------------------------------------------------

def read_sheet(filepath, sheet_name):

    df_raw = pd.read_excel(
        filepath,
        sheet_name=sheet_name,
        header=None
    )

    header_idx = find_header_row(df_raw)

    df = pd.read_excel(
        filepath,
        sheet_name=sheet_name,
        header=header_idx,
        dtype=str
    )

    # NOTA: aqui o pandas já desduplicou colunas repetidas (sufixo ".1",
    # ".2", ...) automaticamente. O bloco manual de dedup que existia
    # antes (com sufixo "_right") foi removido porque era código morto:
    # nunca encontrava duplicados reais em df.columns, já que o pandas
    # tinha resolvido isso ANTES deste ponto do código.

    df.columns = [
        str(c).strip().replace("\n", " ")
        for c in df.columns
    ]

    df.dropna(how="all", inplace=True)

    return df


# ---------------------------------------------------------------------------
# Normalizar nomes
# ---------------------------------------------------------------------------

def normalize_columns(df):

    rename = {
        col: COLUMN_MAP[col]
        for col in df.columns
        if col in COLUMN_MAP
    }

    missing = [c for c in COLUMN_MAP if c not in df.columns]
    if missing:
        log.warning(
            f"Colunas esperadas mas não encontradas no Excel: {missing}"
        )

    return df.rename(columns=rename)


# ---------------------------------------------------------------------------
# Limpeza
# ---------------------------------------------------------------------------

def clean_dataframe(df):

    str_cols = df.select_dtypes(include="object").columns

    df[str_cols] = df[str_cols].apply(
        lambda s: s.str.strip()
    )

    df.replace(
        {
            "": pd.NA,
            "nan": pd.NA,
            "NaN": pd.NA,
            "None": pd.NA
        },
        inplace=True
    )

    before = len(df)

    df = df.dropna(
        subset=["codigo_artigo", "loja"]
    )

    log.info(
        f"Linhas válidas: {len(df)} "
        f"(removidas {before-len(df)})"
    )

    df["codigo_artigo"] = pd.to_numeric(
        df["codigo_artigo"],
        errors="coerce"
    ).astype("Int64")

    int_cols = [
        "codigo_area",
        "codigo_divisao",
        "codigo_familia",
        "codigo_categoria",
        "codigo_sub_categoria"
    ]

    for col in int_cols:
        if col in df.columns:
            df[col] = pd.to_numeric(
                df[col],
                errors="coerce"
            ).astype("Int64")

    return df.reset_index(drop=True)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _str(row, col):
    value = row.get(col)

    if pd.isna(value):
        return None

    return str(value).strip()


def _int(row, col):
    value = row.get(col)

    if pd.isna(value):
        return None

    try:
        return int(value)
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Importação principal
# ---------------------------------------------------------------------------

def populate(
    filepath,
    sheet_name,
    db_url,
    semana,
    dry_run=False
):

    df = read_sheet(filepath, sheet_name)
    df = normalize_columns(df)
    df = clean_dataframe(df)

    log.info(f"Registos a processar: {len(df)}")

    if dry_run:
        with pd.option_context("display.max_columns", None):
            print(df[["codigo_artigo", "loja", "insignia",
                       "codigo_categoria", "descricao_categoria"]].head(10))
        return

    engine = create_engine(db_url)

    inserted = 0
    skipped = 0

    with engine.begin() as conn:

        for _, row in df.iterrows():

            exists = conn.execute(
                text("""
                    SELECT id
                    FROM cabaz_semanal
                    WHERE semana = :semana
                    AND loja = :loja
                    AND insignia = :insignia
                    AND codigo_artigo = :codigo_artigo
                """),
                {
                    "semana": semana,
                    "loja": _str(row, "loja"),
                    "insignia": _str(row, "insignia"),
                    "codigo_artigo": _int(row, "codigo_artigo")
                }
            ).fetchone()

            if exists:
                skipped += 1
                continue

            conn.execute(
                text("""
                    INSERT INTO cabaz_semanal (

                        semana,
                        loja,
                        insignia,

                        nome_director,
                        nome_category_manager,

                        codigo_area,
                        descricao_area,

                        codigo_divisao,
                        descricao_divisao,

                        codigo_familia,
                        descricao_familia,

                        codigo_categoria,
                        descricao_categoria,

                        codigo_sub_categoria,
                        descricao_sub_categoria,

                        codigo_artigo,
                        descricao_artigo,
                        descricao_artigo_concorrente,

                        ean,
                        tipo_marca,
                        conteudo_liquido,
                        quantidade_liquida,
                        umv,

                        observacoes

                    )

                    VALUES (

                        :semana,
                        :loja,
                        :insignia,

                        :nome_director,
                        :nome_category_manager,

                        :codigo_area,
                        :descricao_area,

                        :codigo_divisao,
                        :descricao_divisao,

                        :codigo_familia,
                        :descricao_familia,

                        :codigo_categoria,
                        :descricao_categoria,

                        :codigo_sub_categoria,
                        :descricao_sub_categoria,

                        :codigo_artigo,
                        :descricao_artigo,
                        :descricao_artigo_concorrente,

                        :ean,
                        :tipo_marca,
                        :conteudo_liquido,
                        :quantidade_liquida,
                        :umv,

                        :observacoes
                    )
                """),
                {
                    "semana": semana,
                    "loja": _str(row, "loja"),
                    "insignia": _str(row, "insignia"),

                    "nome_director": _str(row, "nome_director"),
                    "nome_category_manager": _str(row, "nome_category_manager"),

                    "codigo_area": _int(row, "codigo_area"),
                    "descricao_area": _str(row, "descricao_area"),

                    "codigo_divisao": _int(row, "codigo_divisao"),
                    "descricao_divisao": _str(row, "descricao_divisao"),

                    "codigo_familia": _int(row, "codigo_familia"),
                    "descricao_familia": _str(row, "descricao_familia"),

                    "codigo_categoria": _int(row, "codigo_categoria"),
                    "descricao_categoria": _str(row, "descricao_categoria"),

                    "codigo_sub_categoria": _int(row, "codigo_sub_categoria"),
                    "descricao_sub_categoria": _str(row, "descricao_sub_categoria"),

                    "codigo_artigo": _int(row, "codigo_artigo"),
                    "descricao_artigo": _str(row, "descricao_artigo"),

                    "descricao_artigo_concorrente":
                        _str(row, "descricao_artigo_concorrente"),

                    "ean": _str(row, "ean"),
                    "tipo_marca": _str(row, "tipo_marca"),
                    "conteudo_liquido": _str(row, "conteudo_liquido"),
                    "quantidade_liquida": _str(row, "quantidade_liquida"),
                    "umv": _str(row, "umv"),

                    "observacoes": _str(row, "observacoes")
                }
            )

            inserted += 1

    log.info(
        f"Concluído | Inseridos={inserted} | Ignorados={skipped}"
    )


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():

    parser = argparse.ArgumentParser()

    parser.add_argument("--file", required=True)
    parser.add_argument("--sheet", required=True)
    parser.add_argument("--db-url", required=True)
    parser.add_argument("--semana", required=True, help="Ex: 2025-W35")
    parser.add_argument("--dry-run", action="store_true")

    args = parser.parse_args()

    try:
        populate(
            filepath=args.file,
            sheet_name=args.sheet,
            db_url=args.db_url,
            semana=args.semana,
            dry_run=args.dry_run
        )
    except Exception as e:
        log.error(str(e))
        sys.exit(1)


if __name__ == "__main__":
    main()