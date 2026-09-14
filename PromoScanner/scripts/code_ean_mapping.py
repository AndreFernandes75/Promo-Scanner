#!/usr/bin/env python3
"""Lookup de EAN em Excel/CSV para preencher dados de formulário.

Exemplo de uso:
	python scripts/code_ean_mapping.py --excel EANs_CNT.xlsx --ean 5601234567890 --json
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import unicodedata
from pathlib import Path
from typing import Any


EAN_ALIASES = {
	"ean",
	"ean13",
	"codigoean",
	"codigoean13",
	"codigobarras",
	"codigodebarras",
	"gtin",
	"barcode",
}

ARTICLE_ALIASES = {
	"artigo",
	"descricao",
	"descricaoproduto",
	"designacao",
	"produto",
	"item",
}


def normalize_text(value: Any) -> str:
	if value is None:
		return ""
	text = str(value).strip().lower()
	text = unicodedata.normalize("NFKD", text)
	text = "".join(char for char in text if not unicodedata.combining(char))
	return "".join(char for char in text if char.isalnum())


def normalize_ean(value: Any) -> str:
	if value is None:
		return ""
	return "".join(char for char in str(value) if char.isdigit())


def detect_column(headers: list[str], aliases: set[str]) -> int:
	for index, header in enumerate(headers):
		if normalize_text(header) in aliases:
			return index
	return -1


def resolve_column_index(headers: list[str], explicit_name: str | None, aliases: set[str]) -> int:
	if explicit_name:
		normalized_explicit = normalize_text(explicit_name)
		for index, header in enumerate(headers):
			if normalize_text(header) == normalized_explicit:
				return index
		return -1
	return detect_column(headers, aliases)


def read_rows_from_csv(file_path: Path) -> tuple[list[str], list[list[str]]]:
	with file_path.open("r", encoding="utf-8-sig", newline="") as csv_file:
		reader = csv.reader(csv_file)
		rows = list(reader)
	if not rows:
		raise ValueError("Ficheiro CSV sem conteúdo.")
	headers = [str(col) for col in rows[0]]
	data_rows = rows[1:]
	return headers, data_rows


def read_rows_from_xlsx(file_path: Path, sheet_name: str | None) -> tuple[list[str], list[list[Any]]]:
	try:
		from openpyxl import load_workbook
	except ImportError as exc:
		raise RuntimeError(
			"Para ler .xlsx instala openpyxl: pip install openpyxl"
		) from exc

	workbook = load_workbook(filename=file_path, read_only=True, data_only=True)

	if sheet_name:
		if sheet_name not in workbook.sheetnames:
			available = ", ".join(workbook.sheetnames)
			raise ValueError(f"Folha '{sheet_name}' não existe. Disponíveis: {available}")
		worksheet = workbook[sheet_name]
	else:
		worksheet = workbook[workbook.sheetnames[0]]

	rows_iter = worksheet.iter_rows(values_only=True)
	try:
		header_row = next(rows_iter)
	except StopIteration as exc:
		raise ValueError("Ficheiro Excel sem linhas.") from exc

	headers = ["" if col is None else str(col) for col in header_row]
	data_rows = [list(row) for row in rows_iter]
	return headers, data_rows


def load_sheet_data(file_path: Path, sheet_name: str | None = None) -> tuple[list[str], list[list[Any]]]:
	suffix = file_path.suffix.lower()
	if suffix == ".csv":
		return read_rows_from_csv(file_path)
	if suffix == ".xlsx":
		return read_rows_from_xlsx(file_path, sheet_name)
	raise ValueError("Formato não suportado. Usa .xlsx ou .csv")


def lookup_article_by_ean(
	file_path: Path,
	ean: str,
	sheet_name: str | None = None,
	ean_column: str | None = None,
	article_column: str | None = None,
) -> dict[str, Any] | None:
	headers, data_rows = load_sheet_data(file_path, sheet_name)

	ean_idx = resolve_column_index(headers, ean_column, EAN_ALIASES)
	article_idx = resolve_column_index(headers, article_column, ARTICLE_ALIASES)

	if ean_idx < 0:
		raise ValueError(
			f"Não encontrei coluna EAN. Cabeçalhos encontrados: {headers}"
		)
	if article_idx < 0:
		raise ValueError(
			f"Não encontrei coluna Artigo/Descrição. Cabeçalhos encontrados: {headers}"
		)

	target_ean = normalize_ean(ean)
	if not target_ean:
		raise ValueError("EAN inválido: sem dígitos.")

	for line_number, row in enumerate(data_rows, start=2):
		if ean_idx >= len(row):
			continue
		candidate = normalize_ean(row[ean_idx])
		if candidate == target_ean:
			article_value = row[article_idx] if article_idx < len(row) else ""
			row_dict: dict[str, Any] = {
				str(headers[i]): (row[i] if i < len(row) else "")
				for i in range(len(headers))
			}
			return {
				"line": line_number,
				"ean": target_ean,
				"artigo": "" if article_value is None else str(article_value),
				"row": row_dict,
			}

	return None


def build_parser() -> argparse.ArgumentParser:
	parser = argparse.ArgumentParser(
		description="Procura um EAN numa folha Excel/CSV e devolve a coluna artigo."
	)
	parser.add_argument("--excel", required=True, help="Caminho para .xlsx ou .csv")
	parser.add_argument("--ean", required=True, help="Código EAN a procurar")
	parser.add_argument("--sheet", default=None, help="Nome da folha (opcional)")
	parser.add_argument(
		"--ean-column",
		default=None,
		help="Nome exato da coluna EAN (opcional)",
	)
	parser.add_argument(
		"--article-column",
		default=None,
		help="Nome exato da coluna do artigo/descrição (opcional)",
	)
	parser.add_argument(
		"--json",
		action="store_true",
		help="Imprime resultado em JSON (bom para integração com form)",
	)
	return parser


def main() -> int:
	parser = build_parser()
	args = parser.parse_args()

	file_path = Path(args.excel)
	if not file_path.exists():
		print(f"Ficheiro não encontrado: {file_path}", file=sys.stderr)
		return 2

	try:
		result = lookup_article_by_ean(
			file_path=file_path,
			ean=args.ean,
			sheet_name=args.sheet,
			ean_column=args.ean_column,
			article_column=args.article_column,
		)
	except (ValueError, RuntimeError) as exc:
		print(str(exc), file=sys.stderr)
		return 1

	if result is None:
		print(
			json.dumps(
				{"found": False, "ean": normalize_ean(args.ean), "artigo": None},
				ensure_ascii=False,
			)
			if args.json
			else f"EAN não encontrado: {normalize_ean(args.ean)}"
		)
		return 0

	payload = {
		"found": True,
		"ean": result["ean"],
		"artigo": result["artigo"],
		"line": result["line"],
		"row": result["row"],
	}
	if args.json:
		print(json.dumps(payload, ensure_ascii=False))
	else:
		print(f"EAN: {payload['ean']}")
		print(f"Artigo: {payload['artigo']}")
		print(f"Linha: {payload['line']}")
	return 0


if __name__ == "__main__":
	raise SystemExit(main())
