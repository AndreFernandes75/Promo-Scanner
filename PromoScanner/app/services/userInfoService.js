import { apiFetch } from "./api";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const userInfo = async () => {
  try {
    const response = await apiFetch("/user/info");

    if (!response.ok) {
      throw new Error("Failed to fetch user info");
    }

    const data = await response.json();
    try {
      await AsyncStorage.setItem("cached_user_info", JSON.stringify(data));
      if (data.username) {
        await AsyncStorage.setItem("logged_in_username", data.username);
      }
    } catch (e) {
      console.warn("Could not cache user info locally:", e);
    }
    return data;
  } catch (error) {
    console.error("User info error, falling back to local cache:", error);
    try {
      const cached = await AsyncStorage.getItem("cached_user_info");
      if (cached) {
        return JSON.parse(cached);
      }
      const localUsername = await AsyncStorage.getItem("logged_in_username");
      if (localUsername) {
        return { username: localUsername, role: "Shopper" };
      }
    } catch (e) {
      console.error("Error reading cached user info:", e);
    }
    return null;
  }
};
