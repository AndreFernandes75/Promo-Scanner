import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useState, useEffect } from "react";
import { useSafeAreaInsets, SafeAreaView } from "react-native-safe-area-context";
import { TouchableOpacity, View, Image, Text, FlatList, ActivityIndicator, Alert } from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";
import { apiFetch } from "@/lib/services/api";
import { getSelectedWeek, saveSelectedInsignia } from "@/lib/storage/selectionService";
import { getStoreLogo } from "@/utils/storeLogos";
import { hasActiveStoreProgress } from "@/lib/storage/offlineService";
import AsyncStorage from "@react-native-async-storage/async-storage";

export default function BrandPage() {
  const navigation = useNavigation();
  const [insignias, setInsignias] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);



  useEffect(() => {
    const fetchInsignias = async () => {
      try {
        const week = await getSelectedWeek();
        if (!week) {
          setLoading(false);
          return;
        }

        let data: { insignia: string; loja: string }[] = [];
        try {
          const res = await apiFetch(`/api/cabaz/lojas-insignias?semana=${encodeURIComponent(week)}`, { timeout: 3000, retries: 1 });
          if (res.ok) {
            data = await res.json();
            if (Array.isArray(data) && data.length > 0) {
              await AsyncStorage.setItem(`cached_lojas_insignias_${week}`, JSON.stringify(data));
            }
          }
        } catch (e) {
          console.warn("Offline: failed to fetch lojas-insignias", e);
        }

        if (!data || data.length === 0) {
          try {
            const cachedStr = await AsyncStorage.getItem(`cached_lojas_insignias_${week}`);
            if (cachedStr) {
              data = JSON.parse(cachedStr);
            }
          } catch (e) {}
        }

        if (data && data.length > 0) {
          // Extract unique insignia names by using a Map (case-insensitive) and then sort them alphabetically
          const map = new Map<string, string>();
          data.forEach(item => {
            if (item.insignia && item.insignia.trim()) {
              const trimmed = item.insignia.trim();
              const key = trimmed.toLowerCase();
              if (!map.has(key)) {
                map.set(key, trimmed);
              }
            }
          });
          const uniqueInsignias = Array.from(map.values()).sort((a, b) =>
            a.localeCompare(b, "pt", { sensitivity: "base" })
          );

          setInsignias(uniqueInsignias);
        }
      } catch (e) {
        console.error("Error loading insignias:", e);
      } finally {
        setLoading(false);
      }
    };
    fetchInsignias();
  }, []);

  const handleInsigniaSelect = async (insignia: string) => {
    await saveSelectedInsignia(insignia);
    router.replace("/locationPage");
  };

  return (
    <SafeAreaView edges={["bottom"]} style={{ flex: 1, backgroundColor: COLORS.white }}>
      <View
        style={{
          backgroundColor: COLORS.primary,
          paddingTop: 10,
        }}
      >
        <View style={GLOBAL_STYLES.navbar}>
          <TouchableOpacity
            style={GLOBAL_STYLES.menuIcon}
            onPress={() => router.replace("/(drawer)/basketPage")}
          >
            <Ionicons
              name="arrow-back"
              size={FONT_SIZE.xxlarge}
              color={COLORS.white}
            />
          </TouchableOpacity>

          <View style={GLOBAL_STYLES.logoNavbarContainer}>
            <Image
              source={require("@/assets/images/promo_scanner.png")}
              style={GLOBAL_STYLES.logoNavbar}
            />
          </View>

          <TouchableOpacity
            style={{ width: 50, justifyContent: "center", alignItems: "flex-end" }}
            onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
          >
            <Ionicons
              name="menu"
              size={FONT_SIZE.xxlarge}
              color={COLORS.white}
            />
          </TouchableOpacity>
        </View>
      </View>

      <View style={GLOBAL_STYLES.viewTitleListOfProducts}>
        <Text style={GLOBAL_STYLES.textTitleListOfProducts}>
          SELECIONE A MARCA
        </Text>
      </View>

      {loading ? (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={insignias}
          keyExtractor={(item, index) => index.toString()}
          contentContainerStyle={{ padding: 16 }}
          style={{ flex: 1 }}
          renderItem={({ item }) => (
            <View style={GLOBAL_STYLES.card}>
              <TouchableOpacity
                style={{ flexDirection: "row", alignItems: "center" }}
                onPress={() => handleInsigniaSelect(item)}
              >
                <Image
                  source={getStoreLogo(item)}
                  style={GLOBAL_STYLES.imageSelectStore}
                />
                <Text style={GLOBAL_STYLES.textSelectStore}>{item}</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}
