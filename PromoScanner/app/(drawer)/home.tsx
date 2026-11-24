import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  TouchableOpacity,
  View,
  Image,
  Text,
  ScrollView,
  Alert,
  ActivityIndicator,
} from "react-native";
import {
  DrawerActions,
  useNavigation,
  useFocusEffect,
} from "@react-navigation/native";
// @ts-ignore
import { VictoryBar, VictoryChart, VictoryAxis } from "victory-native";
import { router } from "expo-router";
import { apiFetch } from "@/lib/services/api";
import { syncGpsLogs, logGpsAction, resetCollectionSessionGps, requestGpsPermission } from "@/lib/services/gpsService";

import { userInfo } from "@/lib/services/userInfoService";
import { IS_DEV_BUILD } from "@/lib/config/config";
import {
  getSelectedWeek,
  saveSelectedWeek,
  saveSelectedInsignia,
  saveSelectedLoja,
  saveSelectedCategory,
  saveSelectedCabazType,
  getActiveWeek,
  saveActiveWeek,
  saveSelectedBasketId,
  saveSelectedBasketName,
  clearSelectedCategoryFilter,
} from "@/lib/storage/selectionService";
import {
  syncPendingCollections,
  getPendingCollections,
  syncPendingShoppingLivre,
  cacheStoreProgress,
  getOfflineStoreProgress,
  syncStorePendingCollections,
  deleteStoreProgressAndCache,
  clearAllProductCaches,
  preCacheActiveStores,
  saveOfflineDictionary,
} from "@/lib/storage/offlineService";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Animated, Easing } from "react-native";
import StoreProgressCard, { StoreProgress } from "../components/StoreProgressCard";

const saveHomeCache = async (key: string, value: unknown) => {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Online dashboard data remains usable even if the optional SQLite cache
    // is full. Product-cache recovery will reclaim space separately.
    console.warn("Home cache is temporarily unavailable.");
  }
};

export default function Home() {
  const [weeks, setWeeks] = useState<string[]>([]);
  const [currentWeekIndex, setCurrentWeekIndex] = useState(-1);
  const [user, setUser] = useState<any>(null);
  const [progress, setProgress] = useState(0);
  const [stats, setStats] = useState({ total: 0, collected: 0 });
  const [chartData, setChartData] = useState<{ x: string; y: number }[]>([]);
  const [storeProgress, setStoreProgress] = useState<StoreProgress[]>([]);
  const [hiddenSubmittedStoreKeys, setHiddenSubmittedStoreKeys] = useState<string[]>([]);
  const [activeWeek, setActiveWeek] = useState<string | null>(null);
  const spinValue = useRef(new Animated.Value(0)).current;
  const [loading, setLoading] = useState(false);
  const [isHomeUpdating, setIsHomeUpdating] = useState(false);
  const [updatingText, setUpdatingText] = useState("A atualizar página inicial...");
  const navigation = useNavigation();

  const spin = spinValue.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const startSpin = () => {
    spinValue.setValue(0);

    Animated.loop(
      Animated.timing(spinValue, {
        toValue: 1,
        duration: 1000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    ).start();
  };

  useEffect(() => {
    if (loading) {
      startSpin();
    } else {
      stopSpin();
    }
  }, [loading]);

  useEffect(() => {
    const runCacheCleanup = async () => {
      try {
        const CLEANUP_KEY = "poisoned_cache_cleaned_v3_isolation";
        const done = await AsyncStorage.getItem(CLEANUP_KEY);
        if (!done) {
          await clearAllProductCaches();
          await AsyncStorage.setItem(CLEANUP_KEY, "true");
        }
      } catch (e) {
        console.warn("Cache cleanup error:", e);
      }
    };
    runCacheCleanup();
  }, []);

  const stopSpin = () => {
    spinValue.stopAnimation();
  };

  const buildStoreKey = (item: {
    semana?: string;
    insignia?: string;
    loja?: string;
    numeroCabaz?: string;
  }) => {
    if (!item?.semana || !item?.insignia || !item?.loja) return null;
    return `${item.semana}|${item.insignia}|${item.loja}|${item.numeroCabaz || ""}`;
  };

  const shouldHideSubmittedStore = (
    item: StoreProgress,
    hiddenKeys: string[],
  ) => {
    const key = buildStoreKey(item);
    if (!key) return false;
    return hiddenKeys.includes(key);
  };

  const hiddenStoresStorageKey = (username: string, weekStr: string) =>
    `hidden_submitted_stores_${username}_${weekStr}`;

  const getHiddenSubmittedStores = async (username: string, weekStr: string) => {
    try {
      const raw = await AsyncStorage.getItem(hiddenStoresStorageKey(username, weekStr));
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  };

  const addHiddenSubmittedStore = async (
    username: string,
    weekStr: string,
    storeKey: string | null,
  ) => {
    if (!storeKey) {
      return await getHiddenSubmittedStores(username, weekStr);
    }
    const current = await getHiddenSubmittedStores(username, weekStr);
    if (current.includes(storeKey)) return current;
    const next = [...current, storeKey];
    await AsyncStorage.setItem(
      hiddenStoresStorageKey(username, weekStr),
      JSON.stringify(next),
    );
    return next;
  };

  const filterVisibleStoreProgress = async (
    items: StoreProgress[],
    hiddenKeys: string[],
    weekStr: string,
  ) => {
    try {
      const pending = await getPendingCollections();
      const pendingKeys = new Set<string>();

      for (const value of Object.values(pending) as any[]) {
        if (
          value?.semana === weekStr &&
          value?.recolhido &&
          value?.insignia &&
          value?.loja
        ) {
          const key = buildStoreKey(value);
          if (key) pendingKeys.add(key);
        }
      }

      return items.filter((item) => {
        const key = buildStoreKey(item);
        if (!key) return true;
        // If the store has fresh pending data, it must be visible even if it
        // was previously hidden/eliminated.
        if (pendingKeys.has(key)) return true;
        
        const isHidden = hiddenKeys.includes(key);
        return !isHidden;
      });
    } catch {
      return items.filter((item) => !shouldHideSubmittedStore(item, hiddenKeys));
    }
  };

  // Load initial data
  useEffect(() => {
    const initData = async () => {
      // Load user info instantly from local storage, then refresh from API
      try {
        const cachedUsername = await AsyncStorage.getItem("logged_in_username");
        if (cachedUsername) {
          setUser({ username: cachedUsername });
        }
      } catch (e) {}

      try {
        const u = await userInfo();
        if (u && u.username) {
          setUser(u);
        }
      } catch (e) {
        console.warn("Could not fetch remote user info:", e);
      }

      // Check GPS permission & sync any pending offline GPS logs in background
      requestGpsPermission().catch(() => {});
      syncGpsLogs().catch(() => {});

      // Load weeks from backend with offline cache fallback
      let weeksData: string[] = [];
      try {
        setLoading(true);
        const res = await apiFetch("/api/cabaz/semanas", { timeout: 3000, retries: 1 });
        if (res.ok) {
          weeksData = await res.json();
          if (Array.isArray(weeksData) && weeksData.length > 0) {
            await AsyncStorage.setItem("cached_cabaz_semanas", JSON.stringify(weeksData));
          }
        }
      } catch (e) {
        console.warn("Offline: failed to fetch remote weeks", e);
      } finally {
        setLoading(false);
      }

      if (!weeksData || weeksData.length === 0) {
        try {
          const cachedWeeksStr = await AsyncStorage.getItem("cached_cabaz_semanas");
          if (cachedWeeksStr) {
            weeksData = JSON.parse(cachedWeeksStr);
          }
        } catch (e) {}
      }

      if (!weeksData || weeksData.length === 0) {
        const saved = await getSelectedWeek();
        weeksData = saved ? [saved] : ["202647"];
      }

      setWeeks(weeksData);
      const saved = await getSelectedWeek();
      const latestWeek = weeksData[weeksData.length - 1];
      let idx = weeksData.indexOf(saved || "");
      if (idx === -1 || (saved && saved < latestWeek)) {
        idx = weeksData.length - 1;
        await saveSelectedWeek(weeksData[idx]);
      }
      setCurrentWeekIndex(idx);
      setActiveWeek(weeksData[idx]);
    };
    initData();
  }, []);

  const adjustStatsWithPending = async (
    baseStats: { total: number; collected: number },
    weekStr: string,
  ) => {
    try {
      const pending = await getPendingCollections();
      let total = baseStats.total;
      let collected = baseStats.collected;

      for (const item of Object.values(pending) as any[]) {
        if (item.semana === weekStr && item.recolhido) {
          if (item.id < 0) {
            total += 1;
            collected += 1;
          } else {
            collected += 1;
          }
        }
      }

      if (collected > total) {
        collected = total;
      }

      const progressVal = total > 0 ? Math.round((collected / total) * 100) : 0;
      return {
        stats: { total, collected },
        progress: progressVal,
      };
    } catch (e) {
      console.log("Error adjusting stats:", e);
      return {
        stats: baseStats,
        progress:
          baseStats.total > 0
            ? Math.round((baseStats.collected / baseStats.total) * 100)
            : 0,
      };
    }
  };

  // Update stats when selected week changes or screen is focused
  useFocusEffect(
    useCallback(() => {
      const fetchStats = async () => {
        if (currentWeekIndex === -1 || weeks.length === 0) return;
        const weekStr = weeks[currentWeekIndex];
        await saveSelectedWeek(weekStr);
        setActiveWeek(weekStr);

        const username = (await AsyncStorage.getItem("logged_in_username")) || "default";
        const cacheKey = `home_stats_${username}_${weekStr}`;
        const dailyCacheKey = `home_daily_${username}_${weekStr}`;
        const hiddenStoreKeys = await getHiddenSubmittedStores(username, weekStr);
        setHiddenSubmittedStoreKeys(hiddenStoreKeys);

        // 1. Try to load cached stats from AsyncStorage first (instant load!)
        try {
          const cachedStatsStr = await AsyncStorage.getItem(cacheKey);
          const cachedDailyStr = await AsyncStorage.getItem(dailyCacheKey);

          let localStats = { total: 0, collected: 0 };
          let localChart = [];

          if (cachedStatsStr) {
            localStats = JSON.parse(cachedStatsStr);
          }
          if (cachedDailyStr) {
            localChart = JSON.parse(cachedDailyStr);
          }

          // Apply pending local collections to cached stats
          const adjusted = await adjustStatsWithPending(localStats, weekStr);
          setStats(adjusted.stats);
          setProgress(adjusted.progress);
          if (localChart.length > 0) {
            setChartData(localChart);
          }
          const offlineStoreProgress = await getOfflineStoreProgress(weekStr);
          const latestHiddenSubmitted = await getHiddenSubmittedStores(username, weekStr);
          const visibleStores = await filterVisibleStoreProgress(
            offlineStoreProgress,
            latestHiddenSubmitted,
            weekStr,
          );
          setStoreProgress(
            visibleStores,
          );
        } catch (e) {
          console.log("Error loading cached home stats:", e);
        }

        // 2. Fetch fresh stats from network in the background
        try {
          const resStats = await apiFetch(
            `/api/cabaz/progresso?semana=${encodeURIComponent(weekStr)}`,
          );
          if (resStats.ok) {
            const data = await resStats.json();
            await saveHomeCache(cacheKey, data);

            const adjusted = await adjustStatsWithPending(
              { total: data.total, collected: data.collected },
              weekStr,
            );
            setStats(adjusted.stats);
            setProgress(adjusted.progress);
          }

          const resDaily = await apiFetch(
            `/api/cabaz/progresso-diario?semana=${encodeURIComponent(weekStr)}`,
          );
          if (resDaily.ok) {
            const dailyData = await resDaily.json();
            await saveHomeCache(dailyCacheKey, dailyData);
            setChartData(dailyData);
          }

          const resStoreProgress = await apiFetch(
            `/api/cabaz/progresso-lojas?semana=${encodeURIComponent(weekStr)}`,
          );
          if (resStoreProgress.ok) {
            const storeData: StoreProgress[] = await resStoreProgress.json();
            const mergedStoreData = await getOfflineStoreProgress(weekStr, storeData);
            const latestHiddenSubmitted = await getHiddenSubmittedStores(username, weekStr);
            const visibleStores = await filterVisibleStoreProgress(
              mergedStoreData,
              latestHiddenSubmitted,
              weekStr,
            );
            setStoreProgress(
              visibleStores,
            );
            await cacheStoreProgress(weekStr, storeData);
            preCacheActiveStores(weekStr, storeData);
          }
        } catch (e) {
          console.log("Error fetching fresh home stats (offline?):", e);
        }
      };

      const runSilentSync = async () => {
        await fetchOfflineDictionary();
        try {
          const syncRes = await syncPendingCollections();
          if (syncRes.success && syncRes.count && syncRes.count > 0) {
            console.log(
              `Auto-synchronized ${syncRes.count} pending items in the background.`,
            );
          }
          await syncGpsLogs();
          const syncLivreRes = await syncPendingShoppingLivre();
          if (
            syncLivreRes.success &&
            syncLivreRes.count &&
            syncLivreRes.count > 0
          ) {
            console.log(
              `Auto-synchronized ${syncLivreRes.count} pending Shopping Livre items.`,
            );
          }
        } catch (e) {
          console.log("Background sync error:", e);
        }
      };

      const loadData = async () => {
        try {
          // Load cached instantly first so the UI feels fast
          if (currentWeekIndex !== -1 && weeks.length > 0) {
            const weekStr = weeks[currentWeekIndex];
            setActiveWeek(weekStr);
            const username = (await AsyncStorage.getItem("logged_in_username")) || "default";
            if (username && username !== "default") {
              setUser((prev: any) => (prev?.username ? prev : { username }));
            }
            const cacheKey = `home_stats_${username}_${weekStr}`;
            const cachedStatsStr = await AsyncStorage.getItem(cacheKey);
            if (cachedStatsStr) {
              const localStats = JSON.parse(cachedStatsStr);
              const adjusted = await adjustStatsWithPending(localStats, weekStr);
              setStats(adjusted.stats);
              setProgress(adjusted.progress);
            }
            const offlineStoreProgress = await getOfflineStoreProgress(weekStr);
            const hiddenStoreKeys = await getHiddenSubmittedStores(username, weekStr);
            setHiddenSubmittedStoreKeys(hiddenStoreKeys);
            const visibleStores = await filterVisibleStoreProgress(
              offlineStoreProgress,
              hiddenStoreKeys,
              weekStr,
            );
            setStoreProgress(
              visibleStores,
            );
          }

          // Background sync and refresh without blocking the screen
          runSilentSync().catch(e => console.log("Silent sync error:", e));
          fetchStats().catch(e => console.log("Silent fetchStats error:", e));
        } catch (e) {
          console.log("Error loading cached home data:", e);
        }
      };

      loadData();
    }, [currentWeekIndex, weeks]),
  );

  const prevWeek = () => {
    if (weeks.length > 0 && currentWeekIndex > 0) {
      setCurrentWeekIndex(currentWeekIndex - 1);
    }
  };

  const nextWeek = () => {
    if (weeks.length > 0 && currentWeekIndex < weeks.length - 1) {
      setCurrentWeekIndex(currentWeekIndex + 1);
    }
  };

  const fetchOfflineDictionary = async (force = false) => {
    try {
      if (!force) {
        const lastSyncWeek = await AsyncStorage.getItem("offline_ean_dict_week");
        const existing = await AsyncStorage.getItem("offline_ean_dict_map");
        if (existing && lastSyncWeek === (activeWeek || "202647")) {
          return; // Already present in indexed map for current active week, avoid re-downloading
        }
      }
      const dictRes = await apiFetch(`/api/cabaz/offline-dictionary`, { timeout: 15000, retries: 1 });
      if (dictRes?.ok) {
        const dictData = await dictRes.json();
        await saveOfflineDictionary(dictData);
        await AsyncStorage.setItem("offline_ean_dict_week", activeWeek || "202647");
        console.log("Offline dictionary updated. Items:", dictData.length);
      }
    } catch(e) {
      console.log("Could not fetch offline dictionary on home", e);
    }
  };

  const handleSyncAndNavigate = async () => {
    if (isHomeUpdating) return;
    setIsHomeUpdating(true);
    setUpdatingText("A sincronizar dados...");
    if (currentWeekIndex !== -1 && weeks[currentWeekIndex]) {
      const weekStr = weeks[currentWeekIndex];
      await saveSelectedWeek(weekStr);
      await saveActiveWeek(weekStr);
      setActiveWeek(weekStr);
    }

    try {
      logGpsAction("DESCARREGAR").catch(() => {});
      syncGpsLogs().catch(() => {});
      const res = await syncPendingCollections();
      const resLivre = await syncPendingShoppingLivre();

      const totalSynced = (res.count || 0) + (resLivre.count || 0);
      if (res.success && resLivre.success) {
        if (totalSynced > 0) {
          Alert.alert(
            "Sincronização",
            `Upload concluído! ${totalSynced} itens sincronizados.`,
          );
        }

        // Refresh stats
        if (currentWeekIndex !== -1 && weeks.length > 0) {
          const weekStr = weeks[currentWeekIndex];
          const resStats = await apiFetch(
            `/api/cabaz/progresso?semana=${encodeURIComponent(weekStr)}`,
            { timeout: 10000, retries: 1 }
          );
          if (resStats.ok) {
            const data = await resStats.json();
            setStats({ total: data.total, collected: data.collected });
            if (data.total > 0) {
              setProgress(Math.round((data.collected / data.total) * 100));
            }
          }
        }
      } else {
        const errMsg = res.error || resLivre.error || "Erro desconhecido";
        Alert.alert(
          "Sincronização",
          `Não foi possível sincronizar: ${errMsg}. Redirecionando para cabazes offline.`,
        );
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsHomeUpdating(false);
    }
    await fetchOfflineDictionary(true);
    router.replace("/basketPage");
  };

  const handleStoreProgressPress = async (item: StoreProgress) => {
    if (isHomeUpdating) return;
    const itemWeek = item.semana || activeWeek || "202647";
    await saveSelectedWeek(itemWeek);
    await saveActiveWeek(itemWeek);
    setActiveWeek(itemWeek);
    await saveSelectedInsignia(item.insignia);
    await saveSelectedLoja(item.loja);
    await saveSelectedCabazType("semanal");
    await saveSelectedBasketId(item.numeroCabaz || "");
    await saveSelectedBasketName(item.descricaoCabaz || "CABAZ SEMANAL");
    await clearSelectedCategoryFilter();
    await saveSelectedCategory(null);
    logGpsAction("EM_RECOLHA").catch(() => {});
    await fetchOfflineDictionary();
    router.replace("/(drawer)/listOfProducts");
  };

  const handleStoreProgressSubmit = async (item: StoreProgress) => {
    if (isHomeUpdating) return;
    Alert.alert(
      "Submeter Lista de Recolha",
      `Levantou ${item.recolhidos} de ${item.total} artigos.\n\nTem a certeza de que deseja submeter esta lista de recolha?`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Sim, Submeter",
          style: "default",
          onPress: async () => {
            setIsHomeUpdating(true);
            try {
              // 1. Record GPS in background without delaying submission
              logGpsAction("SUBMETER").catch(() => {});

              // 2. Perform submission
              const res = await syncStorePendingCollections(item.semana, item.insignia, item.loja, (item.numeroCabaz ?? null) as any);
              setIsHomeUpdating(false);
              if (res.success) {
                // 3. Remove immediately from UI after successful submit
                setStoreProgress((prev) =>
                  prev.filter(
                    (p) =>
                      !(
                        p.semana === item.semana &&
                        p.insignia === item.insignia &&
                        p.loja === item.loja &&
                        (p.numeroCabaz || "") === (item.numeroCabaz || "")
                      ),
                  ),
                );

                // 4. Background tasks: GPS sync & session reset
                syncGpsLogs().catch(() => {});
                resetCollectionSessionGps().catch(() => {});

                // 5. Mark submitted store as concluded (keep card visible with green Concluído badge)
                const username = (await AsyncStorage.getItem("logged_in_username")) || "default";
                const weekStr = item.semana;
                const submittedCount = res.count ?? item.recolhidos;

                setStoreProgress((prev) =>
                  prev.map((p) => {
                    const isTarget =
                      p.semana === item.semana &&
                      p.insignia === item.insignia &&
                      p.loja === item.loja &&
                      String(p.numeroCabaz || "").trim() === String(item.numeroCabaz || "").trim();
                    if (isTarget) {
                      return {
                        ...p,
                        concluido: true,
                        submetido: true,
                        recolhidos: Math.max(p.recolhidos, submittedCount),
                      };
                    }
                    return p;
                  }),
                );

                // Update local storage progress cache
                try {
                  const progressKey = `cached_store_progress_${username}_${weekStr}`;
                  const rawProgress = await AsyncStorage.getItem(progressKey);
                  if (rawProgress) {
                    const list = JSON.parse(rawProgress);
                    const updated = list.map((p: any) => {
                      const isTarget =
                        p.semana === item.semana &&
                        p.insignia === item.insignia &&
                        p.loja === item.loja &&
                        String(p.numeroCabaz || "").trim() === String(item.numeroCabaz || "").trim();
                      return isTarget
                        ? { ...p, concluido: true, submetido: true, recolhidos: Math.max(p.recolhidos, submittedCount) }
                        : p;
                    });
                    await AsyncStorage.setItem(progressKey, JSON.stringify(updated));
                  }
                } catch (cacheErr) {
                  console.log("Progress cache update error:", cacheErr);
                }

                // 6. Show success alert with zero delay!
                Alert.alert(
                  "Sucesso",
                  `Lista enviada com sucesso!\n\nForam submetidos ${submittedCount} artigos com êxito.`
                );
                if (currentWeekIndex !== -1 && weeks.length > 0) {
                  const resStats = await apiFetch(
                    `/api/cabaz/progresso?semana=${encodeURIComponent(weekStr)}`,
                  );
                  if (resStats.ok) {
                    const data = await resStats.json();
                    setStats({ total: data.total, collected: data.collected });
                    if (data.total > 0) {
                      setProgress(Math.round((data.collected / data.total) * 100));
                    }
                  }
                  const resStoreProgress = await apiFetch(
                    `/api/cabaz/progresso-lojas?semana=${encodeURIComponent(weekStr)}`,
                  );
                  if (resStoreProgress.ok) {
                    const storeData = await resStoreProgress.json();
                    const mergedStoreData = await getOfflineStoreProgress(weekStr, storeData);
                    const latestHidden = await getHiddenSubmittedStores(username, weekStr);
                    const visibleStores = await filterVisibleStoreProgress(
                      mergedStoreData,
                      latestHidden,
                      weekStr,
                    );
                    setStoreProgress(
                      visibleStores,
                    );
                    await cacheStoreProgress(weekStr, storeData);
                  }
                }
              } else {
                Alert.alert(
                  "Erro de Envio",
                  `Não foi possível submeter: ${res.error || "Erro de rede"}.\n\nOs artigos continuam guardados neste telemóvel.`
                );
              }
            } catch (e: any) {
              setIsHomeUpdating(false);
              console.error("Submit error:", e);
              Alert.alert(
                "Erro de Envio",
                `${e?.message || "Erro ao submeter a recolha."}\n\nOs artigos continuam guardados neste telemóvel.`
              );
            } finally {
              setIsHomeUpdating(false);
            }
          }
        }
      ]
    );
  };

  const handleStoreProgressDelete = async (item: StoreProgress) => {
    if (isHomeUpdating) return;
    Alert.alert(
      "Eliminar Lista",
      `Tem a certeza de que deseja eliminar esta lista de recolha?\nTodo o progresso local desta loja será perdido permanentemente.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: async () => {
            try {
              const username = (await AsyncStorage.getItem("logged_in_username")) || "default";

              const storeKey = buildStoreKey(item);
              const nextHiddenKeys = await addHiddenSubmittedStore(
                username,
                item.semana,
                storeKey,
              );
              setHiddenSubmittedStoreKeys(nextHiddenKeys);

              // 1. Delete from backend database first
              try {
                await apiFetch(
                  `/api/cabaz/recolha?semana=${encodeURIComponent(item.semana)}&insignia=${encodeURIComponent(item.insignia)}&loja=${encodeURIComponent(item.loja)}&numeroCabaz=${encodeURIComponent(item.numeroCabaz || "")}`,
                  {
                    method: "DELETE",
                  }
                );
              } catch (apiErr) {
                console.log("Failed to delete from backend (possibly offline):", apiErr);
              }

              // 2. Clear local cache and progress card
              await deleteStoreProgressAndCache(
                item.semana,
                item.insignia,
                item.loja,
                (item.numeroCabaz ?? null) as any,
              );

              // Optimistic UI update so card/progress refresh immediately.
              const optimisticStats = {
                total: Math.max(0, stats.total),
                collected: Math.max(
                  0,
                  Math.min(
                    Math.max(0, stats.total),
                    stats.collected - (item.recolhidos || 0),
                  ),
                ),
              };

              setStoreProgress((prev) =>
                prev.filter(
                  (p) =>
                    !(
                      p.semana === item.semana &&
                      p.insignia === item.insignia &&
                      p.loja === item.loja &&
                      (p.numeroCabaz || "") === (item.numeroCabaz || "")
                    ),
                ),
              );
              setStats(optimisticStats);
              setProgress(
                optimisticStats.total > 0
                  ? Math.round((optimisticStats.collected / optimisticStats.total) * 100)
                  : 0,
              );

              Alert.alert(
                "Sucesso",
                "Lista eliminada com sucesso!",
                [
                  {
                    text: "OK",
                    onPress: async () => {
                      setIsHomeUpdating(true);
                      try {
                        if (currentWeekIndex !== -1 && weeks.length > 0) {
                          const weekStr = weeks[currentWeekIndex];

                          // Refresh store progress after user confirms success message.
                          const resStoreProgress = await apiFetch(
                            `/api/cabaz/progresso-lojas?semana=${encodeURIComponent(weekStr)}`,
                          );
                          const storeData = resStoreProgress.ok ? await resStoreProgress.json() : [];
                          const mergedStoreData = await getOfflineStoreProgress(weekStr, storeData);
                          const hiddenKeys = await getHiddenSubmittedStores(username, weekStr);
                          const visibleStoreData = await filterVisibleStoreProgress(
                            mergedStoreData,
                            hiddenKeys,
                            weekStr,
                          );
                          setStoreProgress(visibleStoreData);
                          await cacheStoreProgress(weekStr, storeData);

                          // Keep total from backend/cache and only force collected down
                          // after delete to avoid stale "1 recolhido" states.
                          const resStats = await apiFetch(
                            `/api/cabaz/progresso?semana=${encodeURIComponent(weekStr)}`,
                          );
                          let serverStats = {
                            total: Math.max(0, Number(stats.total || 0)),
                            collected: optimisticStats.collected,
                          };
                          const statsCacheKey = `home_stats_${username}_${weekStr}`;
                          if (resStats.ok) {
                            const data = await resStats.json();
                            const backendTotal = Math.max(0, Number(data.total || 0));
                            const backendCollected = Math.max(0, Number(data.collected || 0));
                            serverStats = {
                              total: backendTotal,
                              collected: Math.min(
                                backendTotal,
                                Math.min(backendCollected, optimisticStats.collected),
                              ),
                            };
                          } else {
                            const cachedStatsStr = await AsyncStorage.getItem(statsCacheKey);
                            if (cachedStatsStr) {
                              const cachedStats = JSON.parse(cachedStatsStr);
                              const cachedTotal = Math.max(0, Number(cachedStats.total || 0));
                              const cachedCollected = Math.max(0, Number(cachedStats.collected || 0));
                              serverStats = {
                                total: cachedTotal,
                                collected: Math.min(
                                  cachedTotal,
                                  Math.min(cachedCollected, optimisticStats.collected),
                                ),
                              };
                            }
                          }
                          await AsyncStorage.setItem(statsCacheKey, JSON.stringify(serverStats));
                          setStats(serverStats);
                          setProgress(
                            serverStats.total > 0
                              ? Math.round((serverStats.collected / serverStats.total) * 100)
                              : 0,
                          );

                          const dailyCacheKey = `home_daily_${username}_${weekStr}`;
                          const zeroDailyData = [
                            { x: "Seg", y: 0 },
                            { x: "Ter", y: 0 },
                            { x: "Qua", y: 0 },
                            { x: "Qui", y: 0 },
                            { x: "Sex", y: 0 },
                            { x: "Sab", y: 0 },
                            { x: "Dom", y: 0 },
                          ];

                          if (serverStats.collected === 0) {
                            setChartData(zeroDailyData);
                            await saveHomeCache(dailyCacheKey, zeroDailyData);
                          } else {
                            const resDaily = await apiFetch(
                              `/api/cabaz/progresso-diario?semana=${encodeURIComponent(weekStr)}`,
                            );
                            if (resDaily.ok) {
                              const dailyData = await resDaily.json();
                              const safeDailyData = Array.isArray(dailyData)
                                ? dailyData.map((d: any) => ({
                                    x: d?.x,
                                    y: Math.max(0, Number(d?.y || 0)),
                                  }))
                                : zeroDailyData;
                              setChartData(safeDailyData);
                              await saveHomeCache(dailyCacheKey, safeDailyData);
                            }
                          }
                        }
                      } catch (refreshErr) {
                        console.error("Post-delete refresh error:", refreshErr);
                      } finally {
                        setIsHomeUpdating(false);
                      }
                    },
                  },
                ],
                { cancelable: false },
              );
            } catch (e) {
              console.error("Delete progress card error:", e);
            }
          }
        }
      ]
    );
  };

  // Fallback chart data if empty
  const displayChartData =
    chartData.length > 0
      ? chartData
      : [
          { x: "Seg", y: 0 },
          { x: "Ter", y: 0 },
          { x: "Qua", y: 0 },
          { x: "Qui", y: 0 },
          { x: "Sex", y: 0 },
          { x: "Sab", y: 0 },
          { x: "Dom", y: 0 },
        ];

  const sortedStoreProgress = [...storeProgress].sort((a, b) => {
    // 1. In-progress items first, completed/submitted items below
    const aDone = Boolean(a.concluido || (a.total > 0 && a.recolhidos >= a.total));
    const bDone = Boolean(b.concluido || (b.total > 0 && b.recolhidos >= b.total));
    if (!aDone && bDone) return -1;
    if (aDone && !bDone) return 1;
    // 2. Most recent collection time
    return String(b.ultimaRecolha || "").localeCompare(String(a.ultimaRecolha || ""));
  });

  return (
    <SafeAreaView edges={["bottom"]} style={{ flex: 1, backgroundColor: COLORS.white }}>
      <View
        style={{
          backgroundColor: COLORS.primary,
          paddingTop: 10,
        }}
      >
        <View style={GLOBAL_STYLES.navbar}>

          <View style={[GLOBAL_STYLES.logoNavbarContainer, { flexDirection: "row", alignItems: "center" }]}>
            <Image
              source={require("@/assets/images/promo_scanner.png")}
              style={GLOBAL_STYLES.logoNavbar}
            />
            {IS_DEV_BUILD && (
              <View
                style={{
                  backgroundColor: "#e65100",
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 6,
                  marginLeft: 8,
                }}
              >
                <Text style={{ color: "#fff", fontSize: 10, fontWeight: "bold" }}>DEV</Text>
              </View>
            )}
          </View>

          <TouchableOpacity
            style={GLOBAL_STYLES.menuIcon}
            disabled={isHomeUpdating}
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
      <ScrollView
        style={{ backgroundColor: COLORS.white, flex: 1 }}
      >
        <View style={{ backgroundColor: COLORS.white, flex: 1 }}>
          <Text style={GLOBAL_STYLES.textWelcomeHome}>
            BEM VINDO{" "}
            {user?.username ? user.username.replace(/[._]/g, " ").trim().toUpperCase() : "UTILIZADOR"}
          </Text>
          <View style={GLOBAL_STYLES.containerWeek}>
            <View
              style={[
                GLOBAL_STYLES.labelWeek,
                {
                  width: "90%",
                  alignItems: "center",
                  alignSelf: "center",
                },
              ]}
            >
              {loading ||
              currentWeekIndex === -1 ||
              !weeks[currentWeekIndex] ? (
                <Animated.View style={{ transform: [{ rotate: spin }] }}>
                  <Ionicons name="sync" size={20} color="white" />
                </Animated.View>
              ) : (
                <Text style={GLOBAL_STYLES.labelTextWeek}>
                  Semana {weeks[currentWeekIndex]}
                </Text>
              )}
            </View>
          </View>
          <View style={GLOBAL_STYLES.card}>
            <View style={{ width: "100%", alignItems: "center" }}>
              <VictoryChart domainPadding={{ x: 20 }}>
                <VictoryAxis />
                <VictoryBar
                  data={displayChartData}
                  style={{
                    data: {
                      fill: COLORS.secondary,
                      width: 30,
                    },
                    labels: { fill: COLORS.gray },
                  }}
                  cornerRadius={{ top: 4 }}
                  labels={({ datum }: { datum: any }) => datum.y}
                />
              </VictoryChart>
            </View>
            <View style={GLOBAL_STYLES.divider} />
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-around",
                alignItems: "center",
                marginTop: 10,
              }}
            >
              <Text
                style={{
                  color: COLORS.primary,
                  fontWeight: "bold",
                  width: 80,
                  textAlign: "center",
                }}
              >
                Recolhidos
              </Text>
              <Text
                style={{
                  color: COLORS.primary,
                  fontWeight: "bold",
                  width: 80,
                  textAlign: "center",
                }}
              >
                Total
              </Text>
            </View>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-around",
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  color: COLORS.gray,
                  fontWeight: "bold",
                  width: 80,
                  textAlign: "center",
                }}
              >
                {stats.collected}
              </Text>
              <Text
                style={{
                  color: COLORS.gray,
                  fontWeight: "bold",
                  width: 80,
                  textAlign: "center",
                }}
              >
                {stats.total}
              </Text>
            </View>
          </View>
          {sortedStoreProgress.length > 0 && (
            <View style={{ marginTop: 22 }}>
              <Text
                style={{
                  color: COLORS.primary,
                  fontSize: 18,
                  fontWeight: "bold",
                  width: "90%",
                  alignSelf: "center",
                }}
              >
                LOJAS EM RECOLHA
              </Text>
              {sortedStoreProgress.map((item) => {
                const enabled = !isHomeUpdating;
                return (
                  <StoreProgressCard
                    key={`${item.semana}|${item.insignia}|${item.loja}|${item.numeroCabaz || ""}`}
                    progress={item}
                    enabled={enabled && !isHomeUpdating}
                    onPress={() => handleStoreProgressPress(item)}
                    onSubmit={() => handleStoreProgressSubmit(item)}
                    onDelete={() => handleStoreProgressDelete(item)}
                  />
                );
              })}
            </View>
          )}
          <View>
            <TouchableOpacity
              style={[
                GLOBAL_STYLES.button,
                { alignSelf: "center", marginTop: 30, marginBottom: 30 },
              ]}
              onPress={() => {
                if (isHomeUpdating) {
                  return;
                }
                handleSyncAndNavigate();
              }}
              disabled={isHomeUpdating}
            >
              <Text style={GLOBAL_STYLES.buttonText}>DESCARREGAR</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      {isHomeUpdating && !loading && (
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
              {updatingText}
            </Text>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}
