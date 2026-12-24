import AsyncStorage from "@react-native-async-storage/async-storage";

const WEEK_KEY = "selected_week";
const INSIGNIA_KEY = "selected_insignia";
const LOJA_KEY = "selected_loja";
const CATEGORY_KEY = "selected_category";
const CATEGORY_FILTER_KEY = "selected_category_filter";
const CABAZ_TYPE_KEY = "selected_cabaz_type";
const ACTIVE_WEEK_KEY = "active_downloaded_week";
const FILTER_MARCA_PROPRIA_KEY = "selected_filter_marca_propria";

export const saveSelectedWeek = async (week) => {
  const currentWeek = await AsyncStorage.getItem(WEEK_KEY);
  if (currentWeek !== week) {
    await AsyncStorage.multiRemove([CATEGORY_KEY, CATEGORY_FILTER_KEY, FILTER_MARCA_PROPRIA_KEY]);
  }
  await AsyncStorage.setItem(WEEK_KEY, week);
};

export const getSelectedWeek = async () => {
  return await AsyncStorage.getItem(WEEK_KEY);
};

const normalizeInsignia = (insignia) => {
  if (!insignia) return "";
  const trim = insignia.trim();
  if (trim.toLowerCase() === "pingo doce") return "Pingo Doce";
  return trim.charAt(0).toUpperCase() + trim.slice(1).toLowerCase();
};

export const saveSelectedInsignia = async (insignia) => {
  const normalized = normalizeInsignia(insignia);
  const currentInsignia = await AsyncStorage.getItem(INSIGNIA_KEY);

  // A loja e a categoria pertencem à marca anteriormente selecionada.
  // Ao trocar de marca, removemos essas seleções para impedir que uma
  // recolha seja enviada com a combinação antiga de insígnia/loja.
  if (currentInsignia !== normalized) {
    await AsyncStorage.multiRemove([LOJA_KEY, CATEGORY_KEY, CATEGORY_FILTER_KEY]);
  }

  await AsyncStorage.setItem(INSIGNIA_KEY, normalized);
};

export const getSelectedInsignia = async () => {
  const val = await AsyncStorage.getItem(INSIGNIA_KEY);
  return normalizeInsignia(val);
};

export const saveSelectedLoja = async (loja) => {
  const currentLoja = await AsyncStorage.getItem(LOJA_KEY);
  if (currentLoja !== loja) {
    await AsyncStorage.multiRemove([CATEGORY_KEY, CATEGORY_FILTER_KEY]);
  }
  await AsyncStorage.setItem(LOJA_KEY, loja);
};

export const getSelectedLoja = async () => {
  return await AsyncStorage.getItem(LOJA_KEY);
};

export const saveSelectedCategory = async (category) => {
  if (category) {
    await AsyncStorage.setItem(CATEGORY_KEY, category);
  } else {
    await AsyncStorage.multiRemove([CATEGORY_KEY, CATEGORY_FILTER_KEY]);
  }
};

export const getSelectedCategory = async () => {
  return await AsyncStorage.getItem(CATEGORY_KEY);
};

export const saveSelectedCategoryFilter = async (filter) => {
  if (filter) {
    await AsyncStorage.setItem(CATEGORY_FILTER_KEY, JSON.stringify(filter));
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
      await AsyncStorage.setItem(CATEGORY_KEY, leaf);
    } else {
      await AsyncStorage.removeItem(CATEGORY_KEY);
    }
  } else {
    await AsyncStorage.multiRemove([CATEGORY_KEY, CATEGORY_FILTER_KEY]);
  }
};

export const getSelectedCategoryFilter = async () => {
  try {
    const raw = await AsyncStorage.getItem(CATEGORY_FILTER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const clearSelectedCategoryFilter = async () => {
  await AsyncStorage.multiRemove([CATEGORY_KEY, CATEGORY_FILTER_KEY]);
};

export const saveSelectedCabazType = async (type) => {
  await AsyncStorage.setItem(CABAZ_TYPE_KEY, type);
};

export const getSelectedCabazType = async () => {
  return await AsyncStorage.getItem(CABAZ_TYPE_KEY);
};

// Kept separate from selected_week: dashboard arrows change the viewed week,
// while this value changes only when the shopper presses DOWNLOAD.
const BASKET_ID_KEY = "selected_basket_id";
const BASKET_NAME_KEY = "selected_basket_name";

export const saveSelectedBasketId = async (id) => {
  const currentBasket = await AsyncStorage.getItem(BASKET_ID_KEY);
  if (currentBasket !== (id || "")) {
    await AsyncStorage.multiRemove([CATEGORY_KEY, CATEGORY_FILTER_KEY]);
  }
  await AsyncStorage.setItem(BASKET_ID_KEY, id || "");
};

export const getSelectedBasketId = async () => {
  return await AsyncStorage.getItem(BASKET_ID_KEY) || "";
};

export const saveSelectedBasketName = async (name) => {
  await AsyncStorage.setItem(BASKET_NAME_KEY, name);
};

export const getSelectedBasketName = async () => {
  return await AsyncStorage.getItem(BASKET_NAME_KEY) || "";
};

export const saveActiveWeek = async (week) => {
  await AsyncStorage.setItem(ACTIVE_WEEK_KEY, week);
};

export const getActiveWeek = async () => {
  return await AsyncStorage.getItem(ACTIVE_WEEK_KEY);
};

export const clearSelections = async () => {
  await AsyncStorage.multiRemove([WEEK_KEY, INSIGNIA_KEY, LOJA_KEY, CATEGORY_KEY, CATEGORY_FILTER_KEY, CABAZ_TYPE_KEY, BASKET_ID_KEY, BASKET_NAME_KEY, FILTER_MARCA_PROPRIA_KEY]);
};

const SCAN_MODE_KEY = "preferred_scan_mode";

export const savePreferredScanMode = async (mode) => {
  const week = await getSelectedWeek() || "default";
  const insignia = await getSelectedInsignia() || "default";
  const loja = await getSelectedLoja() || "default";
  const basketId = await getSelectedBasketId() || "default";
  const key = `${SCAN_MODE_KEY}_${week}_${insignia}_${loja}_${basketId}`;
  
  if (mode) {
    await AsyncStorage.setItem(key, mode);
  } else {
    await AsyncStorage.removeItem(key);
  }
};

export const getPreferredScanMode = async () => {
  const week = await getSelectedWeek() || "default";
  const insignia = await getSelectedInsignia() || "default";
  const loja = await getSelectedLoja() || "default";
  const basketId = await getSelectedBasketId() || "default";
  const key = `${SCAN_MODE_KEY}_${week}_${insignia}_${loja}_${basketId}`;
  
  return await AsyncStorage.getItem(key);
};

let inMemoryUsername = null;

export const getUsername = async () => {
  if (inMemoryUsername) return inMemoryUsername;
  const u = (await AsyncStorage.getItem("logged_in_username")) || "default";
  inMemoryUsername = u;
  return u;
};

export const getUsernameSync = () => inMemoryUsername || "default";

export const setCachedUsername = (u) => {
  inMemoryUsername = u;
};

export const normalizeBasketKeyId = (basketId) => {
  if (basketId === null || basketId === undefined) return "230";
  const s = String(basketId).trim();
  if (s === "" || s === "null" || s === "undefined" || s === "230") return "230";
  return s;
};

export const getHiddenSubmittedStores = async (username, week) => {
  try {
    const raw = await AsyncStorage.getItem(`hidden_submitted_stores_${username}_${week}`);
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
  await AsyncStorage.setItem(`hidden_submitted_stores_${username}_${week}`, JSON.stringify(next));
  return next;
};

export const removeHiddenSubmittedStore = async (username, week, storeKey) => {
  if (!storeKey) return await getHiddenSubmittedStores(username, week);
  const current = await getHiddenSubmittedStores(username, week);
  const parts = String(storeKey).split("|");
  const normBasket = parts.length >= 4 ? normalizeBasketKeyId(parts[3]) : "";
  const next = current.filter(k => {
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
  await AsyncStorage.setItem(`hidden_submitted_stores_${username}_${week}`, JSON.stringify(next));
  return next;
};

export const saveFilterMarcaPropria = async (active) => {
  if (active) {
    await AsyncStorage.setItem(FILTER_MARCA_PROPRIA_KEY, "true");
  } else {
    await AsyncStorage.removeItem(FILTER_MARCA_PROPRIA_KEY);
  }
};

export const getFilterMarcaPropria = async () => {
  const val = await AsyncStorage.getItem(FILTER_MARCA_PROPRIA_KEY);
  return val === "true";
};

export const clearFilterMarcaPropria = async () => {
  await AsyncStorage.removeItem(FILTER_MARCA_PROPRIA_KEY);
};
