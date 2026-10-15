import AsyncStorage from "@react-native-async-storage/async-storage";

const WEEK_KEY = "selected_week";
const INSIGNIA_KEY = "selected_insignia";
const LOJA_KEY = "selected_loja";
const CATEGORY_KEY = "selected_category";
const CATEGORY_FILTER_KEY = "selected_category_filter";
const CABAZ_TYPE_KEY = "selected_cabaz_type";
const ACTIVE_WEEK_KEY = "active_downloaded_week";

export const saveSelectedWeek = async (week) => {
  await AsyncStorage.setItem(WEEK_KEY, week);
};

export const getSelectedWeek = async () => {
  return await AsyncStorage.getItem(WEEK_KEY);
};

export const saveSelectedInsignia = async (insignia) => {
  const currentInsignia = await AsyncStorage.getItem(INSIGNIA_KEY);

  // A loja e a categoria pertencem à marca anteriormente selecionada.
  // Ao trocar de marca, removemos essas seleções para impedir que uma
  // recolha seja enviada com a combinação antiga de insígnia/loja.
  if (currentInsignia !== insignia) {
    await AsyncStorage.multiRemove([LOJA_KEY, CATEGORY_KEY, CATEGORY_FILTER_KEY]);
  }

  await AsyncStorage.setItem(INSIGNIA_KEY, insignia);
};

export const getSelectedInsignia = async () => {
  return await AsyncStorage.getItem(INSIGNIA_KEY);
};

export const saveSelectedLoja = async (loja) => {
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
    const leaf = filter.categoria || filter.familia || filter.divisao || filter.area || "";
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
  await AsyncStorage.setItem(BASKET_ID_KEY, id);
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
  await AsyncStorage.multiRemove([WEEK_KEY, INSIGNIA_KEY, LOJA_KEY, CATEGORY_KEY, CATEGORY_FILTER_KEY, CABAZ_TYPE_KEY, BASKET_ID_KEY, BASKET_NAME_KEY]);
};
