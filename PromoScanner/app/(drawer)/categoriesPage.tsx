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
  Platform,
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

          // 2. Fetch fresh list from server ONLY if not cached at all
          if (!cached || cached.length === 0) {
            try {
              const res = await apiFetch(
                `/api/cabaz/search?semana=${encodeURIComponent(week)}&insignia=${encodeURIComponent(insignia)}&loja=${encodeURIComponent(loja)}&numeroCabaz=${encodeURIComponent(basketId || "")}&size=3000`,
                { timeout: 3000, retries: 1 }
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
      if (trimmedItem.toUpperCase() === "OUTROS") {
        // Direct jump to listOfProducts for Outros area (created articles)
        await saveSelectedCategoryFilter({
          area: "Outros",
          divisao: null,
          familia: null,
          categoria: null,
        });
        router.replace("/(drawer)/listOfProducts");
        return;
      }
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

  // Memoize counts per level in a single O(N) pass over articles
  const levelCounts = React.useMemo(() => {
    const areaStats: Record<string, { total: number; collected: number }> = {};
    const divisaoStats: Record<string, { total: number; collected: number }> = {};
    const familiaStats: Record<string, { total: number; collected: number }> = {};
    const categoriaStats: Record<string, { total: number; collected: number }> = {};

    let currentLevelAllTotal = 0;
    let currentLevelAllCollected = 0;

    const selA = selectedArea ? norm(selectedArea) : null;
    const selD = selectedDivisao ? norm(selectedDivisao) : null;
    const selF = selectedFamilia ? norm(selectedFamilia) : null;

    for (const p of articles) {
      const a = norm(p.descricaoArea);
      const d = norm(p.descricaoDivisao);
      const f = norm(p.descricaoFamilia);
      const c = norm(p.descricaoCategoria);
      const isCollected = !!p.recolhido;

      // Global level 1 (Areas)
      if (a) {
        const areaKey = a.toUpperCase() === "OUTROS" ? "Outros" : a;
        if (!areaStats[areaKey]) areaStats[areaKey] = { total: 0, collected: 0 };
        areaStats[areaKey].total++;
        if (isCollected) areaStats[areaKey].collected++;
      }

      // If an area is selected, tally divisoes within this area
      if (selA && a === selA) {
        if (!selD) {
          currentLevelAllTotal++;
          if (isCollected) currentLevelAllCollected++;
        }
        if (d) {
          if (!divisaoStats[d]) divisaoStats[d] = { total: 0, collected: 0 };
          divisaoStats[d].total++;
          if (isCollected) divisaoStats[d].collected++;
        }

        // If a divisao is selected, tally familias within this area & divisao
        if (selD && d === selD) {
          if (!selF) {
            currentLevelAllTotal++;
            if (isCollected) currentLevelAllCollected++;
          }
          if (f) {
            if (!familiaStats[f]) familiaStats[f] = { total: 0, collected: 0 };
            familiaStats[f].total++;
            if (isCollected) familiaStats[f].collected++;
          }

          // If a familia is selected, tally categorias within this area & divisao & familia
          if (selF && f === selF) {
            currentLevelAllTotal++;
            if (isCollected) currentLevelAllCollected++;
            if (c) {
              if (!categoriaStats[c]) categoriaStats[c] = { total: 0, collected: 0 };
              categoriaStats[c].total++;
              if (isCollected) categoriaStats[c].collected++;
            }
          }
        }
      }
    }

    if (!areaStats["Outros"]) {
      areaStats["Outros"] = { total: 0, collected: 0 };
    }

    return {
      areaStats,
      divisaoStats,
      familiaStats,
      categoriaStats,
      allCurrent: { total: currentLevelAllTotal, collected: currentLevelAllCollected },
    };
  }, [articles, selectedArea, selectedDivisao, selectedFamilia]);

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
          const normalAreas = Object.keys(levelCounts.areaStats)
            .filter((a) => a.trim().toUpperCase() !== "OUTROS")
            .sort((a, b) => a.localeCompare(b, "pt", { sensitivity: "base" }));
          listData = [...normalAreas, "Outros"];
        } else if (!selectedDivisao) {
          listData = ["__MOSTRAR_TODOS__", ...Object.keys(levelCounts.divisaoStats).sort()];
        } else if (!selectedFamilia) {
          listData = ["__MOSTRAR_TODOS__", ...Object.keys(levelCounts.familiaStats).sort()];
        } else {
          listData = ["__MOSTRAR_TODOS__", ...Object.keys(levelCounts.categoriaStats).sort()];
        }

        return (
          <FlatList
            data={listData}
            keyExtractor={(item, index) => `${item}_${index}`}
            contentContainerStyle={{ padding: 16 }}
            style={{ flex: 1 }}
            initialNumToRender={15}
            maxToRenderPerBatch={10}
            windowSize={7}
            removeClippedSubviews={Platform.OS === "android"}
            renderItem={({ item }) => {
              if (item === "__MOSTRAR_TODOS__") {
                let allLabel = "";
                let onSelectAll = async () => {};

                if (selectedFamilia) {
                  allLabel = `Mostrar todos os artigos (${selectedFamilia})`;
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

                const total = levelCounts.allCurrent.total;
                const collected = levelCounts.allCurrent.collected;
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
              const stat = !selectedArea
                ? levelCounts.areaStats[item]
                : !selectedDivisao
                ? levelCounts.divisaoStats[item]
                : !selectedFamilia
                ? levelCounts.familiaStats[item]
                : levelCounts.categoriaStats[item];

              const total = stat?.total || 0;
              const collected = stat?.collected || 0;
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
