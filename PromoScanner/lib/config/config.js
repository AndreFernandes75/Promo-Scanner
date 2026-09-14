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
  // Set this to true to use the remote server during development
  const USE_REMOTE_SERVER = false;

  if (USE_REMOTE_SERVER) {
    return "http://165.227.173.57:8080";
  }

  if (__DEV__) {
    if (Platform.OS === "web") {
      return "http://165.227.173.57:8080";
    }
    const hostIp = getHostIp();
    if (hostIp) {
      return `http://165.227.173.57:8080`;
    }
    // Fallback to the active Wi-Fi IP of the host machine
    return "http://192.168.1.71:8080";
  }
  // Production VM IP (bypasses Cloudflare bot challenges)
  return "http://165.227.173.57:8080";
};

export const API_BASE_URL_LOCAL = getBaseUrl();
