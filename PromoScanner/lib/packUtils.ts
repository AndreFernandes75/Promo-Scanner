export const ALLOWED_PACKS = [
  "UN",
  "PACK2",
  "PACK3",
  "PACK4",
  "PACK5",
  "PACK6",
  "PACK7",
  "PACK8",
  "PACK12",
  "PACK24",
  "PACK36",
] as const;

export type AllowedPack = (typeof ALLOWED_PACKS)[number];

/**
 * Infecciona o pack padrão a partir da descrição do artigo.
 * 
 * Regras:
 * 1. Expressões como "PACK 4", "PACK4", "PACK 6", "TRIPACK", "BIPACK", etc.
 * 2. Multiplicadores de UN (Fraldas, Toalhitas, Guardanapos, Sacos, etc.): "3X64UN", "4X20UN", "2X90UN" -> PACK3, PACK4, PACK2
 * 3. Padrão Multipack geral NxM: "4X100G", "6X33CL", "12X100G", "24X25CL", "36X25CL", "8X1L" -> PACK4, PACK6, PACK12, etc.
 * 4. Artigos individuais (1L, KG, 500G) ou unidades simples sem multiplicador ("62UN", "90UN") -> estritamente "UN" (PACK1 não existe).
 */
export function detectPackFromDescription(desc: string | null | undefined): string {
  if (!desc || typeof desc !== "string") {
    return "UN";
  }

  const s = desc.toUpperCase().trim();
  if (!s) return "UN";

  // 1. Prefixos específicos TRIPACK / BIPACK / DUOPACK
  if (/\bTRIPACK\b/.test(s)) return "PACK3";
  if (/\b(BIPACK|DUOPACK)\b/.test(s)) return "PACK2";

  // 2. "PACK N" explícito (ex.: "PACK4", "PACK 4", "PACK 4UN", "PACK 12", "PAKC12")
  const mPack = s.match(/\bPA[CK]{1,2}\s*(\d+)(?:[A-Z]+)?\b/);
  if (mPack) {
    const num = parseInt(mPack[1], 10);
    const candidate = `PACK${num}`;
    if (ALLOWED_PACKS.includes(candidate as AllowedPack)) {
      return candidate;
    }
  }

  // 3. Fraldas, Guardanapos, Toalhitas, Sacos: multiplicador com UN (ex.: 3X64UN, 4X20UN, 2X90UN, 4X54 UN, 4X60 UNI.)
  const mUnMulti = s.match(/\b(\d+)\s*[xX*]\s*(\d+(?:[.,]\d+)?)\s*(?:UN|UD|UNI|UNID|UNIDADES)\b/);
  if (mUnMulti) {
    const num = parseInt(mUnMulti[1], 10);
    const candidate = `PACK${num}`;
    if (ALLOWED_PACKS.includes(candidate as AllowedPack)) {
      return candidate;
    }
  }

  // 4. Multipack NxM geral (ex.: 6X33CL, 4X125G, 12X100G, 24X25CL, 36X25CL, 8X1L, 2X100G)
  // Excluir dimensões físicas (ex.: 60X90CM, 45*60CM)
  const mNxM = s.match(/\b(\d+)\s*[xX*]\s*(\d+(?:[.,]\d+)?)\s*(G|KG|GR|ML|CL|L|LT|LTR|DOSE|DOSES|CAPS|AMP)?\b/);
  if (mNxM) {
    const unit = (mNxM[3] || "").trim();
    if (!["CM", "MM", "M"].includes(unit)) {
      const num = parseInt(mNxM[1], 10);
      const candidate = `PACK${num}`;
      if (ALLOWED_PACKS.includes(candidate as AllowedPack)) {
        return candidate;
      }
    }
  }

  // 5. Nx simples (ex.: "CERVEJA 24X25" ou "4X 100")
  const mSimpleNx = s.match(/\b(\d+)\s*[xX*]\s*\d+\b/);
  if (mSimpleNx) {
    const num = parseInt(mSimpleNx[1], 10);
    const candidate = `PACK${num}`;
    if (ALLOWED_PACKS.includes(candidate as AllowedPack)) {
      return candidate;
    }
  }

  // 6. Padrão para qualquer outro caso: estritamente "UN" (PACK1 não é hipótese)
  return "UN";
}
