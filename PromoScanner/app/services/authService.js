import { API_BASE_URL_LOCAL } from "../config/config";

export const login = async (username, password) => {
  try {
    const response = await fetch(`${API_BASE_URL_LOCAL}/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ username, password }),
    });

    if (!response.ok) {
      throw new Error("Credenciais inválidas");
    }

    const data = await response.json();
    return data.token;
  } catch (error) {
    console.error("Login error:", error);
    return null;
  }
};

export const register = async (username, password) => {
  try {
    const response = await fetch(`${API_BASE_URL_LOCAL}/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ username, password }),
    });

    if (!response.ok) {
      throw new Error("Erro no registo");
    }

    return true; // success only
  } catch (error) {
    console.error("Register error:", error);
    return false;
  }
};