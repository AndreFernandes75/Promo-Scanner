export interface CompetitorAlternative {
  id?: number;
  ean: string;
  descricao: string;
  quantidadeLiquida: string;
  fatorConversao?: number | null;
}

const cleanCode = (val: any): string => String(val ?? "").trim();
const stripLeadingZeros = (val: string): string => val.replace(/^0+/, "");

export function getProductCompetitorEans(product: any): string[] {
  if (!product) return [];
  const seen = new Set<string>();
  const result: string[] = [];

  const addEan = (raw: any) => {
    const e = cleanCode(raw);
    if (!e) return;
    const normKey = stripLeadingZeros(e) || e;
    if (!seen.has(normKey)) {
      seen.add(normKey);
      result.push(e);
    }
  };

  const codArtigoNorm = stripLeadingZeros(cleanCode(product.codigoArtigo));

  if (product.ean && stripLeadingZeros(cleanCode(product.ean)) !== codArtigoNorm) {
    addEan(product.ean);
  }

  if (product.eansConcorrente) {
    for (const part of String(product.eansConcorrente).split(",")) {
      const trimmed = part.trim();
      if (trimmed && stripLeadingZeros(trimmed) !== codArtigoNorm) {
        addEan(trimmed);
      }
    }
  }

  if (product.alternativasConcorrente) {
    try {
      const parsed =
        typeof product.alternativasConcorrente === "string"
          ? JSON.parse(product.alternativasConcorrente)
          : product.alternativasConcorrente;
      if (Array.isArray(parsed)) {
        for (const alt of parsed) {
          if (alt?.ean && stripLeadingZeros(cleanCode(alt.ean)) !== codArtigoNorm) {
            addEan(alt.ean);
          }
        }
      }
    } catch {
      // ignore malformed JSON and fall back gracefully
    }
  }

  // Fallback if product.ean was equal to codigoArtigo and nothing else existed
  if (result.length === 0 && product.ean) {
    addEan(product.ean);
  }

  return result;
}

export function getCompetitorAlternatives(product: any): CompetitorAlternative[] {
  if (!product) return [];
  const result: CompetitorAlternative[] = [];
  const seen = new Set<string>();

  const pushAlt = (alt: CompetitorAlternative) => {
    const desc = cleanCode(alt.descricao);
    const ean = cleanCode(alt.ean);
    if (!desc && !ean) return;
    const dedupKey = `${desc.toUpperCase()}|${stripLeadingZeros(ean)}`;
    // Also avoid duplicating identical description when one entry had empty EAN and another had EAN
    const existingSameDescIdx = desc
      ? result.findIndex((r) => r.descricao.toUpperCase() === desc.toUpperCase())
      : -1;
    if (existingSameDescIdx >= 0) {
      if (!result[existingSameDescIdx].ean && ean) {
        result[existingSameDescIdx] = { ...result[existingSameDescIdx], ean };
      }
      if (!result[existingSameDescIdx].quantidadeLiquida && alt.quantidadeLiquida) {
        result[existingSameDescIdx] = {
          ...result[existingSameDescIdx],
          quantidadeLiquida: cleanCode(alt.quantidadeLiquida),
        };
      }
      return;
    }
    if (!seen.has(dedupKey)) {
      seen.add(dedupKey);
      result.push({
        id: alt.id,
        ean,
        descricao: desc,
        quantidadeLiquida: cleanCode(alt.quantidadeLiquida),
        fatorConversao:
          alt.fatorConversao !== undefined && alt.fatorConversao !== null
            ? Number(alt.fatorConversao)
            : null,
      });
    }
  };

  if (product.alternativasConcorrente) {
    try {
      const parsed =
        typeof product.alternativasConcorrente === "string"
          ? JSON.parse(product.alternativasConcorrente)
          : product.alternativasConcorrente;
      if (Array.isArray(parsed)) {
        const sorted = [...parsed].sort((a, b) => (Number(a?.id) || 0) - (Number(b?.id) || 0));
        for (const item of sorted) {
          if (item && (item.descricao || item.ean)) {
            pushAlt({
              id: item.id,
              ean: cleanCode(item.ean),
              descricao: cleanCode(item.descricao),
              quantidadeLiquida: cleanCode(item.quantidadeLiquida),
              fatorConversao: item.fatorConversao,
            });
          }
        }
      }
    } catch {
      // Fall back to splitting descricaoArtigoConcorrente
    }
  }

  if (result.length === 0 && product.descricaoArtigoConcorrente) {
    const parts = String(product.descricaoArtigoConcorrente)
      .split(/\s+\/\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const desc of parts) {
      pushAlt({
        ean: "",
        descricao: desc,
        quantidadeLiquida: parts.length === 1 ? cleanCode(product.quantidadeLiquida) : "",
        fatorConversao: null,
      });
    }
  }

  const allEans = getProductCompetitorEans(product);
  if (result.length === 1 && !result[0].ean && allEans.length === 1) {
    result[0].ean = allEans[0];
  }

  return result;
}

export function resolveScannedAlternative(
  product: any,
  scannedEan?: string | null,
  dictEntry?: any
): { matched: CompetitorAlternative | null; all: CompetitorAlternative[] } {
  const all = getCompetitorAlternatives(product);
  if (all.length === 0) return { matched: null, all };
  if (all.length === 1) return { matched: all[0], all };

  const targetEan = cleanCode(scannedEan);
  const cleanTarget = stripLeadingZeros(targetEan);

  if (cleanTarget) {
    // 1. Direct EAN match on alternative
    const byEan = all.find(
      (alt) => alt.ean && (alt.ean === targetEan || stripLeadingZeros(alt.ean) === cleanTarget)
    );
    if (byEan) {
      return { matched: byEan, all };
    }

    // 2. Match via offline dictionary entry name when legacy relation row had null EAN
    const dictName = cleanCode(dictEntry?.nome).toUpperCase();
    if (dictName && !dictName.includes(" / ")) {
      const byDictName = all.find(
        (alt) => alt.descricao && alt.descricao.toUpperCase() === dictName
      );
      if (byDictName) {
        return {
          matched: {
            ...byDictName,
            ean: byDictName.ean || targetEan,
            quantidadeLiquida: byDictName.quantidadeLiquida || cleanCode(dictEntry?.conteudo),
          },
          all,
        };
      }
    }
  }

  return { matched: null, all };
}
