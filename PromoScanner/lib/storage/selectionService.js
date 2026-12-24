import AsyncStorage from "@react-native-async-storage/async-storage";

const WEEK_KEY = "selected_week";
const INSIGNIA_KEY = "selected_insignia";
const LOJA_KEY = "selected_loja";
const CATEGORY_KEY = "selected_category";
const CATEGORY_FILTER_KEY = "selected_category_filter";
const CABAZ_TYPE_KEY = "selected_cabaz_type";
const ACTIVE_WEEK_KEY = "active_downloaded_week";
const FILTER_MARCA_PROPRIA_KEY = "selected_filter_marca_propria";

// Read-through in-memory cache for 0ms navigation & screen transitions
const memStore = new Map();

const getCachedItem = async (key) => {
  if (memStore.has(key)) {
    return memStore.get(key);
  }
  const val = await AsyncStorage.getItem(key);
  memStore.set(key, val);
  return val;
};

const setCachedItem = async (key, val) => {
  memStore.set(key, val);
  await AsyncStorage.setItem(key, val);
};

const removeCachedItem = async (key) => {
  memStore.set(key, null);
  await AsyncStorage.removeItem(key);
};

const removeCachedItems = async (keys) => {
  for (const k of keys) {
    memStore.set(k, null);
  }
  await AsyncStorage.multiRemove(keys);
};

export const saveSelectedWeek = async (week) => {
  const currentWeek = await getCachedItem(WEEK_KEY);
  if (currentWeek !== week) {
    await removeCachedItems([CATEGORY_KEY, CATEGORY_FILTER_KEY, FILTER_MARCA_PROPRIA_KEY]);
  }
  await setCachedItem(WEEK_KEY, week);
};

export const getSelectedWeek = async () => {
  return await getCachedItem(WEEK_KEY);
};

const normalizeInsignia = (insignia) => {
  if (!insignia) return "";
  const trim = insignia.trim();
  if (trim.toLowerCase() === "pingo doce") return "Pingo Doce";
  return trim.charAt(0).toUpperCase() + trim.slice(1).toLowerCase();
};

export const saveSelectedInsignia = async (insignia) => {
  const normalized = normalizeInsignia(insignia);
  const currentInsignia = await getCachedItem(INSIGNIA_KEY);

  // A loja e a categoria pertencem à marca anteriormente selecionada.
  // Ao trocar de marca, removemos essas seleções para impedir que uma
  // recolha seja enviada com a combinação antiga de insígnia/loja.
  if (currentInsignia !== normalized) {
    await removeCachedItems([LOJA_KEY, CATEGORY_KEY, CATEGORY_FILTER_KEY]);
  }

  await setCachedItem(INSIGNIA_KEY, normalized);
};

export const getSelectedInsignia = async () => {
  const val = await getCachedItem(INSIGNIA_KEY);
  return normalizeInsignia(val);
};

export const saveSelectedLoja = async (loja) => {
  const currentLoja = await getCachedItem(LOJA_KEY);
  if (currentLoja !== loja) {
    await removeCachedItems([CATEGORY_KEY, CATEGORY_FILTER_KEY]);
  }
  await setCachedItem(LOJA_KEY, loja);
};

export const getSelectedLoja = async () => {
  return await getCachedItem(LOJA_KEY);
};

export const saveSelectedCategory = async (category) => {
  if (category) {
    await setCachedItem(CATEGORY_KEY, category);
  } else {
    await removeCachedItems([CATEGORY_KEY, CATEGORY_FILTER_KEY]);
  }
};

export const getSelectedCategory = async () => {
  return await getCachedItem(CATEGORY_KEY);
};

export const saveSelectedCategoryFilter = async (filter) => {
  if (filter) {
    await setCachedItem(CATEGORY_FILTER_KEY, JSON.stringify(filter));
    // Also keep legacy CATEGORY_KEY in sync with the leaf level for backwards compatibility
    const firstRule =
      Array.isArray(filter.selections) && filter.selections.length > 0
        ? filter.selections[0]
        : filter;
    const leaf =
      firstRule.categoria ||
      firstRule.familia ||
      firstRule.divisao ||
      firstRule.area ||
      "";
    if (leaf) {
      await setCachedItem(CATEGORY_KEY, leaf);
    } else {
      await removeCachedItem(CATEGORY_KEY);
    }
  } else {
    await removeCachedItems([CATEGORY_KEY, CATEGORY_FILTER_KEY]);
  }
};

export const getSelectedCategoryFilter = async () => {
  try {
    const raw = await getCachedItem(CATEGORY_FILTER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const clearSelectedCategoryFilter = async () => {
  await removeCachedItems([CATEGORY_KEY, CATEGORY_FILTER_KEY]);
};

export const saveSelectedCabazType = async (type) => {
  await setCachedItem(CABAZ_TYPE_KEY, type);
};

export const getSelectedCabazType = async () => {
  return await getCachedItem(CABAZ_TYPE_KEY);
};

// Kept separate from selected_week: dashboard arrows change the viewed week,
// while this value changes only when the shopper presses DOWNLOAD.
const BASKET_ID_KEY = "selected_basket_id";
const BASKET_NAME_KEY = "selected_basket_name";

export const saveSelectedBasketId = async (id) => {
  const currentBasket = await getCachedItem(BASKET_ID_KEY);
  if (currentBasket !== (id || "")) {
    await removeCachedItems([CATEGORY_KEY, CATEGORY_FILTER_KEY]);
  }
  await setCachedItem(BASKET_ID_KEY, id || "");
};

export const getSelectedBasketId = async () => {
  return (await getCachedItem(BASKET_ID_KEY)) || "";
};

export const saveSelectedBasketName = async (name) => {
  await setCachedItem(BASKET_NAME_KEY, name);
};

export const getSelectedBasketName = async () => {
  return (await getCachedItem(BASKET_NAME_KEY)) || "";
};

export const saveActiveWeek = async (week) => {
  await setCachedItem(ACTIVE_WEEK_KEY, week);
};

export const getActiveWeek = async () => {
  return await getCachedItem(ACTIVE_WEEK_KEY);
};

export const clearSelections = async () => {
  await removeCachedItems([
    WEEK_KEY,
    INSIGNIA_KEY,
    LOJA_KEY,
    CATEGORY_KEY,
    CATEGORY_FILTER_KEY,
    CABAZ_TYPE_KEY,
    BASKET_ID_KEY,
    BASKET_NAME_KEY,
    FILTER_MARCA_PROPRIA_KEY,
  ]);
};

const SCAN_MODE_KEY = "preferred_scan_mode";

export const savePreferredScanMode = async (mode) => {
  const week = (await getSelectedWeek()) || "default";
  const insignia = (await getSelectedInsignia()) || "default";
  const loja = (await getSelectedLoja()) || "default";
  const basketId = (await getSelectedBasketId()) || "default";
  const key = `${SCAN_MODE_KEY}_${week}_${insignia}_${loja}_${basketId}`;

  if (mode) {
    await setCachedItem(key, mode);
  } else {
    await removeCachedItem(key);
  }
};

export const getPreferredScanMode = async () => {
  const week = (await getSelectedWeek()) || "default";
  const insignia = (await getSelectedInsignia()) || "default";
  const loja = (await getSelectedLoja()) || "default";
  const basketId = (await getSelectedBasketId()) || "default";
  const key = `${SCAN_MODE_KEY}_${week}_${insignia}_${loja}_${basketId}`;

  return await getCachedItem(key);
};

let inMemoryUsername = null;

export const getUsername = async () => {
  if (inMemoryUsername) return inMemoryUsername;
  const u = (await getCachedItem("logged_in_username")) || "default";
  inMemoryUsername = u;
  return u;
};

export const getUsernameSync = () => inMemoryUsername || "default";

export const setCachedUsername = (u) => {
  inMemoryUsername = u;
  memStore.set("logged_in_username", u);
};

export const normalizeBasketKeyId = (basketId) => {
  if (basketId === null || basketId === undefined) return "230";
  const s = String(basketId).trim();
  if (s === "" || s === "null" || s === "undefined" || s === "230") return "230";
  return s;
};

export const getHiddenSubmittedStores = async (username, week) => {
  try {
    const raw = await getCachedItem(`hidden_submitted_stores_${username}_${week}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const addHiddenSubmittedStore = async (username, week, storeKey) => {
  if (!storeKey) return await getHiddenSubmittedStores(username, week);
  const current = await getHiddenSubmittedStores(username, week);
  if (current.includes(storeKey)) return current;
  const next = [...current, storeKey];
  await setCachedItem(`hidden_submitted_stores_${username}_${week}`, JSON.stringify(next));
  return next;
};

export const removeHiddenSubmittedStore = async (username, week, storeKey) => {
  if (!storeKey) return await getHiddenSubmittedStores(username, week);
  const current = await getHiddenSubmittedStores(username, week);
  const parts = String(storeKey).split("|");
  const normBasket = parts.length >= 4 ? normalizeBasketKeyId(parts[3]) : "";
  const next = current.filter((k) => {
    if (k === storeKey) return false;
    if (parts.length >= 4) {
      const kParts = String(k).split("|");
      if (
        kParts.length >= 4 &&
        kParts[0] === parts[0] &&
        kParts[1] === parts[1] &&
        kParts[2] === parts[2] &&
        normalizeBasketKeyId(kParts[3]) === normBasket
      ) {
        return false;
      }
    }
    return true;
  });
  await setCachedItem(`hidden_submitted_stores_${username}_${week}`, JSON.stringify(next));
  return next;
};

export const saveFilterMarcaPropria = async (active) => {
  if (active) {
    await setCachedItem(FILTER_MARCA_PROPRIA_KEY, "true");
  } else {
    await removeCachedItem(FILTER_MARCA_PROPRIA_KEY);
  }
};

export const getFilterMarcaPropria = async () => {
  const val = await getCachedItem(FILTER_MARCA_PROPRIA_KEY);
  return val === "true";
};

export const clearFilterMarcaPropria = async () => {
  await removeCachedItem(FILTER_MARCA_PROPRIA_KEY);
};
