"""
Script: populate_cabaz_semanal.py
Lê um ficheiro Excel com dados de artigos e popula as tabelas da base de dados:
  - Artigo, Loja, Insignia, Gestor_Diretor, Semana, cabaz_semanal

NOTE: This script assumes a normalized database structure (Artigo, Loja, etc.)
and uses MySQL backtick syntax. The current PromoScanner application uses a flat
table 'cabaz_semanal' in PostgreSQL, which is populated by 'seed_excel_db.py'.

Uso via CLI:
    python populate_cabaz_semanal.py \
        --file "caminho/para/ficheiro.xlsx" \
        --sheet "NomeDaFolha" \
        --db-url "mysql+pymysql://user:password@host:3306/dbname" \
        --id-semana 42 \
        [--dry-run]
"""

import argparse
import sys
import logging

import pandas as pd
from sqlalchemy import create_engine, text
from sqlalchemy.exc import SQLAlchemyError

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
log = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Mapeamento de colunas da folha Excel → nomes normalizados internos
# ---------------------------------------------------------------------------
COLUMN_MAP = {
    "Descricao Categoria":          "descricao_categoria_sheet",  # fallback; real vem da direita
    "Cod. Artigo":                  "cod_artigo",
    "Descricao Artigo":             "descricao_artigo",
    "UMV":                          "umv",
    "Marca Shopping":               "tipo_marca",
    "Descrição insignia":           "insignia",
    "Descrição de Loja":            "loja",

    "Nome Director":                "nome_director",
    "Nome Category Manager":        "nome_category_manager",
    "Codigo Area":                  "codigo_area",
    "Descricao Area":               "descricao_area",
    "Codigo Divisao":               "codigo_divisao",
    "Descricao Divisao":            "descricao_divisao",
    "Codigo Familia":               "codigo_familia",
    "Descricao Familia":            "descricao_familia",
    "Codigo Categoria":             "codigo_categoria",
    "Descricao Categoria_right":    "descricao_categoria",
    "Codigo Sub Categoria":         "codigo_sub_categoria",
    "Descricao Sub Categoria":      "descricao_sub_categoria",

    "semana-Data da Visita":        "_skip",
    "Dia":                          "_skip",
    "Desc Artigo Concorrente":      "_skip",
    "Desc_OBS":                     "observacoes",
}


def find_header_row(df_raw: pd.DataFrame) -> int:
    """Detecta a linha do cabeçalho procurando 'Cod. Artigo' nas primeiras 10 linhas."""
    candidates = {"Cod. Artigo", "Cod Artigo", "COD. ARTIGO"}
    for i, row in df_raw.head(10).iterrows():
        if candidates & {str(v).strip() for v in row.values}:
            log.info(f"Cabeçalho detectado na linha {i + 1} do Excel")
            return i
    raise ValueError(
        "Não foi possível encontrar o cabeçalho. "
        "Certifica-te que a coluna 'Cod. Artigo' existe na folha."
    )


def read_sheet(filepath: str, sheet_name: str) -> pd.DataFrame:
    df_raw = pd.read_excel(filepath, sheet_name=sheet_name, header=None)
    header_idx = find_header_row(df_raw)

    df = pd.read_excel(
        filepath,
        sheet_name=sheet_name,
        header=header_idx,
        dtype=str,
    )

    # Limpar nomes de colunas
    df.columns = [str(c).strip().replace("\n", " ") for c in df.columns]
    log.info(f"Colunas encontradas: {list(df.columns)}")

    df.dropna(how="all", inplace=True)

    # Renomear colunas duplicadas
    seen = {}
    new_cols = []
    for c in df.columns:
        if c in seen:
            seen[c] += 1
            new_cols.append(f"{c}_right")
        else:
            seen[c] = 0
            new_cols.append(c)
    df.columns = new_cols

    return df


def normalize_columns(df: pd.DataFrame) -> pd.DataFrame:
    rename = {col: COLUMN_MAP[col] for col in df.columns if col in COLUMN_MAP}
    df = df.rename(columns=rename)
    skip_cols = [c for c in df.columns if c.startswith("_skip")]
    df.drop(columns=skip_cols, errors="ignore", inplace=True)
    return df


def clean_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    str_cols = df.select_dtypes(include="object").columns
    df[str_cols] = df[str_cols].apply(lambda s: s.str.strip())
    df.replace({"": pd.NA, "nan": pd.NA, "NaN": pd.NA, "None": pd.NA}, inplace=True)

    before = len(df)
    df = df.dropna(subset=["cod_artigo", "loja"])
    log.info(f"Linhas válidas após limpeza: {len(df)} (removidas {before - len(df)})")

    df["cod_artigo"] = pd.to_numeric(df["cod_artigo"], errors="coerce").astype("Int64")
    df = df.dropna(subset=["cod_artigo"])

    for col in ["codigo_area", "codigo_divisao", "codigo_familia",
                "codigo_categoria", "codigo_sub_categoria"]:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce").astype("Int64")

    return df.reset_index(drop=True)


def upsert_get_id(conn, table: str, match: dict, extra: dict = None) -> int:
    """Procura registo por `match`; insere se não existir. Devolve sempre o id."""
    # Use standard SQL double quotes instead of MySQL backticks for database-agnostic behavior
    where = " AND ".join(f'"{k}" = :{k}' for k in match)
    row = conn.execute(text(f'SELECT id FROM "{table}" WHERE {where}'), match).fetchone()
    if row:
        return row[0]
    data = {**match, **(extra or {})}
    cols = ", ".join(f'"{k}"' for k in data)
    vals = ", ".join(f":{k}" for k in data)
    result = conn.execute(text(f'INSERT INTO "{table}" ({cols}) VALUES ({vals})'), data)
    return result.lastrowid


def populate(
    filepath: str,
    sheet_name: str,
    db_url: str,
    id_semana: int,
    dry_run: bool = False,
) -> dict:
    log.info(f"A ler '{filepath}' | folha '{sheet_name}' | id_semana={id_semana}")

    df_raw = read_sheet(filepath, sheet_name)
    df = normalize_columns(df_raw)
    df = clean_dataframe(df)
    log.info(f"Total de linhas a processar: {len(df)}")

    if dry_run:
        print("\n--- DRY RUN: primeiras 5 linhas normalizadas ---")
        print(df.head().to_string())
        print("\nColunas disponíveis:", list(df.columns))
        return {"inserted": 0, "skipped": 0}

    engine = create_engine(db_url, echo=False)

    cache_artigo = {}
    cache_loja = {}
    cache_insignia = {}
    cache_gestor = {}

    inserted = skipped = 0

    with engine.begin() as conn:
        for _, row in df.iterrows():
            cod = int(row["cod_artigo"])

            # -- Artigo --
            if cod not in cache_artigo:
                artigo_data = {
                    "codigo_area":             _int(row, "codigo_area"),
                    "descricao_area":          _str(row, "descricao_area"),
                    "codigo_divisao":          _int(row, "codigo_divisao"),
                    "descricao_divisao":       _str(row, "descricao_divisao"),
                    "codigo_familia":          _int(row, "codigo_familia"),
                    "descricao_familia":       _str(row, "descricao_familia"),
                    "codigo_categoria":        _int(row, "codigo_categoria"),
                    "descricao_categoria":     _str(row, "descricao_categoria"),
                    "codigo_sub_categoria":    _int(row, "codigo_sub_categoria"),
                    "descricao_sub_categoria": _str(row, "descricao_sub_categoria"),
                    "tipo_marca":              _str(row, "tipo_marca"),
                    "umv":                     _str(row, "umv"),
                }
                match_keys = ("codigo_sub_categoria", "descricao_area")
                cache_artigo[cod] = upsert_get_id(
                    conn, "Artigo",
                    match={k: artigo_data[k] for k in match_keys},
                    extra={k: v for k, v in artigo_data.items() if k not in match_keys},
                )
            id_artigo = cache_artigo[cod]

            # -- Loja --
            nome_loja = _str(row, "loja")
            if nome_loja not in cache_loja:
                cache_loja[nome_loja] = upsert_get_id(conn, "Loja", match={"nome": nome_loja})
            id_loja = cache_loja[nome_loja]

            # -- Insignia --
            insignia_val = _str(row, "insignia")
            if insignia_val not in cache_insignia:
                cache_insignia[insignia_val] = upsert_get_id(
                    conn, "Insignia", match={"Insignia": insignia_val}
                )
            id_insignia = cache_insignia[insignia_val]

            # -- Gestor/Director --
            nome_dir = _str(row, "nome_director")
            nome_cm  = _str(row, "nome_category_manager")
            gestor_key = (nome_dir, nome_cm)
            if gestor_key not in cache_gestor:
                cache_gestor[gestor_key] = upsert_get_id(
                    conn, "Gestor_Diretor",
                    match={"nome_director": nome_dir, "nome_category_manager": nome_cm},
                )
            id_gestor = cache_gestor[gestor_key]

            # -- cabaz_semanal (idempotente) --
            exists = conn.execute(
                text(
                    'SELECT id FROM "cabaz_semanal" '
                    'WHERE "idArtigo"=:a AND "idSemana"=:s '
                    'AND "idLoja"=:l AND "idInsignia"=:i'
                ),
                {"a": id_artigo, "s": id_semana, "l": id_loja, "i": id_insignia},
            ).fetchone()

            if exists:
                skipped += 1
                continue

            obs = _str(row, "observacoes") if "observacoes" in row.index else None

            conn.execute(
                text(
                    'INSERT INTO "cabaz_semanal" '
                    '("idGestor_Diretor","idArtigo","idSemana","idLoja","idInsignia",'
                    '"pvp_prateleira","pvp_promo","observacoes","promo") '
                    'VALUES (:g,:a,:s,:l,:i,NULL,NULL,:obs,0)'
                ),
                {"g": id_gestor, "a": id_artigo, "s": id_semana,
                 "l": id_loja,   "i": id_insignia, "obs": obs},
            )
            inserted += 1

    log.info(f"Concluído — inseridos: {inserted} | já existiam: {skipped}")
    return {"inserted": inserted, "skipped": skipped}


def _str(row, col: str):
    val = row.get(col)
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return None
    s = str(val).strip()
    return s if s else None


def _int(row, col: str):
    val = row.get(col)
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return None
    try:
        return int(val)
    except (ValueError, TypeError):
        return None


def main():
    parser = argparse.ArgumentParser(
        description="Popula cabaz_semanal a partir de um Excel."
    )
    parser.add_argument("--file",      required=True, help="Caminho para o .xlsx")
    parser.add_argument("--sheet",     required=True, help="Nome da folha Excel")
    parser.add_argument(
        "--db-url", required=True,
        help="SQLAlchemy URL, ex: postgresql://user:pass@localhost/db",
    )
    parser.add_argument(
        "--id-semana", type=int, required=True,
        help="ID do registo na tabela Semana (fornecido pela aplicação)",
    )
    parser.add_argument(
        "--dry-run", action="store_true",
        help="Apenas lê e mostra os dados sem escrever na BD",
    )

    args = parser.parse_args()

    try:
        result = populate(
            filepath=args.file,
            sheet_name=args.sheet,
            db_url=args.db_url,
            id_semana=args.id_semana,
            dry_run=args.dry_run,
        )
        print(result)
    except Exception as exc:
        log.error(f"Erro: {exc}")
        sys.exit(1)


if __name__ == "__main__":
    main()
