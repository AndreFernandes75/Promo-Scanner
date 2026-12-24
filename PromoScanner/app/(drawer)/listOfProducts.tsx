import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useRef, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  TouchableOpacity,
  View,
  Image,
  Text,
  FlatList,
  ActivityIndicator,
  Alert,
  Platform,
  TextInput,
  BackHandler,
} from "react-native";
import {
  DrawerActions,
  useNavigation,
  useFocusEffect,
} from "@react-navigation/native";
import { router } from "expo-router";
import { apiFetch } from "@/lib/services/api";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  logGpsAction,
  syncGpsLogs,
  startPeriodicCollectionTracking,
  stopPeriodicCollectionTracking,
  resetCollectionSessionGps,
} from "@/lib/services/gpsService";

import {
  getSelectedWeek,
  getSelectedInsignia,
  getSelectedLoja,
  getSelectedCategory,
  getSelectedCategoryFilter,
  saveSelectedCategory,
  saveSelectedCategoryFilter,
  getSelectedCabazType,
  getSelectedBasketId,
  addHiddenSubmittedStore,
  normalizeBasketKeyId,
  getFilterMarcaPropria,
  saveFilterMarcaPropria,
} from "@/lib/storage/selectionService";
import {
  getCachedProducts,
  cacheProducts,
  mergePendingWithProducts,
  getShoppingLivreLocally,
  clearShoppingLivreLocally,
  saveOfflineDictionary,
  syncStorePendingCollections,
  deleteStoreProgressAndCache,
  deduplicateArticles,
} from "@/lib/storage/offlineService";
import {
  getCompetitorAlternatives,
  getProductCompetitorEans,
} from "@/lib/competitorAlternatives";
import {
  formatCategoryRulesSummary,
  hasActiveCategoryFilter,
  matchesCategoryFilter,
} from "@/lib/categoryFilterUtils";
import { setInstantProductHandoff, InstantStoreContext } from "@/lib/instantHandoff";

const norm = (s: any) => String(s ?? "").trim();

const normalizeSearchStr = (str: string): string => {
  if (!str) return "";
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
};

export const isMarcaPropria = (tipoMarca: string | null | undefined): boolean => {
  if (!tipoMarca) return false;
  const normVal = tipoMarca
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
  return normVal.includes("PROPRIA");
};

const getDisplayName = (item: any) => {
  if (!item) return "";
  const desc = item.descricaoArtigo?.trim();
  if (desc) return desc;
  const descConc = item.descricaoArtigoConcorrente?.trim();
  if (descConc) return descConc;
  if (item.codigoArtigo) return `Artigo #${item.codigoArtigo}`;
  if (item.ean) return `EAN ${item.ean}`;
  return "Artigo sem descrição";
};

const prepareProductForList = (item: any) => {
  if (!item) return item;
  const displayName = getDisplayName(item);
  const compEans = getProductCompetitorEans(item);
  const compAlts = getCompetitorAlternatives(item).filter(
    (alt) => alt.descricao && alt.descricao !== item.descricaoArtigo
  );
  const mp = isMarcaPropria(item.tipoMarca);
  const isCreated = Boolean(
    item.isCreatedArticle ||
      norm(item.descricaoArea).toUpperCase() === "OUTROS" ||
      item.descricaoSubCategoria === "Artigos Criados" ||
      item.descricaoSubCategoria === "CRIADO_APP" ||
      (item.id !== undefined && Number(item.id) < 0)
  );
  const altTexts = compAlts.map((a) => `${a.descricao} ${a.ean}`).join(" ");
  const searchIndex = normalizeSearchStr(
    [
      displayName,
      item.descricaoArtigo,
      item.descricaoArtigoConcorrente,
      altTexts,
      item.codigoArtigo,
      item.ean,
      item.eansConcorrente,
    ].join(" ")
  );

  return {
    ...item,
    _displayName: displayName,
    _compEans: compEans,
    _compAlts: compAlts,
    _isMarcaPropria: mp,
    _isCreated: isCreated,
    _searchIndex: searchIndex,
  };
};

interface ProductListCardProps {
  item: any;
  cabazType: string;
  disabled: boolean;
  onSelect: (item: any) => void;
}

const ProductListCard = React.memo(function ProductListCard({
  item,
  cabazType,
  disabled,
  onSelect,
}: ProductListCardProps) {
  const displayName = item._displayName || getDisplayName(item);
  const compEans: string[] = item._compEans || getProductCompetitorEans(item);
  const primaryEan = compEans[0] || item.ean || "";
  const extraEanCount = compEans.length > 1 ? compEans.length - 1 : 0;
  const compAlts: any[] =
    item._compAlts ||
    getCompetitorAlternatives(item).filter(
      (alt) => alt.descricao && alt.descricao !== item.descricaoArtigo
    );
  const isCollected = !!item.recolhido;
  const isMp = item._isMarcaPropria !== undefined ? item._isMarcaPropria : isMarcaPropria(item.tipoMarca);

  return (
    <TouchableOpacity
      delayPressIn={0}
      activeOpacity={0.72}
      style={{
        width: "100%",
        marginBottom: 5,
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingHorizontal: 11,
        paddingVertical: 7,
        backgroundColor: isCollected ? "#FAFAFA" : COLORS.white,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: isCollected ? "#E5E7EB" : "#E1E7DC",
        borderLeftWidth: 3,
        borderLeftColor: isCollected ? "#CBD5E1" : COLORS.secondary,
        shadowColor: "#1F2937",
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: isCollected ? 0.02 : 0.04,
        shadowRadius: 2,
        elevation: 1,
      }}
      disabled={disabled}
      onPress={() => onSelect(item)}
    >
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          marginRight: 8,
        }}
      >
        <Text
          style={{
            color: isCollected ? "#6B7280" : "#111827",
            fontSize: 18.5,
            lineHeight: 22,
            fontWeight: "700",
          }}
        >
          {displayName}
        </Text>

        {(!!item.codigoArtigo || !!primaryEan || !!item.tipoMarca) && (
          <Text
            style={{
              fontSize: 12.5,
              lineHeight: 15.5,
              color: isCollected ? "#9CA3AF" : "#64748B",
              marginTop: 1.5,
            }}
          >
            {item.codigoArtigo ? `Cód: ${item.codigoArtigo}` : ""}
            {item.codigoArtigo && primaryEan ? "  •  " : ""}
            {primaryEan
              ? `EAN: ${primaryEan}${extraEanCount > 0 ? ` (+${extraEanCount})` : ""}`
              : ""}
            {(item.codigoArtigo || primaryEan) && item.tipoMarca ? "  •  " : ""}
            {item.tipoMarca ? (
              <Text
                style={{
                  color: isCollected ? "#9CA3AF" : isMp ? "#4D7C0F" : "#64748B",
                  fontWeight: isMp ? "700" : "500",
                }}
              >
                {item.tipoMarca}
              </Text>
            ) : null}
          </Text>
        )}

        {compAlts.length === 1 && (
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 2.5 }}>
            <Ionicons
              name="storefront-outline"
              size={12.5}
              color={isCollected ? "#9CA3AF" : "#4E7B24"}
              style={{ marginRight: 4 }}
            />
            <Text
              style={{
                flex: 1,
                color: isCollected ? "#9CA3AF" : "#4E7B24",
                fontSize: 13.5,
                lineHeight: 17,
                fontWeight: "600",
              }}
              numberOfLines={2}
            >
              {compAlts[0].descricao}
            </Text>
          </View>
        )}

        {compAlts.length > 1 && (
          <View style={{ marginTop: 2.5 }}>
            {compAlts.map((alt, altIdx) => (
              <View
                key={`${alt.ean || altIdx}-${alt.descricao}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  marginTop: altIdx === 0 ? 0 : 1.5,
                }}
              >
                <Ionicons
                  name="storefront-outline"
                  size={12}
                  color={isCollected ? "#9CA3AF" : "#4E7B24"}
                  style={{ marginRight: 4 }}
                />
                <Text
                  style={{
                    flex: 1,
                    color: isCollected ? "#9CA3AF" : "#4E7B24",
                    fontSize: 13.5,
                    lineHeight: 16.5,
                    fontWeight: "600",
                  }}
                  numberOfLines={1}
                >
                  {alt.descricao}
                </Text>
              </View>
            ))}
          </View>
        )}

        {cabazType === "livre" && item.precoRegular && (
          <Text
            style={{
              color: COLORS.primary,
              fontSize: 13.5,
              lineHeight: 17,
              fontWeight: "700",
              marginTop: 2.5,
            }}
          >
            Preço: {Number(item.precoRegular).toFixed(2)}€{" "}
            {item.temPromocao ? `| Promo: ${Number(item.precoPromocao).toFixed(2)}€` : ""}
          </Text>
        )}

        {cabazType !== "livre" && isCollected && (
          <Text
            style={{
              color: item.naoEncontrado ? "#DC2626" : "#4D7C0F",
              fontSize: 13.5,
              lineHeight: 17,
              fontWeight: "700",
              marginTop: 2.5,
            }}
          >
            {item.naoEncontrado
              ? "Marcação: NÃO ENCONTRADO"
              : item.semEtiqueta
              ? "Marcação: SEM ETIQUETA"
              : `Preço: ${Number(item.precoRegular || 0).toFixed(2)}€${
                  item.temPromocao ? `  •  Promo: ${Number(item.precoPromocao || 0).toFixed(2)}€` : ""
                }`}
          </Text>
        )}
      </View>

      {cabazType === "livre" || isCollected ? (
        <Ionicons
          name="checkmark-circle"
          size={22}
          color={COLORS.secondary}
          style={{ alignSelf: "center" }}
        />
      ) : (
        <Ionicons
          name="chevron-forward"
          size={16}
          color="#CBD5E1"
          style={{ alignSelf: "center" }}
        />
      )}
    </TouchableOpacity>
  );
});

export default function ListOfProducts() {
  const [products, setProducts] = useState<any[]>([]);
  const [unfilteredBasketProducts, setUnfilteredBasketProducts] = useState<any[]>([]);
  const [activeCategorySummary, setActiveCategorySummary] = useState<{
    count: number;
    label: string;
    isMulti: boolean;
  }>({ count: 0, label: "", isMulti: false });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isContextUpdating, setIsContextUpdating] = useState(false);
  const [cabazType, setCabazType] = useState<string>("semanal");
  const navigation = useNavigation();
  const [searchText, setSearchText] = useState("");
  const [activeTab, setActiveTab] = useState<"pending" | "collected">("pending");
  const [filterMarcaPropria, setFilterMarcaPropria] = useState(false);
  const storeMetaRef = useRef<InstantStoreContext | null>(null);

  const toggleFilterMarcaPropria = async () => {
    const nextVal = !filterMarcaPropria;
    setFilterMarcaPropria(nextVal);
    await saveFilterMarcaPropria(nextVal);
  };

  // Handle hardware back button on Android
  useFocusEffect(
    useCallback(() => {
      const onBackPress = () => {
        if (cabazType === "livre") {
          router.replace("/(drawer)/locationPage");
          return true;
        }
        (async () => {
          const category = await getSelectedCategory();
          const catFilter = await getSelectedCategoryFilter();
          if (hasActiveCategoryFilter(catFilter, category)) {
            router.replace("/(drawer)/categoriesPage");
          } else {
            router.replace("/(drawer)/scanOptions");
          }
        })();
        return true;
      };

      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        onBackPress
      );

      return () => subscription.remove();
    }, [cabazType])
  );

  const mergeShoppingLivreCollections = (
    localItems: any[] = [],
    remoteItems: any[] = [],
  ) => {
    const merged = new Map<string, any>();

    const buildKey = (item: any) => {
      if (item?.id !== undefined && item?.id !== null) {
        return `id:${item.id}`;
      }
      return `tmp:${item?.ean || ""}|${item?.descricaoArtigo || ""}|${item?.dataRecolha || ""}`;
    };

    // Keep local-first order so newly added offline items remain visible.
    for (const item of [...localItems, ...remoteItems]) {
      const key = buildKey(item);
      if (!merged.has(key)) {
        merged.set(key, item);
      }
    }

    return Array.from(merged.values());
  };

  useFocusEffect(
    useCallback(() => {
      setSearchText("");
      startPeriodicCollectionTracking(5);
      const fetchProducts = async () => {
        try {
          const [type, week, insignia, loja, category, catFilter, basketId, savedMpFilter] = await Promise.all([
            getSelectedCabazType(),
            getSelectedWeek(),
            getSelectedInsignia(),
            getSelectedLoja(),
            getSelectedCategory(),
            getSelectedCategoryFilter(),
            getSelectedBasketId(),
            getFilterMarcaPropria(),
          ]);
          setCabazType(type || "semanal");
          setFilterMarcaPropria(!!savedMpFilter);
          storeMetaRef.current = {
            cabazType: type || "semanal",
            week: week || null,
            insignia: insignia || null,
            loja: loja || null,
            basketId: basketId || null,
          };

          if (!week || !insignia || !loja) {
            setLoading(false);
            return;
          }

          if (type === "livre") {
            // --- SHOPPING LIVRE MODE ---
            // 1. Load local Shopping Livre collections instantly
            let activeCollections = await getShoppingLivreLocally();
            setProducts(activeCollections);
            setLoading(false);
            
            // 2. Refresh from server in background if possible
            try {
              const res = await apiFetch("/api/shopping-livre", { timeout: 1500, retries: 1 });
              if (res.ok) {
                const remoteCollections = await res.json();
                activeCollections = mergeShoppingLivreCollections(
                  activeCollections,
                  remoteCollections,
                );
                // Cache locally
                const AsyncStorage = (
                  await import("@react-native-async-storage/async-storage")
                ).default;
                await AsyncStorage.setItem(
                  "shopping_livre_collections",
                  JSON.stringify(activeCollections),
                );
                setProducts(activeCollections);
              }
            } catch (err) {
              console.log("Offline or error fetching Shopping Livre:", err);
            }
          } else {
            // --- CABAZ SEMANAL MODE ---
            // 1. Try to load from offline cache first with basketId
            let articles = await getCachedProducts(week, insignia, loja, basketId);
            // 2. Fetch from server ONLY if local cache is completely empty
            if (!articles || articles.length === 0) {
              try {
                const res = await apiFetch(
                  `/api/cabaz/search?semana=${encodeURIComponent(week)}&insignia=${encodeURIComponent(insignia)}&loja=${encodeURIComponent(loja)}&numeroCabaz=${encodeURIComponent(basketId || "")}&size=3000`,
                  { timeout: 25000, retries: 2 }
                );
                if (res?.ok) {
                  const data = await res.json();
                  const rawArticles = data.content || [];
                  articles = await mergePendingWithProducts(rawArticles, week, insignia, loja, basketId);
                  await cacheProducts(week, insignia, loja, articles, basketId);
                }
              } catch (e) {
                console.log("Offline mode: Server search unavailable", e);
              }
            }
            if (articles) {
              // Ensure articles belong strictly to selected basket (avoid isolating general Cabaz 230)
              if (basketId && basketId !== "230") {
                const basketArticles = articles.filter((item: any) => !item.numeroCabaz || String(item.numeroCabaz).trim() === String(basketId).trim());
                if (basketArticles.length === 0 && articles.length > 0) {
                  // Fallback: local cache belonged to another basket. Automatically fetch this basket from server!
                  try {
                    const res = await apiFetch(
                      `/api/cabaz/search?semana=${encodeURIComponent(week)}&insignia=${encodeURIComponent(insignia)}&loja=${encodeURIComponent(loja)}&numeroCabaz=${encodeURIComponent(basketId)}&size=3000`,
                      { timeout: 25000, retries: 2 }
                    );
                    if (res?.ok) {
                      const data = await res.json();
                      const rawArticles = data.content || [];
                      articles = await mergePendingWithProducts(rawArticles, week, insignia, loja, basketId);
                      await cacheProducts(week, insignia, loja, articles, basketId);
                    }
                  } catch (e) {
                    console.log("Offline mode: Server search unavailable", e);
                    articles = [];
                  }
                } else {
                  articles = basketArticles;
                }
              }
              articles = deduplicateArticles(articles).map(prepareProductForList);
              const sortedAllBasket = [...articles].sort((a: any, b: any) => {
                const descA = (a._displayName || "").toLowerCase();
                const descB = (b._displayName || "").toLowerCase();
                return descA < descB ? -1 : descA > descB ? 1 : 0;
              });
              setUnfilteredBasketProducts(sortedAllBasket);

              // 3. Filter by category/hierarchy (single or multi-selection) if active
              if (hasActiveCategoryFilter(catFilter, category)) {
                setActiveCategorySummary(formatCategoryRulesSummary(catFilter, category, 3));
                articles = sortedAllBasket.filter((item: any) =>
                  matchesCategoryFilter(item, catFilter, category)
                );
              } else {
                setActiveCategorySummary({ count: 0, label: "", isMulti: false });
                articles = sortedAllBasket;
              }

              // If all articles in the basket are already collected, automatically switch to "collected" tab
              const pendCount = articles.filter((item: any) => !item.recolhido && !item._isCreated).length;
              const collCount = articles.filter((item: any) => item.recolhido).length;
              if (pendCount === 0 && collCount > 0) {
                setActiveTab("collected");
              }

              setProducts(articles);
            } else {
              setProducts([]);
            }
          }
        } catch (e) {
          console.error("Error fetching products:", e);
        } finally {
          setIsContextUpdating(false);
          setLoading(false);
        }
      };
      fetchProducts();

      return () => {
        stopPeriodicCollectionTracking();
      };
    }, []),
  );

  const handleProductSelect = useCallback(
    (product: any) => {
      if (cabazType === "livre") {
        // In Shopping Livre, tapping a product in the session list can view/edit it
        router.replace(`/newProduct?id=${product.id}&ean=${product.ean}`);
      } else {
        const isCreated =
          product._isCreated !== undefined
            ? product._isCreated
            : Boolean(
                product.isCreatedArticle ||
                  norm(product.descricaoArea).toUpperCase() === "OUTROS" ||
                  (product.id !== undefined && Number(product.id) < 0) ||
                  product.descricaoSubCategoria === "Artigos Criados"
              );
        if (isCreated) {
          router.replace(
            `/newProduct?id=${product.id}&ean=${product.ean || product.codigoArtigo}&returnTo=listOfProducts`
          );
          return;
        }
        setInstantProductHandoff({
          id: product.id !== undefined && product.id !== null ? String(product.id) : undefined,
          product,
          storeContext: storeMetaRef.current,
        });
        const displayName = product._displayName || getDisplayName(product);
        router.replace(
          `/formScan?id=${product.id}&name=${encodeURIComponent(displayName)}&returnTo=listOfProducts`
        );
      }
    },
    [cabazType]
  );

  const handleCompleteLivre = async () => {
    const count = products.length;
    const completeAction = async () => {
      setLoading(true);
      try {
        logGpsAction("SUBMETER").catch(() => {});
        await clearShoppingLivreLocally();
        const res = await apiFetch("/api/shopping-livre/completar", {
          method: "POST",
        });
        if (res.ok) {
          syncGpsLogs().catch(() => {});
          resetCollectionSessionGps().catch(() => {});
          const data = await res.json();
          const finalCount = data.count || count;
          if (Platform.OS === "web") {
            alert(
              `Recolha concluída com sucesso! Total de itens levantados: ${finalCount}`,
            );
          } else {
            Alert.alert(
              "Sucesso",
              `Recolha concluída com sucesso! Total de itens levantados: ${finalCount}`,
            );
          }
        } else {
          throw new Error("Failed to complete on server");
        }
      } catch (e) {
        console.log("Completed offline:", e);
        if (Platform.OS === "web") {
          alert(
            `Recolha concluída offline! Total de itens levantados: ${count}`,
          );
        } else {
          Alert.alert(
            "Sucesso",
            `Recolha concluída offline! Total de itens levantados: ${count}`,
          );
        }
      } finally {
        setLoading(false);
      }
      router.replace("/(drawer)/home");
    };

    if (Platform.OS === "web") {
      const confirm = window.confirm(
        `Deseja finalizar esta sessão de Shopping Livre?\nTotal de itens levantados: ${count}`,
      );
      if (confirm) {
        await completeAction();
      }
    } else {
      Alert.alert(
        "Finalizar Recolha",
        `Deseja finalizar esta sessão de Shopping Livre?\nTotal de itens levantados: ${count}`,
        [
          { text: "Cancelar", style: "cancel" },
          { text: "Finalizar", onPress: completeAction },
        ],
      );
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const type = await getSelectedCabazType();
      const week = await getSelectedWeek();
      const insignia = await getSelectedInsignia();
      const loja = await getSelectedLoja();

      if (!week || !insignia || !loja) {
        setRefreshing(false);
        return;
      }

      if (type === "livre") {
        let activeCollections = await getShoppingLivreLocally();
        setProducts(activeCollections);
        const res = await apiFetch("/api/shopping-livre", { timeout: 15000, retries: 1 });
        if (res?.ok) {
          const remoteCollections = await res.json();
          activeCollections = mergeShoppingLivreCollections(
            activeCollections,
            remoteCollections,
          );
          const AsyncStorage = (
            await import("@react-native-async-storage/async-storage")
          ).default;
          await AsyncStorage.setItem(
            "shopping_livre_collections",
            JSON.stringify(activeCollections),
          );
          setProducts(activeCollections);
          Alert.alert("Sucesso", `Shopping Livre atualizado com sucesso!\n\n${remoteCollections.length} artigos carregados.`);
        } else {
          Alert.alert("Erro ao Atualizar", `Não foi possível carregar o Shopping Livre (HTTP ${res?.status || "indisponível"}).`);
        }
      } else {
        const category = await getSelectedCategory();
        const catFilter = await getSelectedCategoryFilter();
        const basketId = await getSelectedBasketId();
        const res = await apiFetch(
          `/api/cabaz/search?semana=${encodeURIComponent(week)}&insignia=${encodeURIComponent(insignia)}&loja=${encodeURIComponent(loja)}&numeroCabaz=${encodeURIComponent(basketId || "")}&size=3000`,
          { timeout: 25000, retries: 2 }
        );
        if (res?.ok) {
          const data = await res.json();
          const rawArticles = data.content || [];
          let articles = await mergePendingWithProducts(rawArticles, week, insignia, loja, basketId);
          await cacheProducts(week, insignia, loja, articles, basketId);
          
          // Fetch Offline Dictionary
          try {
              const hasDict = await AsyncStorage.getItem("offline_ean_dict_map");
              if (!hasDict) {
                const dictRes = await apiFetch(`/api/cabaz/offline-dictionary`, { timeout: 15000, retries: 1 });
                if (dictRes?.ok) {
                    const dictData = await dictRes.json();
                    await saveOfflineDictionary(dictData);
                }
              }
          } catch(e) {
              console.log("Could not fetch offline dictionary", e);
          }

          if (basketId && basketId !== "230") {
            articles = articles.filter((item: any) => !item.numeroCabaz || String(item.numeroCabaz).trim() === String(basketId).trim());
          }
          articles = deduplicateArticles(articles).map(prepareProductForList);
          const sortedAllBasket = [...articles].sort((a: any, b: any) => {
            const descA = (a._displayName || "").toLowerCase();
            const descB = (b._displayName || "").toLowerCase();
            return descA < descB ? -1 : descA > descB ? 1 : 0;
          });
          setUnfilteredBasketProducts(sortedAllBasket);

          if (hasActiveCategoryFilter(catFilter, category)) {
            setActiveCategorySummary(formatCategoryRulesSummary(catFilter, category, 3));
            articles = sortedAllBasket.filter((item: any) =>
              matchesCategoryFilter(item, catFilter, category)
            );
          } else {
            setActiveCategorySummary({ count: 0, label: "", isMulti: false });
            articles = sortedAllBasket;
          }
          setProducts(articles);
          Alert.alert(
            "Sucesso",
            `Cabaz atualizado com sucesso!\n\nForam carregados ${rawArticles.length} artigos para esta loja.`
          );
        } else {
          Alert.alert(
            "Erro ao Atualizar",
            `Não foi possível carregar os artigos do servidor (HTTP ${res?.status || "indisponível"}).\n\nVerifique a sua ligação e tente novamente.`
          );
        }
      }
    } catch (err: any) {
      console.error("Refresh error:", err);
      Alert.alert(
        "Erro ao Atualizar",
        `Não foi possível descarregar os artigos: ${err?.message || "Sem ligação à rede"}.\n\nVerifique se os dados móveis estão ativos e tente novamente.`
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleSubmitCabazSemanal = async () => {
    if (isContextUpdating) return;
    const week = await getSelectedWeek();
    const insignia = await getSelectedInsignia();
    const loja = await getSelectedLoja();
    const basketId = await getSelectedBasketId();

    if (!week || !insignia || !loja) {
      Alert.alert("Erro", "Informações da loja em falta.");
      return;
    }

    Alert.alert(
      "Submeter Lista de Recolha",
      `Levantou ${collectedItems} de ${totalItems} artigos.\n\nTem a certeza de que deseja submeter esta lista de recolha?`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Sim, Submeter",
          style: "default",
          onPress: async () => {
            setIsContextUpdating(true);
            try {
              // 1. Record GPS action in background without delaying network submission
              logGpsAction("SUBMETER").catch(() => {});

              // 2. Perform submission
              const res = await syncStorePendingCollections(week, insignia, loja, (basketId ?? null) as any);
              if (res.success) {
                // 3. Immediately dismiss the spinner overlay
                setIsContextUpdating(false);

                // 4. Background tasks: GPS sync & session reset
                syncGpsLogs().catch(() => {});
                resetCollectionSessionGps().catch(() => {});

                // 5. Hide store from Home screen after submission
                try {
                  const username = (await AsyncStorage.getItem("logged_in_username")) || "default";
                  const basket = normalizeBasketKeyId(basketId);
                  const storeKey = `${week}|${insignia}|${loja}|${basket}`;
                  await addHiddenSubmittedStore(username, week, storeKey);
                } catch (cleanupErr) {
                  console.log("Cleanup error:", cleanupErr);
                }

                // 6. Present the success alert immediately with zero delay
                Alert.alert(
                  "Sucesso",
                  `Lista enviada com sucesso!\n\nForam submetidos ${res.count ?? collectedItems} artigos com êxito.`,
                  [
                    {
                      text: "OK",
                      onPress: () => {
                        router.replace("/(drawer)/home");
                      },
                    },
                  ],
                  { cancelable: false }
                );
              } else {
                setIsContextUpdating(false);
                Alert.alert(
                  "Erro de Envio",
                  `Não foi possível submeter: ${res.error || "Erro de rede"}.\n\nOs artigos continuam guardados neste telemóvel.`
                );
              }
            } catch (err: any) {
              setIsContextUpdating(false);
              Alert.alert(
                "Erro de Envio",
                `${err?.message || "Erro ao submeter a recolha."}\n\nOs artigos continuam guardados neste telemóvel.`
              );
            } finally {
              setIsContextUpdating(false);
            }
          },
        },
      ]
    );
  };

  // Filter products by Marca Propria when active
  const baseProducts = React.useMemo(() => {
    if (!filterMarcaPropria) return products;
    return products.filter((item: any) =>
      item._isMarcaPropria !== undefined ? item._isMarcaPropria : isMarcaPropria(item?.tipoMarca)
    );
  }, [products, filterMarcaPropria]);

  // Total Marca Propria items in current store products
  const marcaPropriaCount = React.useMemo(() => {
    let count = 0;
    for (const item of products) {
      if (item?._isMarcaPropria !== undefined ? item._isMarcaPropria : isMarcaPropria(item?.tipoMarca)) {
        count++;
      }
    }
    return count;
  }, [products]);

  // Stats for Cabaz Semanal
  const { totalItems, collectedItems, itemsLeft } = React.useMemo(() => {
    const total = baseProducts.length;
    let collected = 0;
    for (const item of baseProducts) {
      if (item?.recolhido) collected++;
    }
    return { totalItems: total, collectedItems: collected, itemsLeft: total - collected };
  }, [baseProducts]);

  const filteredDisplayProducts = React.useMemo(() => {
    const displayProducts =
      cabazType === "livre"
        ? baseProducts
        : baseProducts.filter((item: any) => {
            const isCreated =
              item?._isCreated !== undefined
                ? item._isCreated
                : Boolean(
                    item?.isCreatedArticle ||
                      norm(item?.descricaoArea).toUpperCase() === "OUTROS" ||
                      item?.descricaoSubCategoria === "Artigos Criados" ||
                      item?.descricaoSubCategoria === "CRIADO_APP" ||
                      (item?.id !== undefined && Number(item?.id) < 0)
                  );
            if (activeTab === "pending") {
              if (isCreated) return false;
              return !item.recolhido;
            } else {
              return !!item.recolhido;
            }
          });

    const trimmedSearch = searchText.trim();
    if (!trimmedSearch) {
      return displayProducts;
    }

    const searchWords = normalizeSearchStr(trimmedSearch).split(/\s+/).filter(Boolean);
    if (searchWords.length === 0) {
      return displayProducts;
    }

    return displayProducts.filter((item: any) => {
      const targetStr: string =
        item._searchIndex !== undefined
          ? item._searchIndex
          : normalizeSearchStr(
              [
                getDisplayName(item),
                item.descricaoArtigo,
                item.descricaoArtigoConcorrente,
                item.codigoArtigo,
                item.ean,
                item.eansConcorrente,
              ].join(" ")
            );
      for (let i = 0; i < searchWords.length; i++) {
        if (!targetStr.includes(searchWords[i])) return false;
      }
      return true;
    });
  }, [baseProducts, cabazType, searchText, activeTab]);

  const renderProductCard = useCallback(
    ({ item }: { item: any }) => (
      <ProductListCard
        item={item}
        cabazType={cabazType}
        disabled={isContextUpdating}
        onSelect={handleProductSelect}
      />
    ),
    [cabazType, isContextUpdating, handleProductSelect]
  );

  return (
    <SafeAreaView edges={["bottom"]} style={{ flex: 1, backgroundColor: "#F6F8F5" }}>
      <View
        style={{
          backgroundColor: COLORS.primary,
          paddingTop: 6,
        }}
      >
        <View style={GLOBAL_STYLES.navbar}>
          <TouchableOpacity
            style={GLOBAL_STYLES.menuIcon}
            disabled={isContextUpdating}
            onPress={async () => {
              if (cabazType === "livre") {
                router.replace("/(drawer)/locationPage");
              } else {
                const category = await getSelectedCategory();
                const catFilter = await getSelectedCategoryFilter();
                if (hasActiveCategoryFilter(catFilter, category)) {
                  router.replace("/(drawer)/categoriesPage");
                } else {
                  router.replace("/(drawer)/scanOptions");
                }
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

          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <TouchableOpacity
              style={{
                width: 44,
                height: 44,
                justifyContent: "center",
                alignItems: "center",
                marginRight: 4,
              }}
              disabled={isContextUpdating}
              onPress={() => router.replace({ pathname: "/scanProduct", params: { returnTo: "listOfProducts" } })}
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
              disabled={isContextUpdating}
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
          backgroundColor: COLORS.white,
          paddingBottom: 5,
          borderBottomWidth: 1,
          borderBottomColor: "#E8EDE4",
        }}
      >
        <View
          style={{
            backgroundColor: "#EEF5E6",
            borderColor: "#D3E4BD",
            borderWidth: 1,
            marginTop: 5,
            alignSelf: "center",
            paddingHorizontal: 14,
            paddingVertical: 2.5,
            borderRadius: 12,
          }}
        >
          <Text
            style={{
              color: COLORS.darkPrimary,
              textAlign: "center",
              fontSize: 12.5,
              fontWeight: "700",
              letterSpacing: 0.5,
            }}
          >
            {cabazType === "livre" ? "RECOLHA LIVRE" : "LISTA DE PRODUTOS"}
          </Text>
        </View>
        <View
          style={{
            paddingHorizontal: 10,
            marginTop: 5,
            alignItems: "center",
          }}
        >
          <View
            style={[
              GLOBAL_STYLES.backgroundFormTextInput,
              {
                width: "100%",
                height: 38,
                backgroundColor: "#F8FAF6",
                borderColor: "#D4DFC9",
                borderRadius: 10,
                paddingHorizontal: 10,
              },
            ]}
          >
            <Ionicons
              name="search"
              size={17}
              color={COLORS.primary}
              style={{ marginRight: 6 }}
            />

            <TextInput
              placeholder="Procure o produto, código ou EAN"
              placeholderTextColor="#94A3B8"
              style={[GLOBAL_STYLES.textInputForm, { fontSize: 14.5, color: "#111827" }]}
              value={searchText}
              onChangeText={setSearchText}
              autoCapitalize="none"
              autoCorrect={false}
            />

            {searchText.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearchText("")}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={{ paddingLeft: 4 }}
              >
                <Ionicons name="close-circle" size={17} color="#94A3B8" />
              </TouchableOpacity>
            )}
          </View>
        </View>

      {/* Barra Compacta de Filtro Mercadológico Ativo (Simples ou Multi-Seleção) */}
      {cabazType !== "livre" && activeCategorySummary.count > 0 && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginHorizontal: 10,
            marginTop: 4,
            paddingHorizontal: 9,
            paddingVertical: 4,
            borderRadius: 6,
            backgroundColor: "#EDF7E1",
            borderWidth: 1,
            borderColor: COLORS.primary,
          }}
        >
          <TouchableOpacity
            onPress={() =>
              router.replace({ pathname: "/(drawer)/categoriesPage", params: { editMulti: "1" } })
            }
            activeOpacity={0.75}
            style={{ flex: 1, flexDirection: "row", alignItems: "center", marginRight: 6 }}
          >
            <Ionicons
              name={activeCategorySummary.count > 1 ? "layers" : "folder-open"}
              size={14}
              color={COLORS.darkPrimary}
              style={{ marginRight: 5 }}
            />
            <Text
              style={{
                flex: 1,
                fontSize: 12,
                fontWeight: "700",
                color: COLORS.darkPrimary,
              }}
              numberOfLines={1}
            >
              {activeCategorySummary.count > 1
                ? `${activeCategorySummary.count} pastas: ${activeCategorySummary.label}`
                : activeCategorySummary.label}
            </Text>
          </TouchableOpacity>

          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <TouchableOpacity
              onPress={() =>
                router.replace({ pathname: "/(drawer)/categoriesPage", params: { editMulti: "1" } })
              }
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              style={{
                paddingHorizontal: 7,
                paddingVertical: 2,
                borderRadius: 4,
                backgroundColor: COLORS.primary,
                marginRight: 6,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "700", color: COLORS.white }}>
                Editar
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={async () => {
                await saveSelectedCategoryFilter(null);
                await saveSelectedCategory(null);
                setActiveCategorySummary({ count: 0, label: "", isMulti: false });
                setProducts(unfilteredBasketProducts);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
              style={{ paddingHorizontal: 2 }}
            >
              <Ionicons name="close-circle" size={18} color="#DC2626" />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Filter: Marca Própria e Botão Atualizar */}
      {cabazType !== "livre" && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 10,
            marginTop: 5,
            marginBottom: 0,
          }}
        >
          <TouchableOpacity
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 12,
              paddingVertical: 5,
              borderRadius: 18,
              borderWidth: 1.5,
              borderColor: filterMarcaPropria ? COLORS.secondary : "#D0D0D0",
              backgroundColor: filterMarcaPropria ? COLORS.secondary : COLORS.white,
              shadowColor: "#000",
              shadowOffset: { width: 0, height: 1 },
              shadowOpacity: 0.08,
              shadowRadius: 1.5,
              elevation: 1,
            }}
            onPress={toggleFilterMarcaPropria}
            activeOpacity={0.7}
          >
            <Ionicons
              name={filterMarcaPropria ? "checkmark-circle" : "pricetag-outline"}
              size={15}
              color={filterMarcaPropria ? COLORS.white : COLORS.primary}
              style={{ marginRight: 5 }}
            />
            <Text
              style={{
                fontSize: 13.5,
                fontWeight: "700",
                color: filterMarcaPropria ? COLORS.white : COLORS.black,
              }}
            >
              Marca Própria {marcaPropriaCount > 0 ? `(${marcaPropriaCount})` : ""}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 12,
              paddingVertical: 5,
              borderRadius: 18,
              borderWidth: 1.5,
              borderColor: COLORS.primary,
              backgroundColor: COLORS.white,
              shadowColor: "#000",
              shadowOffset: { width: 0, height: 1 },
              shadowOpacity: 0.08,
              shadowRadius: 1.5,
              elevation: 1,
            }}
            onPress={handleRefresh}
            disabled={refreshing || isContextUpdating}
            activeOpacity={0.7}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color={COLORS.primary} style={{ marginRight: 5 }} />
            ) : (
              <Ionicons
                name="reload"
                size={14}
                color={COLORS.primary}
                style={{ marginRight: 5 }}
              />
            )}
            <Text
              style={{
                fontSize: 13.5,
                fontWeight: "700",
                color: COLORS.primary,
              }}
            >
              {refreshing ? "A atualizar..." : "Atualizar"}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {cabazType === "livre" ? (
        <View style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
          <Text
            style={{
              fontSize: 16,
              fontWeight: "bold",
              color: COLORS.gray,
              textAlign: "center",
            }}
          >
            Artigos levantados nesta sessão: {products.length}
          </Text>
          <TouchableOpacity
            style={[
              GLOBAL_STYLES.button,
              {
                alignSelf: "center",
                width: "100%",
                height: 44,
                marginTop: 8,
                flexDirection: "row",
                justifyContent: "center",
                alignItems: "center",
              },
            ]}
            disabled={isContextUpdating}
            onPress={() => router.push("/(drawer)/newProduct")}
          >
            <Ionicons
              name="scan-outline"
              size={22}
              color={COLORS.white}
              style={{ marginRight: 8 }}
            />
            <Text style={GLOBAL_STYLES.buttonText}>
              ADICIONAR PRODUTO (SCAN)
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <View
            style={{
              paddingHorizontal: 12,
              paddingTop: 5,
              paddingBottom: 3,
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <Text
              style={{
                fontSize: 15.5,
                fontWeight: "bold",
                color: COLORS.gray,
              }}
            >
              {filterMarcaPropria ? "Itens Marca Própria por levantar: " : "Itens por levantar: "}
              {itemsLeft} de {totalItems}
            </Text>
          </View>
          <View
            style={{
              height: 3,
              backgroundColor: "#E0E0E0",
              borderRadius: 2,
              marginHorizontal: 12,
              marginBottom: 5,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                height: "100%",
                width: `${totalItems > 0 ? (collectedItems / totalItems) * 100 : 0}%`,
                backgroundColor: COLORS.secondary,
              }}
            />
          </View>
          <View
            style={{
              flexDirection: "row",
              marginHorizontal: 12,
              marginBottom: 4,
              backgroundColor: "#F0F0F0",
              borderRadius: 7,
              padding: 3,
            }}
          >
            <TouchableOpacity
              style={{
                flex: 1,
                paddingVertical: 5,
                paddingHorizontal: 6,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: activeTab === "pending" ? COLORS.white : "transparent",
                borderRadius: 5,
                shadowColor: activeTab === "pending" ? "#000" : "transparent",
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: activeTab === "pending" ? 0.1 : 0,
                shadowRadius: 1,
                elevation: activeTab === "pending" ? 1 : 0,
              }}
              onPress={() => setActiveTab("pending")}
            >
              <Text
                style={{
                  fontWeight: "bold",
                  fontSize: 13.5,
                  color: activeTab === "pending" ? COLORS.primary : COLORS.gray,
                }}
              >
                Por Recolher ({itemsLeft})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={{
                flex: 1,
                paddingVertical: 5,
                paddingHorizontal: 6,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: activeTab === "collected" ? COLORS.white : "transparent",
                borderRadius: 5,
                shadowColor: activeTab === "collected" ? "#000" : "transparent",
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: activeTab === "collected" ? 0.1 : 0,
                shadowRadius: 1,
                elevation: activeTab === "collected" ? 1 : 0,
              }}
              onPress={() => setActiveTab("collected")}
            >
              <Text
                style={{
                  fontWeight: "bold",
                  fontSize: 13.5,
                  color: activeTab === "collected" ? COLORS.primary : COLORS.gray,
                }}
              >
                Recolhidos ({collectedItems})
              </Text>
            </TouchableOpacity>
          </View>
        </>
      )}
      </View>

      {loading ? (
        <View
          style={{ flex: 1, justifyContent: "center", alignItems: "center" }}
        >
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <FlatList
            data={filteredDisplayProducts}
            keyExtractor={(item, index) => item?.id ? `prod-${item.id}` : `art-${item?.codigoArtigo || item?.ean || index}`}
            contentContainerStyle={{
              paddingHorizontal: 8,
              paddingTop: 5,
              paddingBottom: (cabazType !== "livre" && collectedItems > 0) || (cabazType === "livre" && products.length > 0) ? 84 : 16,
            }}
            style={{ flex: 1 }}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            initialNumToRender={12}
            maxToRenderPerBatch={12}
            updateCellsBatchingPeriod={30}
            windowSize={5}
            removeClippedSubviews={Platform.OS === "android"}
            ListEmptyComponent={
              <View style={{ padding: 40, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="file-tray-outline" size={48} color={COLORS.gray} style={{ marginBottom: 12 }} />
                <Text style={{ fontSize: 16, fontWeight: "600", color: COLORS.gray, textAlign: "center", marginBottom: 8 }}>
                  {searchText
                    ? "Nenhum artigo encontrado para a pesquisa."
                    : filterMarcaPropria && baseProducts.length === 0
                    ? "Nenhum artigo de Marca Própria encontrado nesta lista."
                    : activeTab === "pending" && collectedItems > 0
                    ? `Todos os artigos (${collectedItems}) desta lista já foram recolhidos!\nConsulte a aba 'Recolhidos'.`
                    : "Sem artigos carregados para esta loja."}
                </Text>
                {products.length === 0 && (
                  <TouchableOpacity
                    style={{
                      marginTop: 15,
                      paddingVertical: 12,
                      paddingHorizontal: 22,
                      backgroundColor: COLORS.primary,
                      borderRadius: 8,
                      flexDirection: "row",
                      alignItems: "center",
                    }}
                    onPress={handleRefresh}
                    disabled={refreshing}
                  >
                    {refreshing ? (
                      <ActivityIndicator size="small" color={COLORS.white} style={{ marginRight: 8 }} />
                    ) : (
                      <Ionicons name="cloud-download-outline" size={18} color={COLORS.white} style={{ marginRight: 8 }} />
                    )}
                    <Text style={{ color: COLORS.white, fontWeight: "bold" }}>
                      {refreshing ? "A descarregar artigos..." : "Descarregar Artigos do Cabaz"}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            }
            renderItem={renderProductCard}
          />

          {cabazType === "livre" && products.length > 0 && (
            <View
              style={{
                position: "absolute",
                bottom: 0,
                left: 0,
                right: 0,
                backgroundColor: COLORS.white,
                paddingVertical: 10,
                borderTopWidth: 1,
                borderTopColor: "#EEE",
              }}
            >
              <TouchableOpacity
                style={[
                  GLOBAL_STYLES.button,
                  {
                    alignSelf: "center",
                    width: "90%",
                    height: 55,
                    backgroundColor: COLORS.primary,
                  },
                ]}
                disabled={isContextUpdating}
                onPress={handleCompleteLivre}
              >
                <Text style={GLOBAL_STYLES.buttonText}>COMPLETAR RECOLHA</Text>
              </TouchableOpacity>
            </View>
          )}

          {cabazType !== "livre" && collectedItems > 0 && (
            <View
              style={{
                position: "absolute",
                bottom: 0,
                left: 0,
                right: 0,
                backgroundColor: COLORS.white,
                paddingVertical: 10,
                paddingHorizontal: 20,
                borderTopWidth: 1,
                borderTopColor: "#E0E0E0",
                shadowColor: "#000",
                shadowOffset: { width: 0, height: -2 },
                shadowOpacity: 0.12,
                shadowRadius: 4,
                elevation: 6,
              }}
            >
              <TouchableOpacity
                style={[
                  GLOBAL_STYLES.button,
                  {
                    alignSelf: "center",
                    width: "100%",
                    height: 52,
                    backgroundColor: collectedItems >= totalItems ? "#2E7D32" : COLORS.primary,
                    flexDirection: "row",
                    justifyContent: "center",
                    alignItems: "center",
                  },
                ]}
                disabled={isContextUpdating}
                onPress={handleSubmitCabazSemanal}
              >
                <Ionicons
                  name="cloud-upload-outline"
                  size={22}
                  color={COLORS.white}
                  style={{ marginRight: 8 }}
                />
                <Text style={[GLOBAL_STYLES.buttonText, { fontSize: 16 }]}>
                  SUBMETER RECOLHA ({collectedItems}/{totalItems})
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}

      {isContextUpdating && !loading && (
        <View
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: "rgba(0,0,0,0.18)",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 20,
          }}
          pointerEvents="auto"
        >
          <View
            style={{
              backgroundColor: COLORS.white,
              borderRadius: 14,
              paddingVertical: 16,
              paddingHorizontal: 22,
              minWidth: 220,
              alignItems: "center",
            }}
          >
            <ActivityIndicator size="small" color={COLORS.primary} />
            <Text
              style={{
                marginTop: 10,
                color: COLORS.primary,
                fontWeight: "700",
                textAlign: "center",
              }}
            >
              A enviar recolha...
            </Text>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}
