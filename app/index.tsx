import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { removeToken } from "@/lib/storage/authService";
import { View, ActivityIndicator } from "react-native";
import { COLORS } from "../styles/styles";

export default function RootLayout() {
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const clearAuthOnLaunch = async () => {
      try {
        await removeToken();
      } catch (e) {
        console.error("Error clearing token on launch:", e);
      } finally {
        setLoading(false);
      }
    };
    clearAuthOnLaunch();
  }, []);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return <Redirect href="/login" />;
}
