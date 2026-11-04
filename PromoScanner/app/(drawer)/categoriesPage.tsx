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
  BackHandler,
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
  getSelectedBasketId,
  getSelectedCategoryFilter,
  saveSelectedCategory,
  saveSelectedCategoryFilter,
} from "@/lib/storage/selectionService";
import { cacheProducts, getCachedProducts } from "@/lib/storage/offlineService";

const norm = (s: any) => String(s ?? "").trim();

export default function CategoriesPage() {
  const navigation = useNavigation();
  
  // 4-Level hierarchy: Descricao Area -> Descricao Divisao -> Descricao Familia -> Descricao Categoria
  const [selectedArea, setSelectedArea] = useState<string | null>(null);
  const [selectedDivisao, setSelectedDivisao] = useState<string | null>(null);
  const [selectedFamilia, setSelectedFamilia] = useState<string | null>(null);
  const [articles, setArticles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Handle hardware back button on Android
  useFocusEffect(
    useCallback(() => {
      const onBackPress = () => {
        if (selectedFamilia) {
          setSelectedFamilia(null);
          return true;
        }
        if (selectedDivisao) {
          setSelectedDivisao(null);
          return true;
        }
        if (selectedArea) {
          setSelectedArea(null);
          return true;
        }
        saveSelectedCategoryFilter(null);
        router.replace("/(drawer)/scanOptions");
        return true;
      };

      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        onBackPress
      );

      return () => subscription.remove();
    }, [selectedArea, selectedDivisao, selectedFamilia])
  );

  useFocusEffect(
    useCallback(() => {
      const fetchCategories = async () => {
        try {
          const [week, insignia, loja, basketId, catFilter] = await Promise.all([
            getSelectedWeek(),
            getSelectedInsignia(),
            getSelectedLoja(),
            getSelectedBasketId(),
            getSelectedCategoryFilter(),
          ]);

          if (!week || !insignia || !loja) {
            setLoading(false);
            return;
          }

          // If no active filter is in storage (e.g. came fresh from scanOptions or changed store/cabaz), reset hierarchy
          if (!catFilter || (!catFilter.area && !catFilter.divisao && !catFilter.familia)) {
            setSelectedArea(null);
            setSelectedDivisao(null);
            setSelectedFamilia(null);
          } else {
            // Restore hierarchy position if returning from filtered listOfProducts
            setSelectedArea(catFilter.area ? norm(catFilter.area) : null);
            setSelectedDivisao(catFilter.divisao ? norm(catFilter.divisao) : null);
            setSelectedFamilia(catFilter.familia ? norm(catFilter.familia) : null);
          }

          // 1. Try to load from local cache first with explicit basketId
          let cached = await getCachedProducts(week, insignia, loja, basketId);
          if (cached && cached.length > 0) {
            let filteredCached = cached;
            if (basketId && ["181", "182", "183", "184", "185", "186"].includes(String(basketId).trim())) {
              filteredCached = cached.filter((p: any) => !p.numeroCabaz || String(p.numeroCabaz).trim() === String(basketId).trim());
            } else if (basketId === "230") {
              filteredCached = cached.filter((p: any) => !p.numeroCabaz || String(p.numeroCabaz).trim() === "230" || String(p.numeroCabaz).trim() === "");
            }
            setArticles(filteredCached);
            setLoading(false);
          }

          // 2. Fetch fresh list from server if not cached (or if cached lacks category hierarchy)
          if (!cached || cached.length === 0 || !cached[0]?.descricaoArea) {
            try {
              const res = await apiFetch(
                `/api/cabaz/search?semana=${encodeURIComponent(week)}&insignia=${encodeURIComponent(insignia)}&loja=${encodeURIComponent(loja)}&numeroCabaz=${encodeURIComponent(basketId || "")}&size=3000`,
              );
              if (res.ok) {
                const data = await res.json();
                let freshArticles = data.content || [];
                if (basketId && ["181", "182", "183", "184", "185", "186"].includes(String(basketId).trim())) {
                  freshArticles = freshArticles.filter((p: any) => !p.numeroCabaz || String(p.numeroCabaz).trim() === String(basketId).trim());
                } else if (basketId === "230") {
                  freshArticles = freshArticles.filter((p: any) => !p.numeroCabaz || String(p.numeroCabaz).trim() === "230" || String(p.numeroCabaz).trim() === "");
                }
                await cacheProducts(week, insignia, loja, freshArticles, basketId);
                setArticles(freshArticles);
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

  const handleSelect = async (item: string) => {
    const trimmedItem = norm(item);
    if (!selectedArea) {
      // Level 1: Selecionou Área -> Avança para Divisões
      setSelectedArea(trimmedItem);
    } else if (!selectedDivisao) {
      // Level 2: Selecionou Divisão -> Avança para Famílias
      setSelectedDivisao(trimmedItem);
    } else if (!selectedFamilia) {
      // Level 3: Selecionou Família -> Verifica se existem subcategorias distintas
      const subCategories = articles
        .filter(
          (p) =>
            norm(p.descricaoArea) === norm(selectedArea) &&
            norm(p.descricaoDivisao) === norm(selectedDivisao) &&
            norm(p.descricaoFamilia) === trimmedItem
        )
        .map((p) => norm(p.descricaoCategoria))
        .filter(Boolean);

      const distinctSubs = Array.from(new Set(subCategories));
      if (distinctSubs.length === 0) {
        // Sem subcategorias: abre diretamente a lista de produtos da Família
        await saveSelectedCategoryFilter({
          area: selectedArea,
          divisao: selectedDivisao,
          familia: trimmedItem,
          categoria: null,
        });
        router.replace("/(drawer)/listOfProducts");
      } else {
        // Avança para o Nível 4: Categorias
        setSelectedFamilia(trimmedItem);
      }
    } else {
      // Level 4: Selecionou Categoria -> Abre Lista de Artigos da Categoria
      await saveSelectedCategoryFilter({
        area: selectedArea,
        divisao: selectedDivisao,
        familia: selectedFamilia,
        categoria: trimmedItem,
      });
      router.replace("/(drawer)/listOfProducts");
    }
  };

  const handleBack = async () => {
    if (selectedFamilia) {
      setSelectedFamilia(null);
    } else if (selectedDivisao) {
      setSelectedDivisao(null);
    } else if (selectedArea) {
      setSelectedArea(null);
    } else {
      await saveSelectedCategoryFilter(null);
      router.replace("/(drawer)/scanOptions");
    }
  };

  const getHeaderTitle = () => {
    if (selectedFamilia) {
      return `CATEGORIAS (${selectedFamilia})`;
    }
    if (selectedDivisao) {
      return `FAMÍLIAS (${selectedDivisao})`;
    }
    if (selectedArea) {
      return `DIVISÕES (${selectedArea})`;
    }
    return "ÁREAS";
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
            onPress={handleBack}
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

          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <TouchableOpacity
              style={{
                width: 44,
                height: 44,
                justifyContent: "center",
                alignItems: "center",
                marginRight: 4,
              }}
              onPress={() => router.replace({ pathname: "/scanProduct", params: { returnTo: "categoriesPage" } })}
            >
              <Ionicons
                name="barcode-outline"
                size={26}
                color={COLORS.white}
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={{
                width: 40,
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
      </View>

      <View style={GLOBAL_STYLES.viewTitleListOfProducts}>
        <Text style={GLOBAL_STYLES.textTitleListOfProducts}>
          {getHeaderTitle()}
        </Text>
      </View>

      {loading ? (
        <View
          style={{ flex: 1, justifyContent: "center", alignItems: "center" }}
        >
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (() => {
        let listData: string[] = [];

        if (!selectedArea) {
          // Nível 1: Descrição Área
          listData = Array.from(
            new Set(articles.map((p) => norm(p.descricaoArea)).filter(Boolean))
          ).sort();
        } else if (!selectedDivisao) {
          // Nível 2: Descrição Divisão (dentro da Área selecionada)
          const areaArticles = articles.filter((p) => norm(p.descricaoArea) === norm(selectedArea));
          const distinctDivisoes = Array.from(
            new Set(areaArticles.map((p) => norm(p.descricaoDivisao)).filter(Boolean))
          ).sort();

          listData = ["__MOSTRAR_TODOS__", ...distinctDivisoes];
        } else if (!selectedFamilia) {
          // Nível 3: Descrição Família (dentro da Divisão e Área selecionadas)
          const divisaoArticles = articles.filter(
            (p) => norm(p.descricaoArea) === norm(selectedArea) && norm(p.descricaoDivisao) === norm(selectedDivisao)
          );
          const distinctFamilias = Array.from(
            new Set(divisaoArticles.map((p) => norm(p.descricaoFamilia)).filter(Boolean))
          ).sort();

          listData = ["__MOSTRAR_TODOS__", ...distinctFamilias];
        } else {
          // Nível 4: Descrição Categoria (dentro da Família, Divisão e Área selecionadas)
          const familiaArticles = articles.filter(
            (p) =>
              norm(p.descricaoArea) === norm(selectedArea) &&
              norm(p.descricaoDivisao) === norm(selectedDivisao) &&
              norm(p.descricaoFamilia) === norm(selectedFamilia)
          );
          const distinctCategorias = Array.from(
            new Set(familiaArticles.map((p) => norm(p.descricaoCategoria)).filter(Boolean))
          ).sort();

          listData = ["__MOSTRAR_TODOS__", ...distinctCategorias];
        }

        return (
          <FlatList
            data={listData}
            keyExtractor={(item, index) => `${item}_${index}`}
            contentContainerStyle={{ padding: 16 }}
            style={{ flex: 1 }}
            renderItem={({ item }) => {
              if (item === "__MOSTRAR_TODOS__") {
                let allLabel = "";
                let catProducts: any[] = [];
                let onSelectAll = async () => {};

                if (selectedFamilia) {
                  allLabel = `Mostrar todos os artigos (${selectedFamilia})`;
                  catProducts = articles.filter(
                    (p) =>
                      norm(p.descricaoArea) === norm(selectedArea) &&
                      norm(p.descricaoDivisao) === norm(selectedDivisao) &&
                      norm(p.descricaoFamilia) === norm(selectedFamilia)
                  );
                  onSelectAll = async () => {
                    await saveSelectedCategoryFilter({
                      area: selectedArea,
                      divisao: selectedDivisao,
                      familia: selectedFamilia,
                      categoria: null,
                    });
                    router.replace("/(drawer)/listOfProducts");
                  };
                } else if (selectedDivisao) {
                  allLabel = `Mostrar todos os artigos (${selectedDivisao})`;
                  catProducts = articles.filter(
                    (p) =>
                      norm(p.descricaoArea) === norm(selectedArea) &&
                      norm(p.descricaoDivisao) === norm(selectedDivisao)
                  );
                  onSelectAll = async () => {
                    await saveSelectedCategoryFilter({
                      area: selectedArea,
                      divisao: selectedDivisao,
                      familia: null,
                      categoria: null,
                    });
                    router.replace("/(drawer)/listOfProducts");
                  };
                } else if (selectedArea) {
                  allLabel = `Mostrar todos os artigos (${selectedArea})`;
                  catProducts = articles.filter(
                    (p) => norm(p.descricaoArea) === norm(selectedArea)
                  );
                  onSelectAll = async () => {
                    await saveSelectedCategoryFilter({
                      area: selectedArea,
                      divisao: null,
                      familia: null,
                      categoria: null,
                    });
                    router.replace("/(drawer)/listOfProducts");
                  };
                }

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
                        backgroundColor: completed ? "rgba(139, 196, 63, 0.1)" : COLORS.primary,
                        borderColor: completed ? COLORS.primary : COLORS.primary,
                        borderWidth: 1,
                      },
                    ]}
                    onPress={onSelectAll}
                  >
                    <View style={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
                      <Ionicons
                        name="list"
                        size={24}
                        color={completed ? COLORS.primary : COLORS.white}
                        style={{ marginRight: 14 }}
                      />
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{
                            color: completed ? COLORS.primary : COLORS.white,
                            fontSize: 16,
                            fontWeight: "700",
                          }}
                          numberOfLines={2}
                        >
                          {allLabel}
                        </Text>
                        <Text
                          style={{
                            fontSize: 12,
                            color: completed ? COLORS.primary : COLORS.white,
                            marginTop: 4,
                            fontWeight: "600",
                          }}
                        >
                          {collected} / {total} Recolhidos
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              }

              // Card Normal (Área, Divisão, Família ou Categoria)
              let catProducts: any[] = [];
              if (!selectedArea) {
                // Nível 1: Área
                catProducts = articles.filter((p) => norm(p.descricaoArea) === norm(item));
              } else if (!selectedDivisao) {
                // Nível 2: Divisão (estritamente na Área selecionada)
                catProducts = articles.filter(
                  (p) => norm(p.descricaoArea) === norm(selectedArea) && norm(p.descricaoDivisao) === norm(item)
                );
              } else if (!selectedFamilia) {
                // Nível 3: Família (estritamente na Área e Divisão selecionadas)
                catProducts = articles.filter(
                  (p) =>
                    norm(p.descricaoArea) === norm(selectedArea) &&
                    norm(p.descricaoDivisao) === norm(selectedDivisao) &&
                    norm(p.descricaoFamilia) === norm(item)
                );
              } else {
                // Nível 4: Categoria (estritamente na Área, Divisão e Família selecionadas)
                catProducts = articles.filter(
                  (p) =>
                    norm(p.descricaoArea) === norm(selectedArea) &&
                    norm(p.descricaoDivisao) === norm(selectedDivisao) &&
                    norm(p.descricaoFamilia) === norm(selectedFamilia) &&
                    norm(p.descricaoCategoria) === norm(item)
                );
              }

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
                  onPress={() => handleSelect(item)}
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
                    </View>
                    <View>
                      <Text style={{ color: COLORS.gray, fontWeight: "600" }}>
                        {collected}/{total}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        );
      })()}

    </SafeAreaView>
  );
}
