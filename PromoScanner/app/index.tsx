import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { getToken } from "@/lib/storage/authService";
import { requestGpsPermission } from "@/lib/services/gpsService";
import { View, ActivityIndicator } from "react-native";
import { COLORS } from "../styles/styles";

export default function RootLayout() {
  const [loading, setLoading] = useState(true);
  const [hasToken, setHasToken] = useState(false);

  useEffect(() => {
    const checkAuthOnLaunch = async () => {
      try {
        const token = await getToken();
        setHasToken(Boolean(token));
        if (token) {
          requestGpsPermission().catch(() => {});
        }
      } catch (e) {
        console.error("Error checking token on launch:", e);
        setHasToken(false);
      } finally {
        setLoading(false);
      }
    };
    checkAuthOnLaunch();
  }, []);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return hasToken ? <Redirect href="/(drawer)/home" /> : <Redirect href="/login" />;
}
