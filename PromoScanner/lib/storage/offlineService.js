import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiFetch } from "../services/api";
import {
  getSelectedBasketId,
  getSelectedWeek,
  getSelectedInsignia,
  getSelectedLoja,
  getHiddenSubmittedStores,
} from "./selectionService";

const PENDING_SYNC_KEY = "pending_sync_collections";
const CACHED_PRODUCTS_PREFIX = "cached_products_";
const STORE_PROGRESS_PREFIX = "store_progress_";

const normalizeSyncItem = (item) => {
  if (!item || typeof item !== "object") return item;
  const normalized = { ...item };

  // Locally created items may have temporary negative IDs that backend APIs reject.
  if (typeof normalized.id === "number" && normalized.id < 0) {
    delete normalized.id;
  }

  return normalized;
};

const buildSyncErrorMessage = async (response, fallbackMessage) => {
  let detail = "";
  try {
    const raw = await response.text();
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        detail = parsed?.message || parsed?.error || raw;
      } catch {
        detail = raw;
      }
    }
  } catch {
    // ignore parsing issues and keep fallback
  }

  if (detail) {
    return `${fallbackMessage} (HTTP ${response.status}): ${detail}`;
  }
  return `${fallbackMessage} (HTTP ${response.status})`;
};

const getUsername = async () => {
  try {
    return (await AsyncStorage.getItem("logged_in_username")) || "default";
  } catch {
    return "default";
  }
};

const getPendingSyncKey = async () => {
  const username = await getUsername();
  return `${PENDING_SYNC_KEY}_${username}`;
};

const getProductIdentity = (item) => String(item.codigoArtigo ?? item.id ?? "");
const getCollectionStorageKey = (item) =>
  [item.semana, item.insignia, item.loja, item.numeroCabaz || "", getProductIdentity(item)]
    .map((value) => String(value ?? "").trim())
    .join("|");

// Product lists are duplicated per store for offline use. Keep only fields
// consumed by the collection screens so several stores fit in AsyncStorage.
const compactProduct = (product) => {
  const fields = [
    "id", "semana", "codigoArtigo", "descricaoArtigo",
    "descricaoArtigoConcorrente", "descricaoArea", "descricaoDivisao", "descricaoFamilia", "descricaoCategoria", "quantidadeLiquida",
    "umv", "tipoMarca", "insignia", "loja", "precoRegular",
    "precoPromocao", "temPromocao", "ean", "conteudoLiquido",
    "observacoes", "recolhido", "dataRecolha", "diaRecolha",
    "pesoVariavel", "pesoVariavelPermitido", "cabazSemanalId", "numeroCabaz", "descricaoCabaz", "historicoReg", "historicoPromo",
    "semEtiqueta", "naoEncontrado", "alternativasConcorrente", "eansConcorrente"
  ];
  return Object.fromEntries(
    fields
      .filter((field) => product[field] !== undefined && product[field] !== null)
      .map((field) => [field, product[field]]),
  );
};

const compactExistingProductCaches = async () => {
  const keys = (await AsyncStorage.getAllKeys()).filter((key) =>
    key.startsWith(CACHED_PRODUCTS_PREFIX),
  );

  for (const key of keys) {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) continue;
    const compacted = JSON.stringify(JSON.parse(raw).map(compactProduct));

    // Remove the large value first so SQLite has room for its replacement.
    await AsyncStorage.removeItem(key);
    await AsyncStorage.setItem(key, compacted);
  }
};

const recoverStorageFromFull = async () => {
  try {
    // 1. Immediately drop redundant unindexed dictionary if present (~1.8 MB)
    await AsyncStorage.removeItem("offlineDictionary");

    // 2. Remove caches of OTHER weeks to free space without affecting current store
    const currentWeek = await getSelectedWeek();
    const allKeys = await AsyncStorage.getAllKeys();
    const obsoleteKeys = allKeys.filter(
      (key) =>
        (key.startsWith(CACHED_PRODUCTS_PREFIX) || key.startsWith(STORE_PROGRESS_PREFIX)) &&
        currentWeek &&
        !key.includes(currentWeek),
    );
    if (obsoleteKeys.length > 0) {
      await AsyncStorage.multiRemove(obsoleteKeys);
    }
  } catch (e) {
    console.warn("Storage recovery warning:", e);
  }
};

// Get list of pending collections to upload
export const getPendingCollections = async () => {
  try {
    const syncKey = await getPendingSyncKey();
    const data = await AsyncStorage.getItem(syncKey);
    return data ? JSON.parse(data) : {};
  } catch (e) {
    console.error("Error getting pending collections:", e);
    return {};
  }
};

// Save a collection locally (offline-first)
export const saveCollectionLocally = async (item) => {
  try {
    const pending = await getPendingCollections();
    pending[getCollectionStorageKey(item)] = {
      ...item,
      recolhido: true,
      dataRecolha: new Date().toISOString(),
    };
    const syncKey = await getPendingSyncKey();
    try {
      await AsyncStorage.setItem(syncKey, JSON.stringify(pending));
    } catch (e) {
      if (!String(e?.message || e).includes("SQLITE_FULL")) throw e;
      await recoverStorageFromFull();
      await AsyncStorage.setItem(syncKey, JSON.stringify(pending));
    }
    
    // Also update any cached product lists so the offline UI reflects the collected status immediately
    await updateCachedProductStatus(item.id, true, item);
  } catch (e) {
    console.error("Error saving collection locally:", e);
  }
};

// Save pending collections dictionary directly
export const savePendingCollections = async (pending) => {
  try {
    const syncKey = await getPendingSyncKey();
    await AsyncStorage.setItem(syncKey, JSON.stringify(pending));
  } catch (e) {
    console.error("Error saving pending collections:", e);
  }
};

// Remove only the collection that was successfully synchronized. The numeric
// key is also removed for compatibility with queues created by older versions.
export const removePendingCollection = async (item) => {
  const pending = await getPendingCollections();
  delete pending[getCollectionStorageKey(item)];
  delete pending[item.id];
  const syncKey = await getPendingSyncKey();
  await AsyncStorage.setItem(syncKey, JSON.stringify(pending));
};

// Sync pending collections to backend
export const syncPendingCollections = async () => {
  try {
    const pending = await getPendingCollections();
    // Filter duplicates by item.id
    const uniqueMap = {};
    for (const [key, value] of Object.entries(pending)) {
      if (value && value.id !== undefined) {
        uniqueMap[value.id] = value;
      }
    }
    const items = Object.values(uniqueMap)
      .map(normalizeSyncItem)
      .filter((item) => item?.semana && item?.insignia && item?.loja);
    if (items.length === 0) {
      return { success: true, count: 0 };
    }
    
    const response = await apiFetch("/api/cabaz/bulk", {
      method: "POST",
      body: JSON.stringify(items),
      timeout: 15000,
      retries: 1,
    });
    
    if (response.ok) {
      const syncKey = await getPendingSyncKey();
      await AsyncStorage.removeItem(syncKey);
      return { success: true, count: items.length };
    } else {
      const message = await buildSyncErrorMessage(
        response,
        "Failed to sync to server",
      );
      throw new Error(message);
    }
  } catch (e) {
    console.warn("Sync warning:", e);
    return { success: false, error: e.message };
  }
};

/**
 * Deduplicate articles by unique identity (EAN, article code, or ID),
 * merging duplicates and keeping the most complete / recently collected data.
 * @param {Array<any>} items
 * @returns {Array<any>}
 */
export const deduplicateArticles = (items) => {
  if (!items || !Array.isArray(items)) return [];

  const uniqueArticles = [];
  const keyToIndex = new Map();

  for (const item of items) {
    if (!item) continue;
    const cleanEan = item.ean ? String(item.ean).trim().replace(/^0+/, "") : "";
    const cleanCod = item.codigoArtigo ? String(item.codigoArtigo).trim().replace(/^0+/, "") : "";
    const rawId = item.id !== undefined && item.id !== null ? String(item.id).trim() : "";

    if (!cleanEan && !cleanCod && !rawId) continue;

    // Check if any key already maps to an index in uniqueArticles
    let targetIndex = -1;
    if (cleanEan && keyToIndex.has(`ean_${cleanEan}`)) {
      targetIndex = keyToIndex.get(`ean_${cleanEan}`);
    } else if (cleanCod && keyToIndex.has(`cod_${cleanCod}`)) {
      targetIndex = keyToIndex.get(`cod_${cleanCod}`);
    } else if (rawId && keyToIndex.has(`id_${rawId}`)) {
      targetIndex = keyToIndex.get(`id_${rawId}`);
    }

    if (targetIndex !== -1) {
      // Merge into existing article at targetIndex
      const existing = uniqueArticles[targetIndex];

      const isIncomingPreferred =
        (!existing.recolhido && item.recolhido) ||
        (typeof existing.id === "number" && existing.id < 0 && typeof item.id === "number" && item.id > 0) ||
        (item.dataRecolha && (!existing.dataRecolha || new Date(item.dataRecolha) > new Date(existing.dataRecolha)));

      const merged = isIncomingPreferred
        ? { ...existing, ...item }
        : { ...item, ...existing };

      uniqueArticles[targetIndex] = merged;

      // Update index pointers for identifiers of both items
      const existingCleanEan = existing.ean ? String(existing.ean).trim().replace(/^0+/, "") : "";
      const existingCleanCod = existing.codigoArtigo ? String(existing.codigoArtigo).trim().replace(/^0+/, "") : "";
      const existingRawId = existing.id !== undefined && existing.id !== null ? String(existing.id).trim() : "";

      if (cleanEan) keyToIndex.set(`ean_${cleanEan}`, targetIndex);
      if (cleanCod) keyToIndex.set(`cod_${cleanCod}`, targetIndex);
      if (rawId) keyToIndex.set(`id_${rawId}`, targetIndex);
      if (existingCleanEan) keyToIndex.set(`ean_${existingCleanEan}`, targetIndex);
      if (existingCleanCod) keyToIndex.set(`cod_${existingCleanCod}`, targetIndex);
      if (existingRawId) keyToIndex.set(`id_${existingRawId}`, targetIndex);
    } else {
      // New unique article
      const newIndex = uniqueArticles.length;
      uniqueArticles.push({ ...item });

      if (cleanEan) keyToIndex.set(`ean_${cleanEan}`, newIndex);
      if (cleanCod) keyToIndex.set(`cod_${cleanCod}`, newIndex);
      if (rawId) keyToIndex.set(`id_${rawId}`, newIndex);
    }
  }

  return uniqueArticles;
};

// Cache downloaded products for a store/week
export const mergePendingWithProducts = async (products, semana, insignia, loja, basketId) => {
  if (!products || !Array.isArray(products)) return products || [];
  try {
    const pending = await getPendingCollections();
    const seenIdentities = new Set();

    // Register all base products in seenIdentities so pending items don't duplicate them
    for (const p of products) {
      if (!p) continue;
      const pId = p.id !== undefined && p.id !== null ? String(p.id).trim() : "";
      const pCod = p.codigoArtigo ? String(p.codigoArtigo).trim() : "";
      const pEan = p.ean ? String(p.ean).trim() : "";
      const ident = getProductIdentity(p);
      if (ident) seenIdentities.add(ident);
      if (pCod) seenIdentities.add(pCod);
      if (pEan) seenIdentities.add(pEan);
      if (pId) seenIdentities.add(pId);
      const cleanCod = pCod.replace(/^0+/, "");
      if (cleanCod) seenIdentities.add(cleanCod);
      const cleanEan = pEan.replace(/^0+/, "");
      if (cleanEan) seenIdentities.add(cleanEan);
    }

    // Index pending items for this store
    const storePending = [];
    const pendingMap = new Map();

    for (const [key, item] of Object.entries(pending)) {
      if (item && item.semana === semana && item.insignia === insignia && item.loja === loja) {
        storePending.push(item);
        const ident = getProductIdentity(item);
        if (ident) pendingMap.set(ident, item);
        if (item.codigoArtigo) {
          const codStr = String(item.codigoArtigo).trim();
          pendingMap.set(codStr, item);
          const cleanCod = codStr.replace(/^0+/, "");
          if (cleanCod) pendingMap.set(cleanCod, item);
        }
        if (item.ean) {
          const eanStr = String(item.ean).trim();
          pendingMap.set(eanStr, item);
          const cleanEan = eanStr.replace(/^0+/, "");
          if (cleanEan) pendingMap.set(cleanEan, item);
        }
        if (item.id !== undefined && item.id !== null) {
          pendingMap.set(String(item.id).trim(), item);
        }
      }
    }

    const merged = products.map(p => {
      const pId = p.id !== undefined && p.id !== null ? String(p.id).trim() : "";
      const pCod = p.codigoArtigo ? String(p.codigoArtigo).trim() : "";
      const cleanCod = pCod.replace(/^0+/, "");
      const pEan = p.ean ? String(p.ean).trim() : "";
      const cleanEan = pEan.replace(/^0+/, "");
      const ident = getProductIdentity(p);

      // 1. Exact composite key
      const compositeKey = [semana, insignia, loja, basketId || "", ident]
        .map(v => String(v ?? "").trim())
        .join("|");
      let pendingItem = pending[compositeKey];

      // 2. Identity / Code / EAN map lookup
      if (!pendingItem) {
        pendingItem =
          (ident ? pendingMap.get(ident) : null) ||
          (pCod ? pendingMap.get(pCod) : null) ||
          (cleanCod ? pendingMap.get(cleanCod) : null) ||
          (pEan ? pendingMap.get(pEan) : null) ||
          (cleanEan ? pendingMap.get(cleanEan) : null) ||
          (pId ? pendingMap.get(pId) : null);
      }

      if (pendingItem) {
        if (ident) seenIdentities.add(ident);
        if (pCod) seenIdentities.add(pCod);
        if (cleanCod) seenIdentities.add(cleanCod);
        if (pEan) seenIdentities.add(pEan);
        if (cleanEan) seenIdentities.add(cleanEan);
        if (pId) seenIdentities.add(pId);
        return {
          ...p,
          ...pendingItem,
          recolhido: true
        };
      }
      return p;
    });

    // Also include any pending items for this store that were added offline and weren't in the base products list
    for (const pendingItem of storePending) {
      const pId = pendingItem.id !== undefined && pendingItem.id !== null ? String(pendingItem.id).trim() : "";
      const pCod = pendingItem.codigoArtigo ? String(pendingItem.codigoArtigo).trim() : "";
      const cleanCod = pCod.replace(/^0+/, "");
      const pEan = pendingItem.ean ? String(pendingItem.ean).trim() : "";
      const cleanEan = pEan.replace(/^0+/, "");
      const ident = getProductIdentity(pendingItem);

      if (
        (!ident || !seenIdentities.has(ident)) &&
        (!pCod || !seenIdentities.has(pCod)) &&
        (!cleanCod || !seenIdentities.has(cleanCod)) &&
        (!pEan || !seenIdentities.has(pEan)) &&
        (!cleanEan || !seenIdentities.has(cleanEan)) &&
        (!pId || !seenIdentities.has(pId))
      ) {
        if (ident) seenIdentities.add(ident);
        if (pCod) seenIdentities.add(pCod);
        if (cleanCod) seenIdentities.add(cleanCod);
        if (pEan) seenIdentities.add(pEan);
        if (cleanEan) seenIdentities.add(cleanEan);
        if (pId) seenIdentities.add(pId);
        merged.unshift({
          ...pendingItem,
          recolhido: true
        });
      }
    }

    return deduplicateArticles(merged);
  } catch (e) {
    console.error("Error merging pending with products:", e);
    return deduplicateArticles(products);
  }
};

let inMemoryStoreKey = null;
let inMemoryStoreProducts = null;

export const clearInMemoryProductsCache = () => {
  inMemoryStoreKey = null;
  inMemoryStoreProducts = null;
};

export const normalizeBasketKeyId = (basketId) => {
  if (basketId === null || basketId === undefined) return "230";
  const s = String(basketId).trim();
  if (s === "" || s === "null" || s === "undefined" || s === "230") return "230";
  return s;
};

/**
 * @param {string} semana
 * @param {string} insignia
 * @param {string} loja
 * @param {Array<any>} products
 * @param {string | number | null} [basketIdOverride]
 */
export const cacheProducts = async (semana, insignia, loja, products, basketIdOverride = null) => {
  const username = await getUsername();
  const basketId = basketIdOverride !== null && basketIdOverride !== undefined ? basketIdOverride : await getSelectedBasketId();
  const normalizedBasketId = normalizeBasketKeyId(basketId);
  
  // Isolate products to only those belonging to normalizedBasketId (or items with no cabaz set)
  let safeProducts = products || [];
  if (normalizedBasketId !== "230") {
    safeProducts = safeProducts.filter(p => !p.numeroCabaz || String(p.numeroCabaz).trim() === normalizedBasketId);
  }

  const mergedProducts = await mergePendingWithProducts(safeProducts, semana, insignia, loja, normalizedBasketId);
  const key = `${CACHED_PRODUCTS_PREFIX}${username}_${semana}_${insignia}_${loja}#${normalizedBasketId}`;
  const compactedArray = mergedProducts.map(compactProduct);
  inMemoryStoreKey = key;
  inMemoryStoreProducts = compactedArray;
  const compacted = JSON.stringify(compactedArray);
  try {
    await AsyncStorage.setItem(key, compacted);
  } catch (e) {
    if (String(e?.message || e).includes("SQLITE_FULL")) {
      try {
        await recoverStorageFromFull();
        await AsyncStorage.setItem(key, compacted);
        return;
      } catch (retryError) {
        console.warn("Product cache remains unavailable after compaction.");
        return;
      }
    }
    console.warn("Product cache is temporarily unavailable.");
  }
};

/**
 * Get cached products for offline use
 * @param {string} semana
 * @param {string} insignia
 * @param {string} loja
 * @param {string | number | null} [basketIdOverride]
 */
export const getCachedProducts = async (semana, insignia, loja, basketIdOverride = null) => {
  try {
    const username = await getUsername();
    const basketId = basketIdOverride !== null && basketIdOverride !== undefined ? basketIdOverride : await getSelectedBasketId();
    const normalizedBasketId = normalizeBasketKeyId(basketId);
    const key = `${CACHED_PRODUCTS_PREFIX}${username}_${semana}_${insignia}_${loja}#${normalizedBasketId}`;

    // Fast-path: return instantly from memory if available
    if (inMemoryStoreKey === key && inMemoryStoreProducts && inMemoryStoreProducts.length > 0) {
      return inMemoryStoreProducts;
    }

    let data = await AsyncStorage.getItem(key);

    // If exact key is not found, try fallback matching across all keys for this store
    if (!data) {
      const baseStorePrefix = `${CACHED_PRODUCTS_PREFIX}${username}_${semana}_${insignia}_${loja}`;
      const allKeys = await AsyncStorage.getAllKeys();
      
      let matchingKey = null;
      if (normalizedBasketId === "230") {
        matchingKey = allKeys.find(k =>
          k === `${baseStorePrefix}#230` ||
          k === `${baseStorePrefix}#` ||
          k === `${baseStorePrefix}#null` ||
          k === `${baseStorePrefix}#undefined` ||
          k === baseStorePrefix
        );
      } else {
        matchingKey = allKeys.find(k => k === `${baseStorePrefix}#${normalizedBasketId}`);
      }

      if (!matchingKey) {
        matchingKey = allKeys.find(k => k.startsWith(baseStorePrefix));
      }
      if (!matchingKey) {
        matchingKey = allKeys.find(k => k.startsWith(CACHED_PRODUCTS_PREFIX) && k.includes(`_${semana}_${insignia}_${loja}`));
      }

      if (matchingKey) {
        data = await AsyncStorage.getItem(matchingKey);
      }
    }

    if (!data) {
      const pendingItems = await mergePendingWithProducts([], semana, insignia, loja, normalizedBasketId);
      if (pendingItems && pendingItems.length > 0) {
        return pendingItems.map(compactProduct);
      }
      return null;
    }

    let products = JSON.parse(data);
    // Strict isolation for dedicated parafarmacia baskets (181..186) or specific baskets
    if (normalizedBasketId && ["181", "182", "183", "184", "185", "186"].includes(normalizedBasketId)) {
      const hasBasketItems = products.some(p => p.numeroCabaz && String(p.numeroCabaz).trim() === normalizedBasketId);
      if (hasBasketItems) {
        products = products.filter(p => !p.numeroCabaz || String(p.numeroCabaz).trim() === normalizedBasketId);
      } else {
        return null;
      }
    } else if (normalizedBasketId === "230") {
      const has230 = products.some(p => p.numeroCabaz && String(p.numeroCabaz).trim() === "230");
      if (has230) {
        products = products.filter(p => !p.numeroCabaz || String(p.numeroCabaz).trim() === "230" || String(p.numeroCabaz).trim() === "");
      }
    }

    products = await mergePendingWithProducts(products, semana, insignia, loja, normalizedBasketId);
    const compactedProducts = products.map(compactProduct);
    inMemoryStoreKey = key;
    inMemoryStoreProducts = compactedProducts;
    return compactedProducts;
  } catch (e) {
    console.error("Error getting cached products:", e);
    return null;
  }
};

// Pre-cache products for all active store progress cards when online
export const preCacheActiveStores = async (weekStr, storeList) => {
  if (!storeList || !Array.isArray(storeList) || storeList.length === 0) return;
  try {
    for (const store of storeList) {
      if (!store.insignia || !store.loja) continue;
      const basketId = String(store.numeroCabaz || "").trim();
      const cached = await getCachedProducts(weekStr, store.insignia, store.loja, basketId);
      if (!cached) {
        try {
          const res = await apiFetch(
            `/api/cabaz/search?semana=${encodeURIComponent(weekStr)}&insignia=${encodeURIComponent(store.insignia)}&loja=${encodeURIComponent(store.loja)}&numeroCabaz=${encodeURIComponent(basketId)}&size=3000`
          );
          if (res?.ok) {
            const data = await res.json();
            const rawArticles = data.content || [];
            if (rawArticles.length > 0) {
              await cacheProducts(weekStr, store.insignia, store.loja, rawArticles, basketId);
              console.log(`Pre-cached ${rawArticles.length} products for ${store.insignia} - ${store.loja} (cabaz #${basketId})`);
            }
          }
        } catch {
          // Ignore offline network errors during background pre-caching
        }
      }
    }
  } catch (e) {
    console.warn("Pre-cache stores warning:", e);
  }
};

// Helper to update status in cache
const updateCachedProductStatus = async (id, recolhido, details) => {
  try {
    const username = await getUsername();
    const semana = details?.semana || await getSelectedWeek();
    const insignia = details?.insignia || await getSelectedInsignia();
    const loja = details?.loja || await getSelectedLoja();

    if (!semana || !insignia || !loja) {
      console.warn("Cannot update cached status: missing week, insignia or loja");
      return;
    }

    const cleanDetailsArtigo = details?.codigoArtigo ? String(details.codigoArtigo).trim().replace(/^0+/, "") : "";

    // 1. Update in-memory cache IMMEDIATELY (instant 0.05ms)
    if (inMemoryStoreProducts && Array.isArray(inMemoryStoreProducts)) {
      let foundInMem = false;
      for (let i = 0; i < inMemoryStoreProducts.length; i++) {
        const p = inMemoryStoreProducts[i];
        const matchesId = id && (Number(p.id) === Number(id) || String(p.id) === String(id));
        const cleanProdArtigo = p.codigoArtigo ? String(p.codigoArtigo).trim().replace(/^0+/, "") : "";
        const matchesArtigo = cleanDetailsArtigo && cleanProdArtigo && cleanDetailsArtigo === cleanProdArtigo;
        if (matchesId || matchesArtigo) {
          inMemoryStoreProducts[i] = {
            ...p,
            ...details,
            recolhido: recolhido
          };
          foundInMem = true;
          break;
        }
      }
      if (!foundInMem && details) {
        inMemoryStoreProducts.unshift({
          ...details,
          recolhido: recolhido
        });
      }
    }

    // 2. Target ONLY the exact basket key (prevents cross-basket pollution and eliminates redundant disk loops)
    const basePrefix = `${CACHED_PRODUCTS_PREFIX}${username}_${semana}_${insignia}_${loja}`;
    const rawBasketId = details?.numeroCabaz !== undefined && details?.numeroCabaz !== null
      ? details.numeroCabaz
      : await getSelectedBasketId();
    const normalizedBasketId = normalizeBasketKeyId(rawBasketId);
    const targetKey = `${basePrefix}#${normalizedBasketId}`;

    // 3. Persist to disk asynchronously in the background so it NEVER blocks UI navigation
    setTimeout(async () => {
      try {
        let products = null;
        if (inMemoryStoreKey === targetKey && inMemoryStoreProducts && inMemoryStoreProducts.length > 0) {
          products = inMemoryStoreProducts;
        } else {
          const dataStr = await AsyncStorage.getItem(targetKey);
          if (dataStr) {
            products = JSON.parse(dataStr);
            let updated = false;
            for (let i = 0; i < products.length; i++) {
              const p = products[i];
              const matchesId = id && (Number(p.id) === Number(id) || String(p.id) === String(id));
              const cleanProdArtigo = p.codigoArtigo ? String(p.codigoArtigo).trim().replace(/^0+/, "") : "";
              const matchesArtigo = cleanDetailsArtigo && cleanProdArtigo && cleanDetailsArtigo === cleanProdArtigo;
              if (matchesId || matchesArtigo) {
                products[i] = { ...p, ...details, recolhido };
                updated = true;
                break;
              }
            }
            if (!updated && details) {
              products.unshift({ ...details, recolhido });
            }
          }
        }
        if (products) {
          await AsyncStorage.setItem(targetKey, JSON.stringify(products));
        }
      } catch (keyErr) {
        console.warn("Non-critical disk cache update warning for key:", targetKey, keyErr);
      }
    }, 0);
  } catch (e) {
    console.error("Error updating cached status:", e);
  }
};

export const cacheStoreProgress = async (semana, progress) => {
  const username = await getUsername();
  const key = `${STORE_PROGRESS_PREFIX}${username}_${semana}`;
  const value = JSON.stringify(progress);
  try {
    await AsyncStorage.setItem(key, value);
  } catch (e) {
    if (String(e?.message || e).includes("SQLITE_FULL")) {
      try {
        await recoverStorageFromFull();
        await AsyncStorage.setItem(key, value);
        return;
      } catch {
        // The server response was already rendered before this cache attempt.
      }
    }
    // Progress received from the server must still be rendered when the
    // optional offline cache has reached its SQLite quota.
    console.warn("Store progress cache is temporarily unavailable.");
  }
};

/**
 * Combines the last server response, downloaded product lists and pending
 * collections. When freshProgress is supplied, it is treated as authoritative
 * and only unsynchronized items are added to it.
 *
 * @param {string} semana
 * @param {Array<object> | null} freshProgress
 */
export const getOfflineStoreProgress = async (semana, freshProgress = null) => {
  const username = await getUsername();
  const progressRaw = await AsyncStorage.getItem(`${STORE_PROGRESS_PREFIX}${username}_${semana}`);
  const weeklyStatsRaw = await AsyncStorage.getItem(`home_stats_${username}_${semana}`);
  const weeklyTotal = weeklyStatsRaw ? Number(JSON.parse(weeklyStatsRaw).total || 0) : 0;
  const initial = freshProgress || (progressRaw ? JSON.parse(progressRaw) : []);
  const byStore = new Map();
  const cachedCollectedByStore = new Map();

  for (const item of initial) {
    const keyPart = item.numeroCabaz ? `${item.insignia}|${item.loja}|${item.numeroCabaz}` : `${item.insignia}|${item.loja}`;
    byStore.set(keyPart, { ...item });
  }

  // Scan local product caches ALWAYS to find stores active on this device
  const keys = await AsyncStorage.getAllKeys();
  const productKeys = keys.filter((key) =>
    key.startsWith(`${CACHED_PRODUCTS_PREFIX}${username}_${semana}_`),
  );

  for (const key of productKeys) {
    const raw = await AsyncStorage.getItem(key);
    const products = raw ? JSON.parse(raw) : [];
    if (products.length === 0) continue;
    
    const hashIdx = key.indexOf("#");
    const basketId = hashIdx !== -1 ? key.substring(hashIdx + 1) : "";

    const sample = products.find((product) => product.insignia && product.loja);
    if (!sample) continue;

    const storeKey = basketId ? `${sample.insignia}|${sample.loja}|${basketId}` : `${sample.insignia}|${sample.loja}`;
    const collectedProducts = products.filter((product) => product.recolhido);
    const localManuallyAdded = products.filter((p) => Number(p.id) < 0).length;
    
    cachedCollectedByStore.set(
      storeKey,
      new Set(collectedProducts.map(getProductIdentity)),
    );

    const dates = collectedProducts
      .map((product) => product.dataRecolha)
      .filter(Boolean)
      .sort();
    const lastDate = dates.at(-1) || null;

    const existing = byStore.get(storeKey);
    if (!existing) {
      byStore.set(storeKey, {
        semana,
        insignia: sample.insignia,
        loja: sample.loja,
        numeroCabaz: basketId || sample.numeroCabaz || "",
        descricaoCabaz: sample.descricaoCabaz || "",
        recolhidos: collectedProducts.length,
        total: products.length,
        concluido: products.length > 0 && collectedProducts.length >= products.length,
        ultimaRecolha: lastDate,
      });
    } else {
      byStore.set(storeKey, {
        ...existing,
        total: existing.total + localManuallyAdded,
        recolhidos: Math.max(existing.recolhidos || 0, collectedProducts.length),
        ultimaRecolha: lastDate || existing.ultimaRecolha || null,
        concluido: existing.concluido || (existing.total > 0 && Math.max(existing.recolhidos || 0, collectedProducts.length) >= (existing.total + localManuallyAdded)),
      });
    }
  }

  const pendingByStore = new Map();
  for (const item of Object.values(await getPendingCollections())) {
    if (item.semana !== semana || !item.recolhido || !item.insignia || !item.loja) continue;
    const storeKey = item.numeroCabaz ? `${item.insignia}|${item.loja}|${item.numeroCabaz}` : `${item.insignia}|${item.loja}`;
    if (cachedCollectedByStore.get(storeKey)?.has(getProductIdentity(item))) continue;
    const products = pendingByStore.get(storeKey) || new Map();
    products.set(getProductIdentity(item), item);
    pendingByStore.set(storeKey, products);
  }

  for (const [storeKey, products] of pendingByStore.entries()) {
    const values = Array.from(products.values());
    const first = values[0];
    const existing = byStore.get(storeKey);
    const newProducts = values.filter((item) => Number(item.id) < 0).length;
    const total = existing?.total
      ? existing.total + newProducts
      : (weeklyTotal || products.size);
    const recolhidos = Math.min(total, (existing?.recolhidos || 0) + products.size);
    const lastDate = values.map((item) => item.dataRecolha).filter(Boolean).sort().at(-1);
    byStore.set(storeKey, {
      ...(existing || {}),
      semana,
      insignia: first.insignia,
      loja: first.loja,
      numeroCabaz: first.numeroCabaz || "",
      descricaoCabaz: first.descricaoCabaz || "",
      recolhidos,
      total,
      // When a store exists only from local pending items, keep it visible
      // as "in progress" until authoritative totals arrive.
      concluido: existing ? total > 0 && recolhidos >= total : false,
      ultimaRecolha: lastDate || existing?.ultimaRecolha || null,
    });
  }

  return Array.from(byStore.values());
};

const PENDING_SHOPPING_LIVRE_KEY = "pending_sync_shopping_livre";
const SHOPPING_LIVRE_COLLECTIONS_KEY = "shopping_livre_collections";

// Get active local Shopping Livre collections
export const getShoppingLivreLocally = async () => {
  try {
    const data = await AsyncStorage.getItem(SHOPPING_LIVRE_COLLECTIONS_KEY);
    return data ? JSON.parse(data) : [];
  } catch (e) {
    console.error("Error getting local shopping livre collections:", e);
    return [];
  }
};

// Save a Shopping Livre collection locally
export const saveShoppingLivreLocally = async (item) => {
  try {
    // 1. Update active local list
    const currentList = await getShoppingLivreLocally();
    currentList.unshift(item); // Add newest first
    await AsyncStorage.setItem(SHOPPING_LIVRE_COLLECTIONS_KEY, JSON.stringify(currentList));

    // 2. Add to pending sync list
    const pendingData = await AsyncStorage.getItem(PENDING_SHOPPING_LIVRE_KEY);
    const pending = pendingData ? JSON.parse(pendingData) : [];
    pending.push(item);
    await AsyncStorage.setItem(PENDING_SHOPPING_LIVRE_KEY, JSON.stringify(pending));
  } catch (e) {
    console.error("Error saving shopping livre collection locally:", e);
  }
};

// Clear active local Shopping Livre session
export const clearShoppingLivreLocally = async () => {
  try {
    await AsyncStorage.removeItem(SHOPPING_LIVRE_COLLECTIONS_KEY);
    await AsyncStorage.removeItem(PENDING_SHOPPING_LIVRE_KEY);
  } catch (e) {
    console.error("Error clearing local shopping livre collections:", e);
  }
};

// Get pending sync collections for Shopping Livre
export const getPendingShoppingLivre = async () => {
  try {
    const data = await AsyncStorage.getItem(PENDING_SHOPPING_LIVRE_KEY);
    return data ? JSON.parse(data) : [];
  } catch (e) {
    console.error("Error getting pending shopping livre:", e);
    return [];
  }
};

// Sync pending Shopping Livre collections
export const syncPendingShoppingLivre = async () => {
  try {
    const items = await getPendingShoppingLivre();
    if (items.length === 0) {
      return { success: true, count: 0 };
    }

    const response = await apiFetch("/api/shopping-livre/bulk", {
      method: "POST",
      body: JSON.stringify(items),
      timeout: 120000,
      retries: 1,
    });

    if (response.ok) {
      await AsyncStorage.removeItem(PENDING_SHOPPING_LIVRE_KEY);
      return { success: true, count: items.length };
    } else {
      throw new Error("Failed to sync Shopping Livre collections to server");
    }
  } catch (e) {
    console.error("Shopping Livre sync error:", e);
    return { success: false, error: e.message };
  }
};

// Update weekly progress stats cache in AsyncStorage directly
export const updateWeeklyStatsCache = async (semana, wasCollectedBefore, isCollectedNow) => {
  try {
    const username = await getUsername();
    const cacheKey = `home_stats_${username}_${semana}`;
    const cachedStatsStr = await AsyncStorage.getItem(cacheKey);
    if (cachedStatsStr) {
      const stats = JSON.parse(cachedStatsStr);
      if (!wasCollectedBefore && isCollectedNow) {
        stats.collected = Math.min(stats.total, stats.collected + 1);
      } else if (wasCollectedBefore && !isCollectedNow) {
        stats.collected = Math.max(0, stats.collected - 1);
      }
      await AsyncStorage.setItem(cacheKey, JSON.stringify(stats));
    }
  } catch (e) {
    console.error("Error updating weekly stats cache:", e);
  }
};

// Increment total and collected stats for a newly added product
export const updateWeeklyStatsCacheForNew = async (semana) => {
  try {
    const username = await getUsername();
    const cacheKey = `home_stats_${username}_${semana}`;
    const cachedStatsStr = await AsyncStorage.getItem(cacheKey);
    if (cachedStatsStr) {
      const stats = JSON.parse(cachedStatsStr);
      stats.total += 1;
      stats.collected += 1;
      await AsyncStorage.setItem(cacheKey, JSON.stringify(stats));
    }
  } catch (e) {
    console.error("Error updating weekly stats cache for new product:", e);
  }
};

// Clear product cache to force fresh download
export const clearProductCache = async () => {
  try {
    const username = await getUsername();
    const keys = await AsyncStorage.getAllKeys();
    const productKeys = keys.filter(k => k.startsWith(`${CACHED_PRODUCTS_PREFIX}${username}_`));
    if (productKeys.length > 0) {
      await AsyncStorage.multiRemove(productKeys);
    }
  } catch (e) {
    console.error("Error clearing product cache:", e);
  }
};

/**
 * @param {string} semana
 * @param {string} insignia
 * @param {string} loja
 * @param {string | null} [numeroCabaz]
 * @returns {Promise<{success: boolean, count?: number, error?: string}>}
 */
export const syncStorePendingCollections = async (semana, insignia, loja, numeroCabaz = null) => {
  try {
    const pending = await getPendingCollections();
    const storeItems = [];
    const keysToDelete = [];

    const norm = (s) => String(s ?? "").trim().toLowerCase();
    const targetBasket = normalizeBasketKeyId(numeroCabaz);
    const matchesBasket = (val) => normalizeBasketKeyId(val?.numeroCabaz) === targetBasket;

    for (const [key, value] of Object.entries(pending)) {
      if (
        value &&
        norm(value.semana) === norm(semana) &&
        norm(value.insignia) === norm(insignia) &&
        norm(value.loja) === norm(loja) &&
        matchesBasket(value)
      ) {
        storeItems.push(value);
        keysToDelete.push(key);
      }
    }

    // Fallback: If pending collection queue was empty, extract collected items from cached products
    if (storeItems.length === 0) {
      const username = await getUsername();
      const allKeys = await AsyncStorage.getAllKeys();
      const targetPrefix = `${CACHED_PRODUCTS_PREFIX}${username}_${semana}_`;
      for (const k of allKeys) {
        if (k.startsWith(targetPrefix)) {
          const raw = await AsyncStorage.getItem(k);
          if (raw) {
            try {
              const prods = JSON.parse(raw);
              for (const p of prods) {
                if (
                  p &&
                  p.recolhido &&
                  norm(p.semana || semana) === norm(semana) &&
                  norm(p.insignia) === norm(insignia) &&
                  norm(p.loja) === norm(loja) &&
                  matchesBasket(p)
                ) {
                  storeItems.push({
                    ...p,
                    semana: p.semana || semana,
                    insignia: p.insignia || insignia,
                    loja: p.loja || loja,
                  });
                }
              }
            } catch {}
          }
        }
      }
    }

    if (storeItems.length === 0) {
      return { success: true, count: 0 };
    }

    // Filter duplicates by item.id or product identity
    const uniqueMap = {};
    for (const item of storeItems) {
      const idKey = item.id !== undefined && item.id !== null ? String(item.id) : getProductIdentity(item);
      if (idKey) {
        uniqueMap[idKey] = item;
      }
    }
    const listToSync = Object.values(uniqueMap)
      .map(normalizeSyncItem)
      .filter((item) => item?.semana && item?.insignia && item?.loja);

    if (listToSync.length === 0) {
      return { success: true, count: 0 };
    }

    const response = await apiFetch("/api/cabaz/bulk", {
      method: "POST",
      body: JSON.stringify(listToSync),
      timeout: 120000,
      retries: 1,
    });

    if (response.ok) {
      // Remove successfully synced items from queue
      for (const key of keysToDelete) {
        delete pending[key];
      }
      const syncKey = await getPendingSyncKey();
      await AsyncStorage.setItem(syncKey, JSON.stringify(pending));
      return { success: true, count: listToSync.length };
    } else {
      const message = await buildSyncErrorMessage(
        response,
        "Failed to sync store collections to server",
      );
      throw new Error(message);
    }
  } catch (e) {
    console.warn("Store sync warning:", e);
    return { success: false, error: e.message };
  }
};

export const clearAllProductCaches = async () => {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const cacheKeys = keys.filter(k => k.startsWith(CACHED_PRODUCTS_PREFIX));
    if (cacheKeys.length > 0) {
      await AsyncStorage.multiRemove(cacheKeys);
      console.log(`Cleared ${cacheKeys.length} poisoned product caches.`);
    }

    const syncKey = await getPendingSyncKey();
    const pendingStr = await AsyncStorage.getItem(syncKey);
    if (pendingStr) {
      const pending = JSON.parse(pendingStr);
      const remainingPending = {};
      let cleaned = 0;
      for (const [key, value] of Object.entries(pending)) {
        if (value && value.semana && value.insignia && value.loja) {
          remainingPending[key] = value;
        } else {
          cleaned++;
        }
      }
      if (cleaned > 0) {
        await AsyncStorage.setItem(syncKey, JSON.stringify(remainingPending));
        console.log(`Removed ${cleaned} corrupted pending items with empty insignia/loja.`);
      }
    }
  } catch (e) {
    console.error("Error clearing product caches:", e);
  }
};

export const hasActiveStoreProgress = async () => {
  try {
    const username = await getUsername();
    const keys = await AsyncStorage.getAllKeys();
    const prefix = `${STORE_PROGRESS_PREFIX}${username}_`;
    const progressKeys = keys.filter(k => k.startsWith(prefix));
    for (const key of progressKeys) {
      const dataStr = await AsyncStorage.getItem(key);
      if (dataStr) {
        const list = JSON.parse(dataStr);
        const weekStr = key.substring(prefix.length);
        const hiddenKeys = await getHiddenSubmittedStores(username, weekStr);
        const activeItem = list.find(item => 
          !item.concluido && 
          !hiddenKeys.includes(`${item.semana}|${item.insignia}|${item.loja}|${item.numeroCabaz || ""}`)
        );
        if (activeItem) {
          return true;
        }
      }
    }
    return false;
  } catch (e) {
    console.error("Error checking active progress:", e);
    return false;
  }
};

export const deleteStoreProgressAndCache = async (semana, insignia, loja, numeroCabaz = null) => {
  try {
    const username = await getUsername();
    const basketId = numeroCabaz !== null ? numeroCabaz : await getSelectedBasketId();
    const normalizedBasketId = normalizeBasketKeyId(basketId);
    const matchesBasket = (value) => {
      const vCabaz = normalizeBasketKeyId(value?.numeroCabaz);
      return vCabaz === normalizedBasketId;
    };
    const productKey = `${CACHED_PRODUCTS_PREFIX}${username}_${semana}_${insignia}_${loja}#${normalizedBasketId}`;
    
    // 1. Subtract counts from stats cache
    const statsKey = `home_stats_${username}_${semana}`;
    const statsStr = await AsyncStorage.getItem(statsKey);
    if (statsStr) {
      const stats = JSON.parse(statsStr);
      let storeCollected = 0;
      let storeTotal = 0;
      const cachedProductsStr = await AsyncStorage.getItem(productKey);
      if (cachedProductsStr) {
        const products = JSON.parse(cachedProductsStr);
        storeTotal = products.length;
        storeCollected = products.filter(p => p.recolhido).length;
      } else {
        const progressKey = `${STORE_PROGRESS_PREFIX}${username}_${semana}`;
        const progressStr = await AsyncStorage.getItem(progressKey);
        if (progressStr) {
          const progressList = JSON.parse(progressStr);
          const found = progressList.find(
            (p) =>
              p.semana === semana &&
              p.insignia === insignia &&
              p.loja === loja &&
              matchesBasket(p),
          );
          if (found) {
            storeCollected = found.recolhidos || 0;
            storeTotal = found.total || 0;
          }
        }
      }

      // Deleting a local collection should reset collected progress, not the
      // weekly total target.
      stats.total = Math.max(0, Number(stats.total || 0));
      stats.collected = Math.max(
        0,
        Math.min(stats.total, Number(stats.collected || 0) - storeCollected),
      );
      await AsyncStorage.setItem(statsKey, JSON.stringify(stats));
    }
    
    // 2. Remove cached products list
    await AsyncStorage.removeItem(productKey);
    if (inMemoryStoreKey === productKey) {
      inMemoryStoreKey = null;
      inMemoryStoreProducts = null;
    }
    
    // 3. Remove pending collections for this store
    const syncKey = await getPendingSyncKey();
    const pendingStr = await AsyncStorage.getItem(syncKey);
    if (pendingStr) {
      const pending = JSON.parse(pendingStr);
      const remainingPending = {};
      for (const [key, value] of Object.entries(pending)) {
        if (
          !(
            value.semana === semana &&
            value.insignia === insignia &&
            value.loja === loja &&
            matchesBasket(value)
          )
        ) {
          remainingPending[key] = value;
        }
      }
      await AsyncStorage.setItem(syncKey, JSON.stringify(remainingPending));
    }
    
    // 4. Remove from cached store progress list
    const progressKey = `${STORE_PROGRESS_PREFIX}${username}_${semana}`;
    const progressStr = await AsyncStorage.getItem(progressKey);
    if (progressStr) {
      const progressList = JSON.parse(progressStr);
      const updatedProgressList = progressList.filter(item => 
        !(item.semana === semana && item.insignia === insignia && item.loja === loja && matchesBasket(item))
      );
      await AsyncStorage.setItem(progressKey, JSON.stringify(updatedProgressList));
    }
  } catch (e) {
    console.error("Error deleting store progress and cache:", e);
  }
};

const OFFLINE_EAN_DICT_KEY = "offline_ean_dict_map";

// In-memory cache for instant O(1) synchronous lookups (< 0.1ms) without repeated disk I/O and JSON.parse
let inMemoryEanDictMap = null;
let dictLoadPromise = null;

export const preloadOfflineDictionary = async () => {
  if (inMemoryEanDictMap) return inMemoryEanDictMap;
  if (!dictLoadPromise) {
    dictLoadPromise = (async () => {
      try {
        let str = await AsyncStorage.getItem(OFFLINE_EAN_DICT_KEY);
        if (!str) {
          // Fallback: check if legacy "offlineDictionary" exists and migrate it automatically
          const rawDict = await AsyncStorage.getItem("offlineDictionary");
          if (rawDict) {
            const list = JSON.parse(rawDict);
            await saveOfflineDictionary(list);
            await AsyncStorage.removeItem("offlineDictionary");
            return inMemoryEanDictMap;
          }
        } else {
          inMemoryEanDictMap = JSON.parse(str);
        }
      } catch (e) {
        console.warn("Error preloading offline EAN dictionary:", e);
      } finally {
        dictLoadPromise = null;
      }
      return inMemoryEanDictMap;
    })();
  }
  return dictLoadPromise;
};

// Automatically trigger background preloading on module load
preloadOfflineDictionary().catch(() => {});

export const saveOfflineDictionary = async (dictList) => {
  if (!dictList || !Array.isArray(dictList)) return;
  try {
    const map = {};
    for (const item of dictList) {
      const ean = String(item.ean || "").trim().replace(/[^0-9]/g, "");
      const codArtigo = item.codigo_artigo || item.codigoArtigo;
      if (ean && codArtigo) {
        const entry = {
          codigoArtigo: String(codArtigo).trim(),
          nome: item.nome || "",
          conteudo: item.conteudo || "",
          numeroCabaz: item.numero_cabaz ? String(item.numero_cabaz).trim() : (item.numeroCabaz ? String(item.numeroCabaz).trim() : ""),
          insignias: item.insignias || item.insignia || "Geral"
        };
        map[ean] = entry;
        const noZeros = ean.replace(/^0+/, "");
        if (noZeros && noZeros !== ean) {
          map[noZeros] = entry;
        }
      }
    }
    inMemoryEanDictMap = map;
    await AsyncStorage.setItem(OFFLINE_EAN_DICT_KEY, JSON.stringify(map));
    // Reclaim storage by dropping the unindexed raw array (~1.8 MB)
    await AsyncStorage.removeItem("offlineDictionary");
    console.log(`Saved offline EAN dictionary with ${Object.keys(map).length} barcode mappings.`);
  } catch (e) {
    console.warn("Error saving offline EAN dictionary map:", e);
  }
};

export const getOfflineArtigoByEanSync = (rawEan) => {
  if (!rawEan || !inMemoryEanDictMap) return null;
  const cleanEan = String(rawEan).trim().replace(/[^0-9]/g, "");
  if (!cleanEan) return null;
  return (
    inMemoryEanDictMap[cleanEan] ||
    inMemoryEanDictMap[cleanEan.replace(/^0+/, "")] ||
    (cleanEan.length === 7 ? inMemoryEanDictMap["0" + cleanEan] : null) ||
    null
  );
};

export const getOfflineArtigoByEan = async (rawEan) => {
  if (!rawEan) return null;
  if (!inMemoryEanDictMap) {
    await preloadOfflineDictionary();
  }
  return getOfflineArtigoByEanSync(rawEan);
};

export const PARAFARMACIA_BASKET_IDS = ["181", "182", "183", "184", "185", "186"];

export const isParafarmaciaBasket = (basketId) => {
  if (!basketId) return false;
  const norm = String(basketId).trim();
  return PARAFARMACIA_BASKET_IDS.includes(norm);
};

export const isBasketMatch = (itemNumeroCabaz, activeBasketId) => {
  const normItem = itemNumeroCabaz !== undefined && itemNumeroCabaz !== null ? String(itemNumeroCabaz).trim() : "";
  const normActive = activeBasketId !== undefined && activeBasketId !== null ? String(activeBasketId).trim() : "";
  if (!normActive || normActive === "230") {
    // If active basket is Central (230 or empty), item must be 230 or empty (not 181..186)
    return !normItem || normItem === "230";
  }
  return normItem === normActive;
};

export const formatInsigniaName = (rawInsignia) => {
  if (!rawInsignia) return "Outra Insígnia";
  const lower = String(rawInsignia).toLowerCase();
  if (lower.includes("continente") || lower.includes("cnt ") || lower.includes("modelo") || lower.includes("bom dia")) return "Continente";
  if (lower.includes("mercadona")) return "Mercadona";
  if (lower.includes("lidl")) return "Lidl";
  if (lower.includes("aldi")) return "Aldi";
  if (lower.includes("auchan")) return "Auchan";
  if (lower.includes("intermarch")) return "Intermarché";
  return rawInsignia;
};

export const isEanValidForInsignia = (dictEntry, activeInsignia, rawEan = "") => {
  const cleanEan = String(rawEan || "").trim();
  const normActive = String(activeInsignia || "").trim().toLowerCase();
  const isContinenteActive = normActive.includes("continente") || normActive.includes("cnt ") || normActive.includes("modelo") || normActive.includes("bom dia");
  const isMercadonaActive = normActive.includes("mercadona");
  const isIntermarcheActive = normActive.includes("intermarch");
  const isLidlActive = normActive.includes("lidl");
  const isAldiActive = normActive.includes("aldi");
  const isAuchanActive = normActive.includes("auchan");

  // Fast-Path: Known private-label barcode prefixes strictly exclusive to specific chains
  if (cleanEan.startsWith("5601312") || cleanEan.startsWith("5601493")) {
    // Sonae / Continente Private Label (e.g. 5601312xxxxxx)
    if (!isContinenteActive) return false;
  }
  if (cleanEan.startsWith("8480000")) {
    // Mercadona Private Label (Hacendado / Bosque Verde / Deliplus)
    if (!isMercadonaActive) return false;
  }
  if (cleanEan.startsWith("5604260")) {
    // Intermarché Private Label (PorSi)
    if (!isIntermarcheActive) return false;
  }

  // If no dictionary entry, let store basket direct matching decide
  if (!dictEntry) return true;

  const insigniasStr = String(dictEntry.insignias || "").toLowerCase();
  // If entry doesn't specify insignias, allow by default
  if (!insigniasStr) return true;

  // If entry specifies 'geral', it's a general/multimarca brand -> valid for all stores
  if (insigniasStr.includes("geral")) return true;

  if (isContinenteActive) {
    return (
      insigniasStr.includes("continente") ||
      insigniasStr.includes("cnt bom dia") ||
      insigniasStr.includes("cnt modelo")
    );
  }
  if (isMercadonaActive) return insigniasStr.includes("mercadona");
  if (isLidlActive) return insigniasStr.includes("lidl");
  if (isAldiActive) return insigniasStr.includes("aldi");
  if (isAuchanActive) return insigniasStr.includes("auchan");
  if (isIntermarcheActive) return insigniasStr.includes("intermarch");

  return insigniasStr.includes(normActive);
};

export const findProductInBasket = async (barcode, semana, insignia, loja, basketId) => {
  if (!barcode) return { status: "NOT_RECOGNIZED", product: null };
  const targetEan = String(barcode).trim();
  const cleanTargetEan = targetEan.replace(/^0+/, "");
  if (!cleanTargetEan) return { status: "NOT_RECOGNIZED", product: null };

  // 1. Instant Fast-Path: Check memory/cached products for direct EAN, dictionary bridge, or CNP match (<0.05ms)
  try {
    const cachedFast = await getCachedProducts(semana, insignia, loja, basketId);
    if (cachedFast && Array.isArray(cachedFast) && cachedFast.length > 0) {
      const dictEntry = getOfflineArtigoByEanSync(targetEan);
      const dictCod = dictEntry?.codigoArtigo ? String(dictEntry.codigoArtigo).trim() : "";
      const cleanDictCod = dictCod.replace(/^0+/, "");

      // STRICT ISOLATION: Check if scanned barcode belongs strictly to another competitor insignia!
      if (!isEanValidForInsignia(dictEntry, insignia, targetEan)) {
        const detectedIns = formatInsigniaName(
          dictEntry?.insignias || (targetEan.startsWith("5601312") || targetEan.startsWith("5601493") ? "Continente" : targetEan.startsWith("8480000") ? "Mercadona" : targetEan.startsWith("5604260") ? "Intermarché" : "Outra Insígnia")
        );
        return {
          status: "WRONG_INSIGNIA",
          product: null,
          dictEntry: dictEntry || null,
          scannedInsignia: detectedIns,
          activeInsignia: insignia,
          barcode: targetEan
        };
      }

      const matchesProductFast = (p) => {
        if (!isBasketMatch(p.numeroCabaz, basketId)) return false;
        const prodEan = String(p.ean || "").trim();
        const cleanProdEan = prodEan.replace(/^0+/, "");
        const prodCod = String(p.codigoArtigo || "").trim();
        const cleanProdCod = prodCod.replace(/^0+/, "");
        const desc = String(p.descricaoArtigo || "");
        const concDesc = String(p.descricaoArtigoConcorrente || "");

        // A. Direct EAN, secondary competitor EANs, or article code match
        if (prodEan && (prodEan === targetEan || cleanProdEan === cleanTargetEan)) return true;
        if (prodCod && (prodCod === targetEan || cleanProdCod === cleanTargetEan)) return true;
        if (p.eansConcorrente) {
          const extraEans = String(p.eansConcorrente).split(",");
          for (let i = 0; i < extraEans.length; i++) {
            const rawExtra = extraEans[i].trim();
            if (rawExtra && (rawExtra === targetEan || rawExtra.replace(/^0+/, "") === cleanTargetEan)) {
              return true;
            }
          }
        }

        // B. Offline dictionary bridge match (only if valid for current insignia)
        if (dictCod && (prodCod === dictCod || cleanProdCod === cleanDictCod) && isEanValidForInsignia(dictEntry, insignia, targetEan)) return true;

        // C. Embedded CNP match in description
        if (cleanTargetEan.length >= 6 && cleanTargetEan.length <= 8) {
          if (
            desc.includes(targetEan) || desc.includes(cleanTargetEan) ||
            concDesc.includes(targetEan) || concDesc.includes(cleanTargetEan)
          ) {
            return true;
          }
        }
        return false;
      };

      const uncollected = cachedFast.find((p) => matchesProductFast(p) && !p.recolhido && !p.naoEncontrado);
      if (uncollected) return { status: "FOUND", product: uncollected, dictEntry: dictEntry || null };
      const anyMatch = cachedFast.find(matchesProductFast);
      if (anyMatch) return { status: "FOUND", product: anyMatch, dictEntry: dictEntry || null };

      const activeIsPara = isParafarmaciaBasket(basketId);
      if (activeIsPara) {
        const normActiveBasket = String(basketId).trim();
        const dictBasket = dictEntry?.numeroCabaz || dictEntry?.numero_cabaz;
        if (dictBasket && isParafarmaciaBasket(dictBasket) && String(dictBasket).trim() !== normActiveBasket) {
          return {
            status: "OTHER_BASKET",
            product: null,
            dictEntry: { ...(dictEntry || {}), numeroCabaz: String(dictBasket).trim() },
          };
        }
      }
      return { status: "NOT_RECOGNIZED", product: null };
    }
  } catch (e) {
    console.warn("findProductInBasket fast-path error:", e);
  }

  // 2. Check pending collections for this store & basket
  try {
    const pending = await getPendingCollections();
    if (pending && typeof pending === "object") {
      for (const item of Object.values(pending)) {
        if (item && item.semana === semana && item.insignia === insignia && item.loja === loja) {
          if (!isBasketMatch(item.numeroCabaz, basketId)) continue;
          const prodEan = String(item.ean || "").trim();
          const cleanProdEan = prodEan.replace(/^0+/, "");
          const prodCod = String(item.codigoArtigo || "").trim();
          const cleanProdCod = prodCod.replace(/^0+/, "");
          if (
            (prodEan && (prodEan === targetEan || cleanProdEan === cleanTargetEan)) ||
            (prodCod && (prodCod === targetEan || cleanProdCod === cleanTargetEan))
          ) {
            return { status: "FOUND", product: item };
          }
        }
      }
    }
  } catch (e) {
    console.warn("findProductInBasket pending error:", e);
  }

  // Look up in offline dictionary to see if EAN is recognized in the store catalog
  let dictEntry = null;
  let dictCod = "";
  let cleanDictCod = "";
  try {
    dictEntry = await getOfflineArtigoByEan(targetEan);
    dictCod = dictEntry?.codigoArtigo ? String(dictEntry.codigoArtigo).trim() : "";
    cleanDictCod = dictCod.replace(/^0+/, "");
  } catch (e) {
    console.warn("findProductInBasket dict lookup error:", e);
  }

  // STRICT ISOLATION: Check if scanned barcode belongs strictly to another competitor insignia!
  if (!isEanValidForInsignia(dictEntry, insignia, targetEan)) {
    const detectedIns = formatInsigniaName(
      dictEntry?.insignias || (targetEan.startsWith("5601312") || targetEan.startsWith("5601493") ? "Continente" : targetEan.startsWith("8480000") ? "Mercadona" : targetEan.startsWith("5604260") ? "Intermarché" : "Outra Insígnia")
    );
    return {
      status: "WRONG_INSIGNIA",
      product: null,
      dictEntry: dictEntry || null,
      scannedInsignia: detectedIns,
      activeInsignia: insignia,
      barcode: targetEan
    };
  }

  // 2. Check cached products for this store & basket
  try {
    const cached = await getCachedProducts(semana, insignia, loja, basketId);
    if (cached && Array.isArray(cached) && cached.length > 0) {
      const matchesProduct = (p) => {
        if (!isBasketMatch(p.numeroCabaz, basketId)) return false;
        const prodEan = String(p.ean || "").trim();
        const cleanProdEan = prodEan.replace(/^0+/, "");
        const prodCod = String(p.codigoArtigo || "").trim();
        const cleanProdCod = prodCod.replace(/^0+/, "");
        const desc = String(p.descricaoArtigo || "");
        const concDesc = String(p.descricaoArtigoConcorrente || "");

        // A. Direct EAN, secondary competitor EANs, or article code match
        if (prodEan && (prodEan === targetEan || cleanProdEan === cleanTargetEan)) return true;
        if (prodCod && (prodCod === targetEan || cleanProdCod === cleanTargetEan)) return true;
        if (p.eansConcorrente) {
          const extraEans = String(p.eansConcorrente).split(",");
          for (let i = 0; i < extraEans.length; i++) {
            const rawExtra = extraEans[i].trim();
            if (rawExtra && (rawExtra === targetEan || rawExtra.replace(/^0+/, "") === cleanTargetEan)) {
              return true;
            }
          }
        }

        // B. Offline dictionary bridge match (only if valid for current insignia)
        if (dictCod && (prodCod === dictCod || cleanProdCod === cleanDictCod) && isEanValidForInsignia(dictEntry, insignia, targetEan)) return true;

        // C. Embedded CNP match in description (for parafarmacia where CNP is part of title)
        if (cleanTargetEan.length >= 6 && cleanTargetEan.length <= 8) {
          if (
            desc.includes(targetEan) || desc.includes(cleanTargetEan) ||
            concDesc.includes(targetEan) || concDesc.includes(cleanTargetEan)
          ) {
            return true;
          }
        }
        return false;
      };

      // Prefer uncollected items first
      const uncollected = cached.find((p) => matchesProduct(p) && !p.recolhido && !p.naoEncontrado);
      if (uncollected) return { status: "FOUND", product: uncollected, dictEntry: dictEntry || null };
      const anyMatch = cached.find(matchesProduct);
      if (anyMatch) return { status: "FOUND", product: anyMatch, dictEntry: dictEntry || null };

      // Scanned product is NOT in active basket, and the basket is fully cached locally!
      // NEVER make blocking network calls (apiFetch) which cause PDA scanner latency and dropped scans.
      const activeIsPara = isParafarmaciaBasket(basketId);
      if (activeIsPara) {
        const normActiveBasket = String(basketId).trim();
        const dictBasket = dictEntry?.numeroCabaz || dictEntry?.numero_cabaz;
        if (dictBasket && isParafarmaciaBasket(dictBasket) && String(dictBasket).trim() !== normActiveBasket) {
          return {
            status: "OTHER_BASKET",
            product: null,
            dictEntry: { ...(dictEntry || {}), numeroCabaz: String(dictBasket).trim() },
          };
        }
      }
      return { status: "NOT_RECOGNIZED", product: null };
    }
  } catch (e) {
    console.warn("findProductInBasket cache error:", e);
  }

  // 3. If article was not found in active basket:
  // Rule: Only articles belonging to a different parafarmácia (181..186) indicate
  // belonging to another basket when scanned inside a parafarmácia.
  // In all other cases (e.g. Cabaz 230, or article not in another parafarmácia),
  // return NOT_RECOGNIZED immediately so the user can create a new article without network lag!
  const activeIsPara = isParafarmaciaBasket(basketId);

  if (activeIsPara) {
    const normActiveBasket = String(basketId).trim();
    let otherBasketFound = null;

    // A. Check if dictEntry already has a parafarmacia basket different from active
    const dictBasket = dictEntry?.numeroCabaz || dictEntry?.numero_cabaz;
    if (dictBasket && isParafarmaciaBasket(dictBasket) && String(dictBasket).trim() !== normActiveBasket) {
      otherBasketFound = String(dictBasket).trim();
    }

    // B. Check other cached parafarmacia baskets for this store
    if (!otherBasketFound) {
      for (const pId of PARAFARMACIA_BASKET_IDS) {
        if (pId === normActiveBasket) continue;
        try {
          const otherCached = await getCachedProducts(semana, insignia, loja, pId);
          if (otherCached && Array.isArray(otherCached) && otherCached.length > 0) {
            const matchesOther = otherCached.find((p) => {
              const prodEan = String(p.ean || "").trim();
              const cleanProdEan = prodEan.replace(/^0+/, "");
              const prodCod = String(p.codigoArtigo || "").trim();
              const cleanProdCod = prodCod.replace(/^0+/, "");
              return (
                (prodEan && (prodEan === targetEan || cleanProdEan === cleanTargetEan)) ||
                (prodCod && (prodCod === targetEan || cleanProdCod === cleanTargetEan)) ||
                (dictCod && (prodCod === dictCod || cleanProdCod === cleanDictCod))
              );
            });
            if (matchesOther) {
              otherBasketFound = pId;
              break;
            }
          }
        } catch (_) {}
      }
    }

    if (otherBasketFound) {
      return {
        status: "OTHER_BASKET",
        product: null,
        dictEntry: { ...(dictEntry || {}), numeroCabaz: otherBasketFound },
      };
    }
  }

  // 4. Truly unrecognized in active basket -> allow user to create article!
  return { status: "NOT_RECOGNIZED", product: null };
};

