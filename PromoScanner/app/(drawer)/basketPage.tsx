import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useSafeAreaInsets, SafeAreaView } from "react-native-safe-area-context";
import { TouchableOpacity, View, Image, Text, FlatList, Alert } from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";
import { saveSelectedCabazType, saveSelectedBasketId, saveSelectedBasketName, getSelectedWeek } from "@/lib/storage/selectionService";
import { userInfo } from "@/lib/services/userInfoService";
import { apiFetch } from "@/lib/services/api";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { ActivityIndicator } from "react-native";
import { hasActiveStoreProgress, saveOfflineDictionary } from "@/lib/storage/offlineService";

  const fetchOfflineDictionary = async () => {
    try {
      const dictRes = await apiFetch(`/api/cabaz/offline-dictionary`);
      if (dictRes?.ok) {
        const dictData = await dictRes.json();
        await AsyncStorage.setItem("offlineDictionary", JSON.stringify(dictData));
        await saveOfflineDictionary(dictData);
      }
    } catch(e) {
      console.log("Could not fetch offline dictionary on basketPage", e);
    }
  };

export default function BasketPage() {
  const navigation = useNavigation();
  const [allowedBaskets, setAllowedBaskets] = React.useState<any[]>([
    {
      name: "CABAZ SEMANAL",
      type: "semanal",
    },
  ]);
  const [showSubBaskets, setShowSubBaskets] = React.useState(false);
  const [subBaskets, setSubBaskets] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    const checkActive = async () => {
      const active = await hasActiveStoreProgress();
      if (active) {
        Alert.alert(
          "Recolha em curso",
          "Tem uma recolha em curso. Conclua-a ou elimine-a antes de poder selecionar outro cabaz.",
          [{ text: "OK", onPress: () => router.replace("/home") }]
        );
      }
    };
    checkActive();
  }, []);

  React.useEffect(() => {
    const checkRole = async () => {
      const u = await userInfo();
      if (u) {
        const roleUpper = u.role ? u.role.toUpperCase() : "";
        if (roleUpper === "ADMIN" || roleUpper === "SHOPPERLIVRE") {
          setAllowedBaskets([
            {
              name: "CABAZ SEMANAL",
              type: "semanal",
            },
            {
              name: "SHOPPING LIVRE",
              type: "livre",
            },
          ]);
        }
      }
    };
    checkRole();
  }, []);

  const handleCabazSelect = async (item: any) => {
    if (item.type === "livre") {
      await saveSelectedCabazType("livre");
      await saveSelectedBasketId("");
      await saveSelectedBasketName("SHOPPING LIVRE");
      await fetchOfflineDictionary();
              router.replace("/brandPage");
    } else {
      setLoading(true);
      try {
        const week = await getSelectedWeek();
        if (week) {
          const res = await apiFetch(`/api/cabaz/cabazes-unicos?semana=${encodeURIComponent(week)}`);
          if (res.ok) {
            const data = await res.json();
            if (data && data.length > 0) {
              // Deduplicate by numeroCabaz and prefer specific name (e.g. "CENTRAL TOTAL") over generic "CABAZ SEMANAL"
              const uniqueMap = new Map<string, any>();
              for (const item of data) {
                const num = String(item.numeroCabaz || "").trim();
                const desc = String(item.descricaoCabaz || "").trim();
                if (!uniqueMap.has(num) || desc.toUpperCase() !== "CABAZ SEMANAL") {
                  uniqueMap.set(num, item);
                }
              }
              const cleanData = Array.from(uniqueMap.values());
              setSubBaskets(cleanData);
              setShowSubBaskets(true);
            } else {
              // No sub baskets seeded, fall back to default
              await saveSelectedCabazType("semanal");
              await saveSelectedBasketId("");
              await saveSelectedBasketName("CABAZ SEMANAL");
              await fetchOfflineDictionary();
              router.replace("/brandPage");
            }
          } else {
            // Error/offline fallback
            await saveSelectedCabazType("semanal");
            await saveSelectedBasketId("");
            await saveSelectedBasketName("CABAZ SEMANAL");
            await fetchOfflineDictionary();
              router.replace("/brandPage");
          }
        }
      } catch (e) {
        console.error("Error fetching sub-baskets:", e);
        await saveSelectedCabazType("semanal");
        await saveSelectedBasketId("");
        await saveSelectedBasketName("CABAZ SEMANAL");
        await fetchOfflineDictionary();
              router.replace("/brandPage");
      } finally {
        setLoading(false);
      }
    }
  };

  const handleSubBasketSelect = async (sub: any) => {
    await saveSelectedCabazType("semanal");
    await saveSelectedBasketId(sub.numeroCabaz);
    await saveSelectedBasketName(sub.descricaoCabaz);
    await fetchOfflineDictionary();
              router.replace("/brandPage");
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
            onPress={() => {
              if (showSubBaskets) {
                setShowSubBaskets(false);
              } else {
                router.replace("/(drawer)/home");
              }
            }}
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
          {showSubBaskets ? "SELECIONE O TIPO DE CABAZ" : "SELECIONE O CABAZ"}
        </Text>
      </View>

      {loading ? (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={showSubBaskets ? subBaskets : allowedBaskets}
          keyExtractor={(item, index) => index.toString()}
          contentContainerStyle={{ padding: 16 }}
          style={{ flex: 1 }}
          renderItem={({ item }) => (
            <View style={GLOBAL_STYLES.card}>
              <TouchableOpacity
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  paddingVertical: 4,
                }}
                onPress={() => {
                  if (showSubBaskets) {
                    handleSubBasketSelect(item);
                  } else {
                    handleCabazSelect(item);
                  }
                }}
              >
                <Text style={[GLOBAL_STYLES.textSelectStore, { marginLeft: 0, textAlign: "center" }]}>
                  {showSubBaskets ? item.descricaoCabaz : item.name}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}
