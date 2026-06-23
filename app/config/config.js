import { Platform } from "react-native";
import Constants from "expo-constants";

const getHostIp = () => {
  const manifest = Constants.expoConfig || Constants.manifest;
  const hostUri = manifest?.hostUri;
  if (hostUri) {
    return hostUri.split(":")[0];
  }
  return null;
};

const getBaseUrl = () => {
  if (__DEV__) {
    if (Platform.OS === "web") {
      return "http://localhost:8080";
    }
    const hostIp = getHostIp();
    if (hostIp) {
      return `http://${hostIp}:8080`;
    }
    // Fallback to the active Wi-Fi IP of the host machine
    return "http://192.168.1.71:8080";
  }
  // Production VM IP (bypasses Cloudflare bot challenges)
  return "http://46.101.216.233";
};

export const API_BASE_URL_LOCAL = getBaseUrl();
export const API_BASE_URL_MOBILE = getBaseUrl();
