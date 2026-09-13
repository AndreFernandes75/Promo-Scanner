import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useState, useCallback } from "react";
import { useSafeAreaInsets, SafeAreaView } from "react-native-safe-area-context";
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
  const [selectedDivision, setSelectedDivision] = useState<string | null>(null);
  const [articles, setArticles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      const fetchCategories = async () => {
        try {
          const [week, insignia, loja] = await Promise.all([
            getSelectedWeek(),
            getSelectedInsignia(),
            getSelectedLoja()
          ]);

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

          // 2. Fetch fresh list from server if not cached
          if (!cached || cached.length === 0) {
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

  const handleCategorySelect = async (item: string) => {
    if (!selectedDivision) {
      setSelectedDivision(item);
    } else {
      await saveSelectedCategory(item);
      router.replace("/(drawer)/listOfProducts");
    }
  };

  const isCategoryCompleted = (categoryName: string) => {
    const catProducts = articles.filter(
      (p) => p.descricaoDivisao === categoryName,
    );
    if (catProducts.length === 0) return false;
    return catProducts.every((p) => p.recolhido);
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
              if (selectedDivision) {
                setSelectedDivision(null);
              } else {
                router.replace("/(drawer)/scanOptions");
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
      </View>

      <View style={GLOBAL_STYLES.viewTitleListOfProducts}>
        <Text style={GLOBAL_STYLES.textTitleListOfProducts}>
          {selectedDivision ? `DIVISÃO: ${selectedDivision.toUpperCase()}` : "SELECIONE UMA DIVISÃO"}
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
          data={selectedDivision 
            ? Array.from(new Set(articles.filter(p => p.descricaoDivisao === selectedDivision).map(p => p.descricaoFamilia || p.descricaoCategoria || p.descricaoDivisao).filter(Boolean))) 
            : categories}
          keyExtractor={(item, index) => index.toString()}
          contentContainerStyle={{ padding: 16 }}
          style={{ flex: 1 }}
          renderItem={({ item }) => {
            const isDivisionLevel = !selectedDivision;
            const catProducts = articles.filter(
              (p) => isDivisionLevel ? p.descricaoDivisao === item : (p.descricaoFamilia === item || p.descricaoCategoria === item || p.descricaoDivisao === item),
            );
            const total = catProducts.length;
            const collected = catProducts.filter((p) => p.recolhido).length;
            const completed = total > 0 && collected === total;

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
                    minHeight: 70,
                    paddingVertical: 12,
                    marginBottom: 12,
                    backgroundColor: completed ? "rgba(139, 196, 63, 0.1)" : COLORS.white,
                    borderColor: completed ? COLORS.primary : "#EEE",
                    borderWidth: 1,
                  },
                ]}
                onPress={() => handleCategorySelect(item)}
                disabled={false}
              >
                <View style={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
                  <Ionicons
                    name={completed ? "folder" : "folder-open-outline"}
                    size={24}
                    color={completed ? COLORS.primary : COLORS.gray}
                    style={{ marginRight: 14 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        color: completed ? COLORS.primary : COLORS.black,
                        fontSize: FONT_SIZE.large,
                        fontWeight: "600",
                      }}
                    >
                      {item}
                    </Text>
                    <Text
                      style={{
                        color: completed ? COLORS.primary : COLORS.gray,
                        fontSize: FONT_SIZE.medium,
                        marginTop: 4,
                      }}
                    >
                      {collected} / {total} recolhidos
                    </Text>
                  </View>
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
    </SafeAreaView>
  );
}
