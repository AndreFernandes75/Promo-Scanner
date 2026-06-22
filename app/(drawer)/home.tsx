import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useState, useEffect, useCallback } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { TouchableOpacity, View, Image, Text, ScrollView, Alert } from "react-native";
import { DrawerActions, useNavigation, useFocusEffect } from "@react-navigation/native";
// @ts-ignore
import { VictoryBar, VictoryChart, VictoryAxis } from "victory-native";
import { router } from "expo-router";
import { apiFetch } from "../services/api";
import { userInfo } from "../services/userInfoService";
import { getSelectedWeek, saveSelectedWeek } from "../storage/selectionService";
import { syncPendingCollections, getPendingCollections, syncPendingShoppingLivre } from "../storage/offlineService";
import AsyncStorage from "@react-native-async-storage/async-storage";

export default function Home() {
  const [weeks, setWeeks] = useState<string[]>([]);
  const [currentWeekIndex, setCurrentWeekIndex] = useState(-1);
  const [user, setUser] = useState<any>(null);
  const [progress, setProgress] = useState(0);
  const [stats, setStats] = useState({ total: 0, collected: 0 });
  const [chartData, setChartData] = useState<{ x: string; y: number }[]>([]);
  const navigation = useNavigation();

  // Load initial data
  useEffect(() => {
    const initData = async () => {
      // Load user info
      const u = await userInfo();
      if (u) setUser(u);

      // Load weeks from backend
      try {
        const res = await apiFetch("/api/cabaz/semanas");
        if (res.ok) {
          const weeksData: string[] = await res.json();
          setWeeks(weeksData);
          if (weeksData.length > 0) {
            const saved = await getSelectedWeek();
            let idx = weeksData.indexOf(saved || "");
            if (idx === -1) {
              idx = weeksData.length - 1;
              await saveSelectedWeek(weeksData[idx]);
            }
            setCurrentWeekIndex(idx);
          }
        }
      } catch (e) {
        console.error("Error loading weeks:", e);
      }
    };
    initData();
  }, []);

  const adjustStatsWithPending = async (baseStats: { total: number, collected: number }, weekStr: string) => {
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
        progress: progressVal
      };
    } catch (e) {
      console.log("Error adjusting stats:", e);
      return {
        stats: baseStats,
        progress: baseStats.total > 0 ? Math.round((baseStats.collected / baseStats.total) * 100) : 0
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

        const cacheKey = `home_stats_${weekStr}`;
        const dailyCacheKey = `home_daily_${weekStr}`;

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

          // Use the cached stats directly because they are already offline-adjusted and kept in sync
          setStats(localStats);
          const progressVal = localStats.total > 0 ? Math.round((localStats.collected / localStats.total) * 100) : 0;
          setProgress(progressVal);
          if (localChart.length > 0) {
            setChartData(localChart);
          }
        } catch (e) {
          console.log("Error loading cached home stats:", e);
        }

        // 2. Fetch fresh stats from network in the background
        try {
          const resStats = await apiFetch(`/api/cabaz/progresso?semana=${encodeURIComponent(weekStr)}`);
          if (resStats.ok) {
            const data = await resStats.json();
            
            // Adjust server stats with pending items before caching/displaying to avoid reverts
            const adjusted = await adjustStatsWithPending({ total: data.total, collected: data.collected }, weekStr);
            await AsyncStorage.setItem(cacheKey, JSON.stringify(adjusted.stats));
            
            setStats(adjusted.stats);
            setProgress(adjusted.progress);
          }

          const resDaily = await apiFetch(`/api/cabaz/progresso-diario?semana=${encodeURIComponent(weekStr)}`);
          if (resDaily.ok) {
            const dailyData = await resDaily.json();
            await AsyncStorage.setItem(dailyCacheKey, JSON.stringify(dailyData));
            setChartData(dailyData);
          }
        } catch (e) {
          console.log("Error fetching fresh home stats (offline?):", e);
        }
      };

      const runSilentSync = async () => {
        try {
          const syncRes = await syncPendingCollections();
          if (syncRes.success && syncRes.count && syncRes.count > 0) {
            console.log(`Auto-synchronized ${syncRes.count} pending items in the background.`);
            await fetchStats();
          }
          const syncLivreRes = await syncPendingShoppingLivre();
          if (syncLivreRes.success && syncLivreRes.count && syncLivreRes.count > 0) {
            console.log(`Auto-synchronized ${syncLivreRes.count} pending Shopping Livre items.`);
          }
        } catch (e) {
          console.log("Background sync error:", e);
        }
      };

      fetchStats();
      runSilentSync();
    }, [currentWeekIndex, weeks])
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

  const handleSyncAndNavigate = async () => {
    try {
      const res = await syncPendingCollections();
      const resLivre = await syncPendingShoppingLivre();
      
      const totalSynced = (res.count || 0) + (resLivre.count || 0);
      if (res.success && resLivre.success) {
        if (totalSynced > 0) {
          Alert.alert("Sincronização", `Upload concluído! ${totalSynced} itens sincronizados.`);
        }
        
        // Refresh stats
        if (currentWeekIndex !== -1 && weeks.length > 0) {
          const weekStr = weeks[currentWeekIndex];
          const resStats = await apiFetch(`/api/cabaz/progresso?semana=${encodeURIComponent(weekStr)}`);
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
        Alert.alert("Sincronização", `Não foi possível sincronizar: ${errMsg}. Redirecionando para cabazes offline.`);
      }
    } catch (e) {
      console.error(e);
    }
    router.replace("/basketPage");
  };

  // Fallback chart data if empty
  const displayChartData = chartData.length > 0 ? chartData : [
    { x: "Seg", y: 0 },
    { x: "Ter", y: 0 },
    { x: "Qua", y: 0 },
    { x: "Qui", y: 0 },
    { x: "Sex", y: 0 },
    { x: "Sab", y: 0 },
    { x: "Dom", y: 0 },
  ];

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
            onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
          >
            <Ionicons
              name="menu"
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
      <ScrollView
        style={{ backgroundColor: COLORS.white, marginBottom: 20, flex: 1 }}
      >
        <View style={{ backgroundColor: COLORS.white, flex: 1 }}>
          <Text style={GLOBAL_STYLES.textWelcomeHome}>
            BEM VINDO {user?.username ? user.username.toUpperCase() : "UTILIZADOR"}
          </Text>
          <View style={GLOBAL_STYLES.containerWeek}>
            <TouchableOpacity
              style={GLOBAL_STYLES.buttonWeek}
              onPress={prevWeek}
            >
              <Ionicons
                name="chevron-back"
                size={FONT_SIZE.medium}
                color={COLORS.white}
              />
            </TouchableOpacity>
            <View style={GLOBAL_STYLES.labelWeek}>
              <Text style={GLOBAL_STYLES.labelTextWeek}>
                {weeks[currentWeekIndex] ? `Semana ${weeks[currentWeekIndex]}` : "CARREGANDO..."}
              </Text>
            </View>

            <TouchableOpacity
              style={GLOBAL_STYLES.buttonChangeWeek}
              onPress={nextWeek}
            >
              <Ionicons
                name="chevron-forward"
                size={FONT_SIZE.medium}
                color={COLORS.white}
              />
            </TouchableOpacity>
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
          <View style={GLOBAL_STYLES.card}>
            <View style={{ padding: 8 }}>
              <Text
                style={{
                  color: COLORS.gray,
                  fontSize: FONT_SIZE.large,
                  fontWeight: "bold",
                }}
              >
                Progresso
              </Text>
              <Text
                style={{
                  color: COLORS.darkPrimary,
                  fontSize: FONT_SIZE.medium,
                  fontWeight: "bold",
                  marginTop: 6,
                }}
              >
                {progress >= 100
                  ? "Recolha concluída - Todos os artigos recolhidos!"
                  : `${Math.max(0, 100 - progress)}% para completar - Continue o bom trabalho.`}
              </Text>
              <View
                style={{
                  height: 30,
                  backgroundColor: "#e0e0e0",
                  borderRadius: 6,
                  overflow: "hidden",
                  marginTop: 16,
                }}
              >
                <View
                  style={[
                    GLOBAL_STYLES.progressBar,
                    { width: `${Math.min(Math.max(progress, 0), 100)}%` },
                    progress >= 100 && { backgroundColor: COLORS.primary }
                  ]}
                />
              </View>
            </View>
          </View>
          <View>
            <TouchableOpacity
              style={[
                GLOBAL_STYLES.button,
                { alignSelf: "center", marginTop: 30, marginBottom: 30 },
              ]}
              onPress={handleSyncAndNavigate}
            >
              <Text style={GLOBAL_STYLES.buttonText}>DESCARREGAR</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
