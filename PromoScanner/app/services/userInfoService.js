import { API_BASE_URL_LOCAL } from "../config/config";

export const userInfo = async (token) => {
  try {
    const response = await fetch(`${API_BASE_URL_LOCAL}/user/info`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      throw new Error("Failed to fetch user info");
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error("User info error:", error);
    return null;
  }
};
