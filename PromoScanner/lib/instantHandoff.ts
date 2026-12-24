export interface InstantStoreContext {
  cabazType: string | null;
  week: string | null;
  insignia: string | null;
  loja: string | null;
  basketId: string | null;
}

export interface InstantProductHandoff {
  id?: string;
  ean?: string;
  product: any;
  dictEntry?: any;
  storeContext?: InstantStoreContext | null;
  timestamp: number;
}

let pendingHandoff: InstantProductHandoff | null = null;

export function setInstantProductHandoff(payload: Omit<InstantProductHandoff, "timestamp">): void {
  pendingHandoff = {
    ...payload,
    timestamp: Date.now(),
  };
}

export function peekInstantProductHandoff(
  routeId?: string,
  routeEan?: string
): InstantProductHandoff | null {
  if (!pendingHandoff) return null;
  if (Date.now() - pendingHandoff.timestamp > 8000) {
    pendingHandoff = null;
    return null;
  }

  if (routeEan && String(routeEan).trim().length > 0) {
    const cleanRoute = String(routeEan).trim().replace(/^0+/, "");
    const cleanHand = String(pendingHandoff.ean || "").trim().replace(/^0+/, "");
    return cleanHand && cleanRoute === cleanHand ? pendingHandoff : null;
  }

  if (routeId && pendingHandoff.id && String(routeId) === String(pendingHandoff.id)) {
    return pendingHandoff;
  }

  return null;
}

export function consumeInstantProductHandoff(
  routeId?: string,
  routeEan?: string
): InstantProductHandoff | null {
  const matched = peekInstantProductHandoff(routeId, routeEan);
  if (matched) {
    pendingHandoff = null;
  }
  return matched;
}
