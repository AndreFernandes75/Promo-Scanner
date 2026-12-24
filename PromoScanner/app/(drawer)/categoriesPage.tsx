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
  ScrollView,
} from "react-native";
import {
  DrawerActions,
  useNavigation,
  useFocusEffect,
} from "@react-navigation/native";
import { router, useLocalSearchParams } from "expo-router";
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
import {
  CategoryNodeRule,
  buildStoredCategoryFilter,
  countMatchingArticles,
  extractRulesFromFilter,
  getCategoryRuleKey,
  getCategoryRuleLeafLabel,
  getRuleSelectionState,
  toggleCategoryRule,
} from "@/lib/categoryFilterUtils";

const norm = (s: any) => String(s ?? "").trim();

export default function CategoriesPage() {
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ editMulti?: string }>();
  const insets = useSafeAreaInsets();
  
  // 4-Level hierarchy: Descricao Area -> Descricao Divisao -> Descricao Familia -> Descricao Categoria
  const [selectedArea, setSelectedArea] = useState<string | null>(null);
  const [selectedDivisao, setSelectedDivisao] = useState<string | null>(null);
  const [selectedFamilia, setSelectedFamilia] = useState<string | null>(null);
  const [selectedRules, setSelectedRules] = useState<CategoryNodeRule[]>([]);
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
          const existingRules = extractRulesFromFilter(catFilter);
          if (!catFilter || existingRules.length === 0) {
            setSelectedArea(null);
            setSelectedDivisao(null);
            setSelectedFamilia(null);
            setSelectedRules([]);
          } else {
            // Restore hierarchy position if returning from filtered listOfProducts
            const cursor = catFilter.cursor || catFilter;
            setSelectedArea(cursor.area ? norm(cursor.area) : null);
            setSelectedDivisao(cursor.divisao ? norm(cursor.divisao) : null);
            setSelectedFamilia(cursor.familia ? norm(cursor.familia) : null);

            if (catFilter.multiSelectActive || existingRules.length > 1 || params.editMulti === "1") {
              setSelectedRules(existingRules);
            } else {
              setSelectedRules([]);
            }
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
    }, [params.editMulti]),
  );

  const buildRuleForItem = useCallback(
    (rawItem: string): CategoryNodeRule => {
      const trimmedItem = norm(rawItem);
      if (!selectedArea) {
        const areaVal = trimmedItem.toUpperCase() === "OUTROS" ? "Outros" : trimmedItem;
        return { area: areaVal, divisao: null, familia: null, categoria: null };
      }
      if (!selectedDivisao) {
        return { area: selectedArea, divisao: trimmedItem, familia: null, categoria: null };
      }
      if (!selectedFamilia) {
        return { area: selectedArea, divisao: selectedDivisao, familia: trimmedItem, categoria: null };
      }
      return {
        area: selectedArea,
        divisao: selectedDivisao,
        familia: selectedFamilia,
        categoria: trimmedItem,
      };
    },
    [selectedArea, selectedDivisao, selectedFamilia]
  );

  const handleToggleItemRule = useCallback(
    (item: string) => {
      const targetRule = buildRuleForItem(item);
      setSelectedRules((prev) => toggleCategoryRule(prev, targetRule, articles));
    },
    [buildRuleForItem, articles]
  );

  const handleOpenMultiSelection = async () => {
    if (selectedRules.length === 0) return;
    const stored = buildStoredCategoryFilter(
      selectedRules,
      {
        area: selectedArea,
        divisao: selectedDivisao,
        familia: selectedFamilia,
      },
      true
    );
    await saveSelectedCategoryFilter(stored);
    router.replace("/(drawer)/listOfProducts");
  };

  const handleSelect = async (item: string) => {
    const trimmedItem = norm(item);
    if (!selectedArea) {
      if (trimmedItem.toUpperCase() === "OUTROS") {
        if (selectedRules.length > 0) {
          handleToggleItemRule(trimmedItem);
          return;
        }
        // Direct jump to listOfProducts for Outros area (created articles)
        await saveSelectedCategoryFilter(
          buildStoredCategoryFilter(
            [{ area: "Outros", divisao: null, familia: null, categoria: null }],
            { area: null, divisao: null, familia: null },
            false
          )
        );
        router.replace("/(drawer)/listOfProducts");
        return;
      }
      // Level 1: Selecionou Área -> Verifica se existem Divisões
      const divisoes = articles
        .filter((p) => norm(p.descricaoArea).toUpperCase() === trimmedItem.toUpperCase())
        .map((p) => norm(p.descricaoDivisao))
        .filter(Boolean);
      if (divisoes.length === 0) {
        if (selectedRules.length > 0) {
          handleToggleItemRule(trimmedItem);
          return;
        }
        await saveSelectedCategoryFilter(
          buildStoredCategoryFilter(
            [{ area: trimmedItem, divisao: null, familia: null, categoria: null }],
            { area: null, divisao: null, familia: null },
            false
          )
        );
        router.replace("/(drawer)/listOfProducts");
        return;
      }
      setSelectedArea(trimmedItem);
    } else if (!selectedDivisao) {
      // Level 2: Selecionou Divisão -> Verifica se existem Famílias
      const familias = articles
        .filter(
          (p) =>
            norm(p.descricaoArea) === norm(selectedArea) &&
            norm(p.descricaoDivisao) === trimmedItem
        )
        .map((p) => norm(p.descricaoFamilia))
        .filter(Boolean);
      if (familias.length === 0) {
        if (selectedRules.length > 0) {
          handleToggleItemRule(trimmedItem);
          return;
        }
        await saveSelectedCategoryFilter(
          buildStoredCategoryFilter(
            [{ area: selectedArea, divisao: trimmedItem, familia: null, categoria: null }],
            { area: selectedArea, divisao: null, familia: null },
            false
          )
        );
        router.replace("/(drawer)/listOfProducts");
        return;
      }
      setSelectedDivisao(trimmedItem);
    } else if (!selectedFamilia) {
      // Level 3: Selecionou Família -> Verifica se existem Categorias distintas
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
        if (selectedRules.length > 0) {
          handleToggleItemRule(trimmedItem);
          return;
        }
        // Sem subcategorias: abre diretamente a lista de produtos da Família
        await saveSelectedCategoryFilter(
          buildStoredCategoryFilter(
            [{ area: selectedArea, divisao: selectedDivisao, familia: trimmedItem, categoria: null }],
            { area: selectedArea, divisao: selectedDivisao, familia: null },
            false
          )
        );
        router.replace("/(drawer)/listOfProducts");
      } else {
        // Avança para o Nível 4: Categorias
        setSelectedFamilia(trimmedItem);
      }
    } else {
      // Level 4: Selecionou Categoria (folha)
      if (selectedRules.length > 0) {
        handleToggleItemRule(trimmedItem);
        return;
      }
      await saveSelectedCategoryFilter(
        buildStoredCategoryFilter(
          [{ area: selectedArea, divisao: selectedDivisao, familia: selectedFamilia, categoria: trimmedItem }],
          { area: selectedArea, divisao: selectedDivisao, familia: selectedFamilia },
          false
        )
      );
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

  const multiSelectionStats = React.useMemo(
    () => countMatchingArticles(articles, selectedRules),
    [articles, selectedRules]
  );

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

      <View
        style={{
          backgroundColor: COLORS.darkPrimary,
          marginTop: 8,
          marginHorizontal: 14,
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: 8,
          alignItems: "center",
        }}
      >
        <Text
          style={{
            color: COLORS.white,
            textAlign: "center",
            fontSize: 15.5,
            fontWeight: "700",
          }}
          numberOfLines={2}
        >
          {getHeaderTitle()}
        </Text>
        <Text
          style={{
            color: "rgba(255,255,255,0.82)",
            fontSize: 11.5,
            marginTop: 2,
          }}
        >
          Toque na pasta para abrir ou marque ☐ à direita para juntar várias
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
            contentContainerStyle={{
              paddingHorizontal: 12,
              paddingTop: 10,
              paddingBottom: selectedRules.length > 0 ? 158 : 18,
            }}
            style={{ flex: 1 }}
            initialNumToRender={15}
            maxToRenderPerBatch={10}
            windowSize={7}
            removeClippedSubviews={Platform.OS === "android"}
            renderItem={({ item }) => {
              if (item === "__MOSTRAR_TODOS__") {
                let allLabel = "";
                let currentScopeRule: CategoryNodeRule | null = null;

                if (selectedFamilia) {
                  allLabel = `Mostrar todos os artigos (${selectedFamilia})`;
                  currentScopeRule = {
                    area: selectedArea,
                    divisao: selectedDivisao,
                    familia: selectedFamilia,
                    categoria: null,
                  };
                } else if (selectedDivisao) {
                  allLabel = `Mostrar todos os artigos (${selectedDivisao})`;
                  currentScopeRule = {
                    area: selectedArea,
                    divisao: selectedDivisao,
                    familia: null,
                    categoria: null,
                  };
                } else if (selectedArea) {
                  allLabel = `Mostrar todos os artigos (${selectedArea})`;
                  currentScopeRule = {
                    area: selectedArea,
                    divisao: null,
                    familia: null,
                    categoria: null,
                  };
                }

                const onSelectAll = async () => {
                  if (!currentScopeRule) return;
                  if (selectedRules.length > 0) {
                    setSelectedRules((prev) => toggleCategoryRule(prev, currentScopeRule!, articles));
                    return;
                  }
                  await saveSelectedCategoryFilter(
                    buildStoredCategoryFilter(
                      [currentScopeRule],
                      {
                        area: selectedArea,
                        divisao: selectedDivisao,
                        familia: selectedFamilia,
                      },
                      false
                    )
                  );
                  router.replace("/(drawer)/listOfProducts");
                };

                const total = levelCounts.allCurrent.total;
                const collected = levelCounts.allCurrent.collected;
                const completed = total > 0 && collected === total;
                const scopeState = currentScopeRule
                  ? getRuleSelectionState(selectedRules, currentScopeRule)
                  : "none";
                const isScopeChecked =
                  scopeState === "selected" || scopeState === "included_by_parent";

                return (
                  <TouchableOpacity
                    style={[
                      GLOBAL_STYLES.card2,
                      {
                        width: "100%",
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "center",
                        paddingHorizontal: 14,
                        height: "auto",
                        minHeight: 60,
                        paddingVertical: 10,
                        marginBottom: 8,
                        backgroundColor: completed ? "rgba(139, 196, 63, 0.12)" : COLORS.primary,
                        borderColor: isScopeChecked ? COLORS.darkPrimary : COLORS.primary,
                        borderWidth: isScopeChecked ? 2 : 1,
                      },
                    ]}
                    onPress={onSelectAll}
                  >
                    <View style={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
                      <Ionicons
                        name="list"
                        size={22}
                        color={completed ? COLORS.primary : COLORS.white}
                        style={{ marginRight: 12 }}
                      />
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{
                            color: completed ? COLORS.primary : COLORS.white,
                            fontSize: 15,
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
                            marginTop: 2,
                            fontWeight: "600",
                          }}
                        >
                          {collected} / {total} Recolhidos
                        </Text>
                      </View>
                      {currentScopeRule && (
                        <TouchableOpacity
                          onPress={() =>
                            setSelectedRules((prev) =>
                              toggleCategoryRule(prev, currentScopeRule!, articles)
                            )
                          }
                          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                          style={{
                            width: 40,
                            height: 40,
                            justifyContent: "center",
                            alignItems: "center",
                            marginLeft: 6,
                          }}
                        >
                          <Ionicons
                            name={isScopeChecked ? "checkbox" : "square-outline"}
                            size={24}
                            color={completed ? COLORS.primary : COLORS.white}
                          />
                        </TouchableOpacity>
                      )}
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

              const itemRule = buildRuleForItem(item);
              const selectionState = getRuleSelectionState(selectedRules, itemRule);
              const isChecked =
                selectionState === "selected" || selectionState === "included_by_parent";
              const isPartial = selectionState === "partial_children";

              return (
                <TouchableOpacity
                  style={[
                    GLOBAL_STYLES.card2,
                    {
                      width: "100%",
                      flexDirection: "row",
                      justifyContent: "space-between",
                      alignItems: "center",
                      paddingHorizontal: 14,
                      height: "auto",
                      minHeight: 58,
                      paddingVertical: 9,
                      marginBottom: 8,
                      backgroundColor: isChecked
                        ? "#EDF7E1"
                        : completed
                        ? "rgba(139, 196, 63, 0.1)"
                        : COLORS.white,
                      borderColor:
                        isChecked || isPartial
                          ? COLORS.primary
                          : completed
                          ? COLORS.primary
                          : "#DCDCDC",
                      borderWidth: isChecked || isPartial ? 1.8 : 1,
                    },
                  ]}
                  onPress={() => handleSelect(item)}
                  onLongPress={() => handleToggleItemRule(item)}
                  delayLongPress={260}
                >
                  <View style={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
                    <Ionicons
                      name={completed ? "folder" : "folder-open-outline"}
                      size={22}
                      color={isChecked || completed ? COLORS.primary : COLORS.gray}
                      style={{ marginRight: 12 }}
                    />
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text
                        style={{
                          color: isChecked
                            ? COLORS.darkPrimary
                            : completed
                            ? COLORS.primary
                            : COLORS.black,
                          fontSize: 16,
                          fontWeight: isChecked ? "700" : "600",
                        }}
                      >
                        {item}
                      </Text>
                      {selectionState === "included_by_parent" && (
                        <Text
                          style={{
                            fontSize: 11.5,
                            color: COLORS.primary,
                            fontWeight: "600",
                            marginTop: 1,
                          }}
                        >
                          Incluída na pasta superior
                        </Text>
                      )}
                      {isPartial && (
                        <Text
                          style={{
                            fontSize: 11.5,
                            color: COLORS.primary,
                            fontWeight: "600",
                            marginTop: 1,
                          }}
                        >
                          Contém subpastas selecionadas
                        </Text>
                      )}
                    </View>
                    <Text
                      style={{
                        color: isChecked ? COLORS.darkPrimary : COLORS.gray,
                        fontWeight: "700",
                        fontSize: 13.5,
                        marginRight: 6,
                      }}
                    >
                      {collected}/{total}
                    </Text>
                    <TouchableOpacity
                      onPress={() => handleToggleItemRule(item)}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      style={{
                        width: 42,
                        height: 42,
                        justifyContent: "center",
                        alignItems: "center",
                      }}
                    >
                      <Ionicons
                        name={
                          isChecked
                            ? "checkbox"
                            : isPartial
                            ? "remove-circle"
                            : "square-outline"
                        }
                        size={25}
                        color={isChecked || isPartial ? COLORS.primary : "#9CA3AF"}
                      />
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        );
      })()}

      {selectedRules.length > 0 && (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: COLORS.white,
            borderTopWidth: 1.5,
            borderTopColor: COLORS.primary,
            paddingHorizontal: 14,
            paddingTop: 10,
            paddingBottom: Math.max(insets.bottom, 10) + 4,
            shadowColor: "#000",
            shadowOffset: { width: 0, height: -3 },
            shadowOpacity: 0.14,
            shadowRadius: 6,
            elevation: 10,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 6,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: "700", color: COLORS.darkPrimary }}>
              {selectedRules.length}{" "}
              {selectedRules.length === 1 ? "pasta selecionada" : "pastas selecionadas"} •{" "}
              {multiSelectionStats.collected}/{multiSelectionStats.total} recolhidos
            </Text>
            <TouchableOpacity
              onPress={() => setSelectedRules([])}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 3,
                borderRadius: 12,
                backgroundColor: "#F3F4F6",
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "700", color: "#DC2626" }}>Limpar</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginBottom: 8 }}
            contentContainerStyle={{ alignItems: "center", paddingRight: 8 }}
          >
            {selectedRules.map((rule) => {
              const key = getCategoryRuleKey(rule);
              const label = getCategoryRuleLeafLabel(rule);
              return (
                <TouchableOpacity
                  key={key}
                  onPress={() =>
                    setSelectedRules((prev) => toggleCategoryRule(prev, rule, articles))
                  }
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    backgroundColor: "#EDF7E1",
                    borderWidth: 1,
                    borderColor: COLORS.primary,
                    borderRadius: 14,
                    paddingHorizontal: 9,
                    paddingVertical: 3,
                    marginRight: 6,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: COLORS.darkPrimary,
                      marginRight: 4,
                    }}
                    numberOfLines={1}
                  >
                    {label}
                  </Text>
                  <Ionicons name="close-circle" size={15} color={COLORS.darkPrimary} />
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <TouchableOpacity
            onPress={handleOpenMultiSelection}
            disabled={multiSelectionStats.total === 0}
            activeOpacity={0.85}
            style={{
              backgroundColor: COLORS.primary,
              borderRadius: 10,
              height: 44,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              opacity: multiSelectionStats.total === 0 ? 0.5 : 1,
            }}
          >
            <Ionicons name="layers-outline" size={19} color={COLORS.white} style={{ marginRight: 8 }} />
            <Text style={{ color: COLORS.white, fontSize: 15, fontWeight: "700" }}>
              Ver Lista Agregada ({multiSelectionStats.total} artigos)
            </Text>
          </TouchableOpacity>
        </View>
      )}

    </SafeAreaView>
  );
}
