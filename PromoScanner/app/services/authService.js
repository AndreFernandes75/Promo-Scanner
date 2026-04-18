import { API_BASE_URL_LOCAL } from "../config/config";

export const login = async (login, password) => {
  try {
    const response = await fetch(`${API_BASE_URL_LOCAL}/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ login, password }),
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

export const register = async (email, username, password) => {
  try {
    const response = await fetch(`${API_BASE_URL_LOCAL}/auth/register`, {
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
    const response = await fetch(`${API_BASE_URL_LOCAL}/auth/forgot-password`, {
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
    const response = await fetch(`${API_BASE_URL_LOCAL}/auth/reset-password`, {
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