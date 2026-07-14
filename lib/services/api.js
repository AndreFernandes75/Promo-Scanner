import { getToken } from "../storage/authService";
import { API_BASE_URL_LOCAL } from "../config/config";
import { Platform } from "react-native";

export const apiFetch = async (url, options = {}) => {
  const token = await getToken();

  let fullUrl = url;
  if (url.startsWith("/")) {
    let baseUrl = API_BASE_URL_LOCAL;
    if (Platform.OS === "android" && baseUrl.includes("localhost")) {
      baseUrl = baseUrl.replace("localhost", "10.0.2.2");
    } else if (Platform.OS === "android" && baseUrl.includes("127.0.0.1")) {
      baseUrl = baseUrl.replace("127.0.0.1", "10.0.2.2");
    }
    fullUrl = `${baseUrl}${url}`;
  }

  return fetch(fullUrl, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
      ...options.headers,
    },
  });
};