import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useState, useCallback } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  TouchableOpacity,
  View,
  Image,
  Text,
  FlatList,
  ActivityIndicator,
} from "react-native";
import {
  DrawerActions,
  useNavigation,
  useFocusEffect,
} from "@react-navigation/native";
import { router } from "expo-router";
import { apiFetch } from "@/lib/services/api";
import {
  getSelectedWeek,
  getSelectedInsignia,
  getSelectedLoja,
  saveSelectedCategory,
} from "@/lib/storage/selectionService";
import { cacheProducts, getCachedProducts } from "@/lib/storage/offlineService";

export default function CategoriesPage() {
  const navigation = useNavigation();
  const [categories, setCategories] = useState<string[]>([]);
  const [articles, setArticles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      const fetchCategories = async () => {
        try {
          const week = await getSelectedWeek();
          const insignia = await getSelectedInsignia();
          const loja = await getSelectedLoja();

          if (!week || !insignia || !loja) {
            setLoading(false);
            return;
          }

          // 1. Try to load from local cache first
          let cached = await getCachedProducts(week, insignia, loja);
          if (cached) {
            setArticles(cached);
            const uniqueCats = Array.from(
              new Set(
                cached
                  .map((item: any) => item.descricaoDivisao)
                  .filter(Boolean),
              ),
            ) as string[];
            setCategories(uniqueCats);
            setLoading(false);
          }

          // 2. Fetch fresh list from server in background/fallback
          try {
            const res = await apiFetch(
              `/api/cabaz/search?semana=${encodeURIComponent(week)}&insignia=${encodeURIComponent(insignia)}&loja=${encodeURIComponent(loja)}&size=2000`,
            );
            if (res.ok) {
              const data = await res.json();
              const freshArticles = data.content || [];
              await cacheProducts(week, insignia, loja, freshArticles);
              setArticles(freshArticles);
              const uniqueCats = Array.from(
                new Set(
                  freshArticles
                    .map((item: any) => item.descricaoDivisao)
                    .filter(Boolean),
                ),
              ) as string[];
              setCategories(uniqueCats);
            }
          } catch (apiErr) {
            console.log(
              "Background categories sync error (possibly offline):",
              apiErr,
            );
          }
        } catch (e) {
          console.error("Error loading categories:", e);
        } finally {
          setLoading(false);
        }
      };

      fetchCategories();
    }, []),
  );

  const handleCategorySelect = async (category: string) => {
    await saveSelectedCategory(category);
    router.replace("/(drawer)/listOfProducts");
  };

  const isCategoryCompleted = (categoryName: string) => {
    const catProducts = articles.filter(
      (p) => p.descricaoDivisao === categoryName,
    );
    if (catProducts.length === 0) return false;
    return catProducts.every((p) => p.recolhido);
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
            onPress={() => router.replace("/(drawer)/scanOptions")}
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
            style={{
              width: 50,
              justifyContent: "center",
              alignItems: "flex-end",
            }}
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
          SELECIONE UMA DIVISÃO
        </Text>
      </View>

      {loading ? (
        <View
          style={{ flex: 1, justifyContent: "center", alignItems: "center" }}
        >
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={categories}
          keyExtractor={(item, index) => index.toString()}
          contentContainerStyle={{ padding: 16 }}
          renderItem={({ item }) => {
            const completed = isCategoryCompleted(item);
            return (
              <TouchableOpacity
                style={[
                  GLOBAL_STYLES.card2,
                  {
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                    paddingHorizontal: 20,
                    height: "auto",
                    minHeight: 64,
                    paddingVertical: 12,
                    marginBottom: 12,
                    backgroundColor: completed ? "rgba(139, 196, 63, 0.1)" : COLORS.white,
                    borderColor: completed ? COLORS.primary : "#EEE",
                    borderWidth: 1,
                  },
                ]}
                onPress={() => handleCategorySelect(item)}
                disabled={completed}
              >
                <View style={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
                  <Ionicons
                    name="folder-open-outline"
                    size={24}
                    color={completed ? COLORS.primary : COLORS.gray}
                    style={{ marginRight: 14 }}
                  />
                  <Text
                    style={{
                      color: completed ? COLORS.primary : COLORS.black,
                      fontSize: FONT_SIZE.large,
                      fontWeight: "600",
                    }}
                  >
                    {item}
                  </Text>
                </View>

                {completed ? (
                  <Ionicons
                    name="checkmark-circle"
                    size={26}
                    color={COLORS.primary}
                  />
                ) : (
                  <Ionicons
                    name="chevron-forward"
                    size={24}
                    color={COLORS.primary}
                  />
                )}
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );
}
