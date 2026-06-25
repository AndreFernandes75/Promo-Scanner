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
import { apiFetch } from "../services/api";
import {
  getSelectedWeek,
  getSelectedInsignia,
  getSelectedLoja,
  saveSelectedCategory,
} from "../storage/selectionService";
import { cacheProducts, getCachedProducts } from "../storage/offlineService";

export default function CategoriesPage() {
  const navigation = useNavigation();
  const [categories, setCategories] = useState<string[]>([]);
  const [articles, setArticles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const getCategoryImage = () => {
    return require("../../assets/images/categories/categorie.png");
  };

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
                  .map((item: any) => item.descricaoCategoria)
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
                    .map((item: any) => item.descricaoCategoria)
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
      (p) => p.descricaoCategoria === categoryName,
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
          SELECIONE UMA CATEGORIA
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
                style={[GLOBAL_STYLES.card, completed && { opacity: 0.85 }]}
                onPress={() => handleCategorySelect(item)}
                disabled={completed}
              >
                <Image
                  source={getCategoryImage()}
                  style={{
                    width: "100%",
                    height: 150,
                    marginBottom: 10,
                    borderTopLeftRadius: 16,
                    borderTopRightRadius: 16,
                  }}
                />
                <Text
                  style={{
                    color: COLORS.black,
                    textAlign: "center",
                    fontSize: FONT_SIZE.xlarge,
                    paddingBottom: 10,
                  }}
                >
                  {item}
                </Text>

                {completed && (
                  <View
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      backgroundColor: "rgba(255, 255, 255, 0.85)",
                      borderRadius: 16,
                      justifyContent: "center",
                      alignItems: "center",
                    }}
                  >
                    <View
                      style={{
                        backgroundColor: "rgba(139, 196, 63, 0.15)",
                        borderRadius: 50,
                        padding: 10,
                        marginBottom: 5,
                      }}
                    >
                      <Ionicons
                        name="checkmark-circle"
                        size={50}
                        color={COLORS.primary}
                      />
                    </View>
                    <Text
                      style={{
                        color: COLORS.primary,
                        fontSize: FONT_SIZE.medium,
                        fontWeight: "bold",
                        letterSpacing: 1.2,
                      }}
                    >
                      CONCLUÍDO
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );
}
