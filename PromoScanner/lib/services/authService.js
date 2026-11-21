import { API_BASE_URL_LOCAL } from "../config/config";
import { Platform } from "react-native";

const getBaseUrl = () => {
  let baseUrl = API_BASE_URL_LOCAL;
  if (Platform.OS === "android" && baseUrl.includes("localhost")) {
    baseUrl = baseUrl.replace("localhost", "10.0.2.2");
  } else if (Platform.OS === "android" && baseUrl.includes("127.0.0.1")) {
    baseUrl = baseUrl.replace("127.0.0.1", "10.0.2.2");
  }
  return baseUrl;
};

export const login = async (loginVal, password) => {
  let controller = null;
  let timeoutId = null;
  if (typeof AbortController !== "undefined") {
    controller = new AbortController();
    timeoutId = setTimeout(() => {
      try { controller.abort(); } catch (_e) {}
    }, 10000);
  }
  try {
    const response = await fetch(`${getBaseUrl()}/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ login: loginVal, password }),
      signal: controller ? controller.signal : undefined,
    });

    if (!response.ok) {
      throw new Error("Credenciais inválidas");
    }

    const data = await response.json();
    return data.token;
  } catch (error) {
    console.error("Login error:", error);
    return null;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
};

export const register = async (email, username, password) => {
  try {
    const response = await fetch(`${getBaseUrl()}/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, username, password }),
    });

    if (!response.ok) {
      throw new Error("Erro no registo");
    }

    return true;
  } catch (error) {
    console.error("Register error:", error);
    return false;
  }
};

export const forgotPassword = async (email) => {
  try {
    const response = await fetch(`${getBaseUrl()}/auth/forgot-password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email }),
    });

    if (!response.ok) {
      throw new Error("Email não encontrado");
    }

    return true;
  } catch (error) {
    console.error("Register error:", error);
    return false;
  }
};

export const resetPassword = async (email, code, newPassword) => {
  try {
    const response = await fetch(`${getBaseUrl()}/auth/reset-password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, code, newPassword }),
    });

    if (!response.ok) {
      throw new Error("Credenciais incorretas!");
    }

    return true;
  } catch (error) {
    console.error("Register error:", error);
    return false;
  }
};
