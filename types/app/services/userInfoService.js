import { apiFetch } from "./api";

export const userInfo = async () => {
  try {
    const response = await apiFetch("/user/info");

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
