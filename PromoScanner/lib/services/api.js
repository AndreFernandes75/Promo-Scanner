import { getToken, saveToken, getCredentials } from "../storage/authService";
import { login } from "./authService";
import { API_BASE_URL_LOCAL } from "../config/config";
import { Platform } from "react-native";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const doFetch = async (fullUrl, options, token, timeoutMs) => {
  let controller = null;
  let timeoutId = null;

  if (timeoutMs && timeoutMs > 0 && typeof AbortController !== "undefined") {
    controller = new AbortController();
    timeoutId = setTimeout(() => {
      try {
        controller.abort();
      } catch (_e) {
        // ignore
      }
    }, timeoutMs);
  }

  try {
    const response = await fetch(fullUrl, {
      ...options,
      signal: controller ? controller.signal : options.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token && { Authorization: `Bearer ${token}` }),
        ...options.headers,
      },
    });
    return response;
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
};

export const apiFetch = async (url, options = {}, retries = 3) => {
  let token = await getToken();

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

  const maxAttempts = options.retries !== undefined ? options.retries : retries;
  const timeoutMs = options.timeout !== undefined ? options.timeout : 20000;
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      let response = await doFetch(fullUrl, options, token, timeoutMs);

      // Handle token expiration or unauthorized (401)
      if (response.status === 401) {
        try {
          const { username, password } = await getCredentials();
          if (username && password) {
            const newToken = await login(username, password);
            if (newToken) {
              await saveToken(newToken);
              token = newToken;
              response = await doFetch(fullUrl, options, token, timeoutMs);
            }
          }
        } catch (authErr) {
          console.warn("Silent re-authentication failed:", authErr);
        }
      }

      return response;
    } catch (networkErr) {
      lastError = networkErr;
      if (attempt < maxAttempts) {
        await wait(Math.min(attempt * 1200, 2000));
      }
    }
  }

  throw lastError || new Error("Erro de ligação à rede");
};