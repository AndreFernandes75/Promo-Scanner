import AsyncStorage from "@react-native-async-storage/async-storage";

const TOKEN_KEY = "auth_token";

export const saveToken = async (token) => {
  await AsyncStorage.setItem(TOKEN_KEY, token);
};

export const getToken = async () => {
  return await AsyncStorage.getItem(TOKEN_KEY);
};

export const removeToken = async () => {
  await AsyncStorage.removeItem(TOKEN_KEY);
};

const USER_KEY = "saved_login_user";
const PASS_KEY = "saved_login_pass";

export const saveCredentials = async (username, password) => {
  if (username) await AsyncStorage.setItem(USER_KEY, username);
  if (password) await AsyncStorage.setItem(PASS_KEY, password);
};

export const getCredentials = async () => {
  const username = await AsyncStorage.getItem(USER_KEY);
  const password = await AsyncStorage.getItem(PASS_KEY);
  return { username, password };
};

export const clearCredentials = async () => {
  await AsyncStorage.removeItem(USER_KEY);
  await AsyncStorage.removeItem(PASS_KEY);
};