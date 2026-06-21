import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useState, useEffect } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { TouchableOpacity, View, Image, Text, FlatList, ActivityIndicator } from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";
import { apiFetch } from "../services/api";
import { getSelectedWeek, saveSelectedInsignia } from "../storage/selectionService";

export default function BrandPage() {
  const navigation = useNavigation();
  const [insignias, setInsignias] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const getInsigniaImage = (insigniaName: string) => {
    const name = insigniaName.toUpperCase();
    if (name.includes("CONTINENTE") || name.includes("CNT")) {
      return require("../../assets/images/stores/continente.png");
    } else if (name.includes("AUCHAN")) {
      return require("../../assets/images/stores/auchan.jpeg");
    } else if (name.includes("ALDI")) {
      return require("../../assets/images/stores/aldi.jpeg");
    } else if (name.includes("LIDL")) {
      return require("../../assets/images/stores/lidl.jpeg");
    } else if (name.includes("MERCADONA")) {
      return require("../../assets/images/stores/mercadona.jpeg");
    } else if (name.includes("INTER")) {
      return require("../../assets/images/stores/intermache.png");
    }
    return require("../../assets/images/stores/mercadona.jpeg"); // fallback
  };

  useEffect(() => {
    const fetchInsignias = async () => {
      try {
        const week = await getSelectedWeek();
        if (!week) {
          setLoading(false);
          return;
        }

        const res = await apiFetch(`/api/cabaz/lojas-insignias?semana=${encodeURIComponent(week)}`);
        if (res.ok) {
          const data: { insignia: string; loja: string }[] = await res.json();
          // Extract unique insignia names
          const uniqueInsignias = Array.from(new Set(data.map(item => item.insignia)));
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
    <View style={{ flex: 1, backgroundColor: COLORS.white }}>
      <SafeAreaView
        style={{
          backgroundColor: COLORS.primary,
        }}
        edges={["top"]}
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
              source={require("@/assets/images/promo_scanner.jpg")}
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
      </SafeAreaView>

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
          renderItem={({ item }) => (
            <View style={GLOBAL_STYLES.card}>
              <TouchableOpacity
                style={{ flexDirection: "row", alignItems: "center" }}
                onPress={() => handleInsigniaSelect(item)}
              >
                <Image
                  source={getInsigniaImage(item)}
                  style={GLOBAL_STYLES.imageSelectStore}
                />
                <Text style={GLOBAL_STYLES.textSelectStore}>{item}</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}
    </View>
  );
}
