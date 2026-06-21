import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { TouchableOpacity, View, Image, Text, FlatList, ActivityIndicator } from "react-native";
import { DrawerActions, useNavigation, useFocusEffect } from "@react-navigation/native";
import { router, useLocalSearchParams } from "expo-router";
import { apiFetch } from "../services/api";
import { getSelectedWeek, getSelectedInsignia, getSelectedLoja, getSelectedCategory } from "../storage/selectionService";
import { getCachedProducts, cacheProducts } from "../storage/offlineService";

export default function ListOfProducts() {
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const navigation = useNavigation();

  useFocusEffect(
    useCallback(() => {
      const fetchProducts = async () => {
        try {
          const week = await getSelectedWeek();
          const insignia = await getSelectedInsignia();
          const loja = await getSelectedLoja();
          const category = await getSelectedCategory();

          if (!week || !insignia || !loja) {
            setLoading(false);
            return;
          }

          // 1. Try to load from offline cache first (since we downloaded them in CategoriesPage)
          let articles = await getCachedProducts(week, insignia, loja);

          // 2. If not cached, fetch from server
          if (!articles) {
            const res = await apiFetch(`/api/cabaz/search?semana=${encodeURIComponent(week)}&insignia=${encodeURIComponent(insignia)}&loja=${encodeURIComponent(loja)}&size=2000`);
            if (res.ok) {
              const data = await res.json();
              articles = data.content || [];
              await cacheProducts(week, insignia, loja, articles);
            }
          }

          if (articles) {
            // 3. Filter by category if one is selected
            if (category) {
              articles = articles.filter((item: any) => item.descricaoCategoria === category);
            }
            setProducts(articles);
          }
        } catch (e) {
          console.error("Error fetching products:", e);
        } finally {
          setLoading(false);
        }
      };
      fetchProducts();
    }, [])
  );

  const handleProductSelect = (product: any) => {
    router.replace(`/formScan?id=${product.id}&name=${encodeURIComponent(product.descricaoArtigo)}`);
  };

  const totalItems = products.length;
  const collectedItems = products.filter((item: any) => item.recolhido).length;
  const itemsLeft = totalItems - collectedItems;
  const displayProducts = products.filter((item: any) => !item.recolhido);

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
            onPress={async () => {
              const category = await getSelectedCategory();
              if (category) {
                router.replace("/(drawer)/categoriesPage");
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
              source={require("@/assets/images/promo_scanner.jpg")}
              style={GLOBAL_STYLES.logoNavbar}
            />
          </View>

          <View style={GLOBAL_STYLES.rightPlaceholderNavbar} />
        </View>
      </SafeAreaView>

      <View style={GLOBAL_STYLES.viewTitleListOfProducts}>
        <Text style={GLOBAL_STYLES.textTitleListOfProducts}>
          LISTA DE PRODUTOS
        </Text>
      </View>

      <View style={{ paddingHorizontal: 20, paddingVertical: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontSize: FONT_SIZE.medium, fontWeight: "bold", color: COLORS.gray }}>
          Itens por levantar: {itemsLeft} de {totalItems}
        </Text>
      </View>
      <View style={{ height: 8, backgroundColor: "#E0E0E0", borderRadius: 4, marginHorizontal: 20, marginBottom: 15, overflow: "hidden" }}>
        <View style={{ height: "100%", width: `${totalItems > 0 ? (collectedItems / totalItems) * 100 : 0}%`, backgroundColor: COLORS.secondary }} />
      </View>

      {loading ? (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={displayProducts}
          keyExtractor={(item, index) => index.toString()}
          contentContainerStyle={{ padding: 16 }}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[
                GLOBAL_STYLES.card2,
                {
                  flexDirection: "row",
                  justifyContent: "space-between",
                  paddingHorizontal: 20,
                  height: "auto",
                  minHeight: 80,
                  paddingVertical: 12,
                }
              ]}
              onPress={() => handleProductSelect(item)}
            >
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text
                  style={{
                    color: item.recolhido ? COLORS.gray : COLORS.black,
                    fontSize: FONT_SIZE.medium,
                    fontWeight: "600",
                  }}
                >
                  {item.descricaoArtigo}
                </Text>
                {item.descricaoArtigoConcorrente && (
                  <Text
                    style={{
                      color: COLORS.gray,
                      fontSize: FONT_SIZE.small,
                      marginTop: 4,
                    }}
                  >
                    {item.descricaoArtigoConcorrente}
                  </Text>
                )}
              </View>
              {item.recolhido ? (
                <Ionicons
                  name="checkmark-circle"
                  size={28}
                  color={COLORS.secondary}
                  style={{ alignSelf: "center" }}
                />
              ) : (
                <Ionicons
                  name="ellipse-outline"
                  size={28}
                  color={COLORS.primary}
                  style={{ alignSelf: "center" }}
                />
              )}
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}
