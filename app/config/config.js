import { Platform } from "react-native";

const getBaseUrl = () => {
  // Se estiver a testar em desenvolvimento no computador (Expo Go local)
  if (__DEV__) {
    if (Platform.OS === "web") {
      return "http://localhost:8080";
    }
    // O seu IP local do computador
    return "http://192.168.1.71:8080"; 
  }
  
  // URL de Produção na Cloud (Cloudflare HTTPS)
  return "https://promoscanner.levelsourcelda.com";
};

export const API_BASE_URL_LOCAL = getBaseUrl();
export const API_BASE_URL_MOBILE = getBaseUrl();