import { Platform } from "react-native";
import Constants from "expo-constants";

export const PROD_API_URL = "http://165.227.173.57:8080";
export const DEV_API_URL = "http://159.173.143.87:8080";

const getHostIp = () => {
  const manifest = Constants.expoConfig || Constants.manifest;
  const hostUri = manifest?.hostUri;
  if (hostUri) {
    return hostUri.split(":")[0];
  }
  return null;
};

const getBaseUrl = () => {
  // 1. Prioridade máxima: valor dinâmico injetado pelo app.config.js conforme a branch Git ativa
  const extraApiUrl = Constants.expoConfig?.extra?.apiBaseUrl;
  if (extraApiUrl) {
    return extraApiUrl;
  }

  // 2. Se o ambiente estiver explicitamente definido
  const appEnv = Constants.expoConfig?.extra?.appEnv;
  if (appEnv === "PROD") {
    return PROD_API_URL;
  }
  if (appEnv === "DEV") {
    return DEV_API_URL;
  }

  // 3. Em modo de desenvolvimento local (Expo Go / Metro web)
  if (__DEV__) {
    if (Platform.OS === "web") {
      return DEV_API_URL;
    }
    const hostIp = getHostIp();
    if (hostIp && hostIp !== "localhost" && hostIp !== "127.0.0.1") {
      return DEV_API_URL;
    }
    return DEV_API_URL;
  }

  // 4. Regra Estrita: Apenas 'main' acede à produção; fallback por omissão é DEV
  return DEV_API_URL;
};

export const API_BASE_URL_LOCAL = getBaseUrl();
export const IS_DEV_BUILD = Constants.expoConfig?.extra?.isDev ?? (API_BASE_URL_LOCAL === DEV_API_URL);
export const APP_ENV = Constants.expoConfig?.extra?.appEnv ?? (IS_DEV_BUILD ? "DEV" : "PROD");
export const GIT_BRANCH = Constants.expoConfig?.extra?.gitBranch ?? (IS_DEV_BUILD ? "develop" : "main");
