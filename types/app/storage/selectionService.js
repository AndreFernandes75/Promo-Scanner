import AsyncStorage from "@react-native-async-storage/async-storage";

const WEEK_KEY = "selected_week";
const INSIGNIA_KEY = "selected_insignia";
const LOJA_KEY = "selected_loja";
const CATEGORY_KEY = "selected_category";
const CABAZ_TYPE_KEY = "selected_cabaz_type";

export const saveSelectedWeek = async (week) => {
  await AsyncStorage.setItem(WEEK_KEY, week);
};

export const getSelectedWeek = async () => {
  return await AsyncStorage.getItem(WEEK_KEY);
};

export const saveSelectedInsignia = async (insignia) => {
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
    await AsyncStorage.removeItem(CATEGORY_KEY);
  }
};

export const getSelectedCategory = async () => {
  return await AsyncStorage.getItem(CATEGORY_KEY);
};

export const saveSelectedCabazType = async (type) => {
  await AsyncStorage.setItem(CABAZ_TYPE_KEY, type);
};

export const getSelectedCabazType = async () => {
  return await AsyncStorage.getItem(CABAZ_TYPE_KEY);
};

export const clearSelections = async () => {
  await AsyncStorage.multiRemove([WEEK_KEY, INSIGNIA_KEY, LOJA_KEY, CATEGORY_KEY, CABAZ_TYPE_KEY]);
};
