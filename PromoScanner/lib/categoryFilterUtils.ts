export interface CategoryNodeRule {
  area: string | null;
  divisao: string | null;
  familia: string | null;
  categoria: string | null;
}

export interface CategoryHierarchyCursor {
  area: string | null;
  divisao: string | null;
  familia: string | null;
}

export interface StoredCategoryFilter {
  area?: string | null;
  divisao?: string | null;
  familia?: string | null;
  categoria?: string | null;
  selections?: CategoryNodeRule[];
  cursor?: CategoryHierarchyCursor;
  multiSelectActive?: boolean;
}

export const normCat = (s: any): string => String(s ?? "").trim();

export const normAreaKey = (s: any): string => {
  const v = normCat(s);
  if (!v) return "";
  return v.toUpperCase() === "OUTROS" ? "Outros" : v;
};

export function normalizeCategoryRule(rule: Partial<CategoryNodeRule> | null | undefined): CategoryNodeRule {
  if (!rule) {
    return { area: null, divisao: null, familia: null, categoria: null };
  }
  const area = rule.area ? normAreaKey(rule.area) : null;
  const divisao = rule.divisao ? normCat(rule.divisao) : null;
  const familia = rule.familia ? normCat(rule.familia) : null;
  const categoria = rule.categoria ? normCat(rule.categoria) : null;
  return {
    area: area || null,
    divisao: divisao || null,
    familia: familia || null,
    categoria: categoria || null,
  };
}

export function isNonEmptyRule(rule: CategoryNodeRule | null | undefined): boolean {
  if (!rule) return false;
  return Boolean(rule.area || rule.divisao || rule.familia || rule.categoria);
}

export function getCategoryRuleKey(rule: CategoryNodeRule): string {
  const r = normalizeCategoryRule(rule);
  return `${(r.area || "").toUpperCase()}|${r.divisao || ""}|${r.familia || ""}|${r.categoria || ""}`;
}

export function categoryRuleEquals(a: CategoryNodeRule, b: CategoryNodeRule): boolean {
  return getCategoryRuleKey(a) === getCategoryRuleKey(b);
}

/**
 * Returns true when `ancestor` covers `descendant` (including when both are identical).
 */
export function categoryRuleCovers(ancestor: CategoryNodeRule, descendant: CategoryNodeRule): boolean {
  const a = normalizeCategoryRule(ancestor);
  const d = normalizeCategoryRule(descendant);
  if (!isNonEmptyRule(a) || !isNonEmptyRule(d)) return false;

  if (a.area) {
    if (!d.area || a.area.toUpperCase() !== d.area.toUpperCase()) return false;
  }
  if (a.divisao) {
    if (!d.divisao || a.divisao !== d.divisao) return false;
  }
  if (a.familia) {
    if (!d.familia || a.familia !== d.familia) return false;
  }
  if (a.categoria) {
    if (!d.categoria || a.categoria !== d.categoria) return false;
  }
  return true;
}

export function extractRulesFromFilter(catFilter: any): CategoryNodeRule[] {
  if (!catFilter) return [];
  if (Array.isArray(catFilter.selections) && catFilter.selections.length > 0) {
    const seen = new Set<string>();
    const out: CategoryNodeRule[] = [];
    for (const raw of catFilter.selections) {
      const r = normalizeCategoryRule(raw);
      if (!isNonEmptyRule(r)) continue;
      const key = getCategoryRuleKey(r);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(r);
      }
    }
    return out;
  }
  const single = normalizeCategoryRule(catFilter);
  return isNonEmptyRule(single) ? [single] : [];
}

export function hasActiveCategoryFilter(catFilter: any, legacyCategory?: string | null): boolean {
  if (extractRulesFromFilter(catFilter).length > 0) return true;
  return Boolean(legacyCategory && normCat(legacyCategory));
}

export function matchesSingleCategoryRule(item: any, rule: CategoryNodeRule): boolean {
  if (!item || !isNonEmptyRule(rule)) return false;
  if (rule.area) {
    if (normCat(item.descricaoArea).toUpperCase() !== rule.area.toUpperCase()) return false;
  }
  if (rule.divisao) {
    if (normCat(item.descricaoDivisao) !== rule.divisao) return false;
  }
  if (rule.familia) {
    if (normCat(item.descricaoFamilia) !== rule.familia) return false;
  }
  if (rule.categoria) {
    if (normCat(item.descricaoCategoria) !== rule.categoria) return false;
  }
  return true;
}

export function matchesCategoryFilter(
  item: any,
  catFilter: any,
  legacyCategory?: string | null
): boolean {
  const rules = extractRulesFromFilter(catFilter);
  if (rules.length > 0) {
    return rules.some((rule) => matchesSingleCategoryRule(item, rule));
  }
  const cat = normCat(legacyCategory);
  if (cat) {
    const upper = cat.toUpperCase();
    return (
      normCat(item?.descricaoArea).toUpperCase() === upper ||
      normCat(item?.descricaoDivisao).toUpperCase() === upper ||
      normCat(item?.descricaoFamilia).toUpperCase() === upper ||
      normCat(item?.descricaoCategoria).toUpperCase() === upper
    );
  }
  return true;
}

export type RuleSelectionState = "none" | "selected" | "included_by_parent" | "partial_children";

export function getRuleSelectionState(
  rules: CategoryNodeRule[],
  candidate: CategoryNodeRule
): RuleSelectionState {
  const normCandidate = normalizeCategoryRule(candidate);
  if (!isNonEmptyRule(normCandidate) || rules.length === 0) return "none";

  for (const r of rules) {
    if (categoryRuleEquals(r, normCandidate)) {
      return "selected";
    }
    if (categoryRuleCovers(r, normCandidate)) {
      return "included_by_parent";
    }
  }

  for (const r of rules) {
    if (categoryRuleCovers(normCandidate, r)) {
      return "partial_children";
    }
  }

  return "none";
}

function expandDirectChildren(parent: CategoryNodeRule, articles: any[]): CategoryNodeRule[] {
  const p = normalizeCategoryRule(parent);
  if (p.area && !p.divisao) {
    const divisoes = Array.from(
      new Set(
        articles
          .filter((item) => matchesSingleCategoryRule(item, p))
          .map((item) => normCat(item.descricaoDivisao))
          .filter(Boolean)
      )
    ).sort();
    return divisoes.map((d) => ({ area: p.area, divisao: d, familia: null, categoria: null }));
  }
  if (p.area && p.divisao && !p.familia) {
    const familias = Array.from(
      new Set(
        articles
          .filter((item) => matchesSingleCategoryRule(item, p))
          .map((item) => normCat(item.descricaoFamilia))
          .filter(Boolean)
      )
    ).sort();
    return familias.map((f) => ({ area: p.area, divisao: p.divisao, familia: f, categoria: null }));
  }
  if (p.area && p.divisao && p.familia && !p.categoria) {
    const categorias = Array.from(
      new Set(
        articles
          .filter((item) => matchesSingleCategoryRule(item, p))
          .map((item) => normCat(item.descricaoCategoria))
          .filter(Boolean)
      )
    ).sort();
    return categorias.map((c) => ({
      area: p.area,
      divisao: p.divisao,
      familia: p.familia,
      categoria: c,
    }));
  }
  return [];
}

function removeTargetFromCoveringRule(
  coveringRule: CategoryNodeRule,
  target: CategoryNodeRule,
  articles: any[]
): CategoryNodeRule[] {
  if (categoryRuleEquals(coveringRule, target)) {
    return [];
  }
  const children = expandDirectChildren(coveringRule, articles);
  if (children.length === 0) {
    return [];
  }
  const result: CategoryNodeRule[] = [];
  for (const child of children) {
    if (categoryRuleEquals(child, target)) {
      continue;
    } else if (categoryRuleCovers(child, target)) {
      result.push(...removeTargetFromCoveringRule(child, target, articles));
    } else {
      result.push(child);
    }
  }
  return result;
}

/**
 * Toggles `target` inside `currentRules`:
 * - If `target` (or an ancestor covering `target`) is currently selected, unselects `target`
 *   (splitting any covering ancestor into its remaining sibling nodes).
 * - Otherwise, adds `target` and collapses any narrower descendant rules already covered by `target`.
 */
export function toggleCategoryRule(
  currentRules: CategoryNodeRule[],
  target: CategoryNodeRule,
  articles: any[] = []
): CategoryNodeRule[] {
  const normTarget = normalizeCategoryRule(target);
  if (!isNonEmptyRule(normTarget)) return currentRules;

  const state = getRuleSelectionState(currentRules, normTarget);

  if (state === "selected" || state === "included_by_parent") {
    const next: CategoryNodeRule[] = [];
    for (const r of currentRules) {
      if (categoryRuleEquals(r, normTarget)) {
        continue;
      } else if (categoryRuleCovers(r, normTarget)) {
        next.push(...removeTargetFromCoveringRule(r, normTarget, articles));
      } else {
        next.push(r);
      }
    }
    return deduplicateCategoryRules(next);
  }

  // Selecting target (either from "none" or "partial_children"):
  // remove any narrower descendants covered by normTarget, then append normTarget.
  const withoutDescendants = currentRules.filter((r) => !categoryRuleCovers(normTarget, r));
  return deduplicateCategoryRules([...withoutDescendants, normTarget]);
}

export function deduplicateCategoryRules(rules: CategoryNodeRule[]): CategoryNodeRule[] {
  const seen = new Set<string>();
  const unique: CategoryNodeRule[] = [];
  for (const raw of rules) {
    const r = normalizeCategoryRule(raw);
    if (!isNonEmptyRule(r)) continue;
    const key = getCategoryRuleKey(r);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(r);
    }
  }
  // Remove rules already covered by another broader rule in the list
  return unique.filter(
    (candidate, idx) =>
      !unique.some((other, otherIdx) => otherIdx !== idx && categoryRuleCovers(other, candidate))
  );
}

export function countMatchingArticles(
  articles: any[],
  rules: CategoryNodeRule[]
): { total: number; collected: number } {
  if (!articles || articles.length === 0 || !rules || rules.length === 0) {
    return { total: 0, collected: 0 };
  }
  let total = 0;
  let collected = 0;
  for (const p of articles) {
    if (rules.some((r) => matchesSingleCategoryRule(p, r))) {
      total++;
      if (p.recolhido) collected++;
    }
  }
  return { total, collected };
}

export function getCategoryRuleLeafLabel(rule: CategoryNodeRule): string {
  const r = normalizeCategoryRule(rule);
  return r.categoria || r.familia || r.divisao || r.area || "";
}

export function formatCategoryRulesSummary(
  catFilter: any,
  legacyCategory?: string | null,
  maxVisible = 3
): { count: number; label: string; isMulti: boolean } {
  const rules = extractRulesFromFilter(catFilter);
  if (rules.length === 0) {
    const legacy = normCat(legacyCategory);
    return legacy
      ? { count: 1, label: legacy, isMulti: false }
      : { count: 0, label: "", isMulti: false };
  }
  const labels = rules.map(getCategoryRuleLeafLabel).filter(Boolean);
  if (labels.length <= 1) {
    return { count: labels.length, label: labels[0] || "", isMulti: false };
  }
  const visible = labels.slice(0, maxVisible).join(" + ");
  const extra = labels.length - maxVisible;
  return {
    count: labels.length,
    label: extra > 0 ? `${visible} (+${extra})` : visible,
    isMulti: true,
  };
}

export function buildStoredCategoryFilter(
  rules: CategoryNodeRule[],
  cursor?: CategoryHierarchyCursor,
  multiSelectActive = false
): StoredCategoryFilter | null {
  const cleanRules = deduplicateCategoryRules(rules);
  if (cleanRules.length === 0) return null;

  if (cleanRules.length === 1) {
    const only = cleanRules[0];
    return {
      area: only.area,
      divisao: only.divisao,
      familia: only.familia,
      categoria: only.categoria,
      selections: cleanRules,
      cursor: cursor || {
        area: only.area,
        divisao: only.divisao,
        familia: only.familia,
      },
      multiSelectActive,
    };
  }

  return {
    area: cleanRules[0].area,
    divisao: null,
    familia: null,
    categoria: null,
    selections: cleanRules,
    cursor,
    multiSelectActive: true,
  };
}
