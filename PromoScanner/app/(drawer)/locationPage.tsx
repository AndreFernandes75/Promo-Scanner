import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useState, useEffect } from "react";
import { useSafeAreaInsets, SafeAreaView } from "react-native-safe-area-context";
import {
  TouchableOpacity,
  View,
  Image,
  Text,
  FlatList,
  TextInput,
  ActivityIndicator,
  Modal,
  Alert,
} from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";
import * as Location from "expo-location";
import { apiFetch } from "@/lib/services/api";
import { logGpsAction, resetCollectionSessionGps } from "@/lib/services/gpsService";

import { getCachedProducts, cacheProducts, mergePendingWithProducts, saveOfflineDictionary } from "@/lib/storage/offlineService";

import { getSelectedWeek, getSelectedInsignia, saveSelectedLoja, getSelectedCabazType, getSelectedBasketId, removeHiddenSubmittedStore, getUsername } from "@/lib/storage/selectionService";
import { hasActiveStoreProgress } from "@/lib/storage/offlineService";
import AsyncStorage from "@react-native-async-storage/async-storage";

export default function LocationPage() {
  const navigation = useNavigation();
  const [lojas, setLojas] = useState<string[]>([]);
  const [filteredLojas, setFilteredLojas] = useState<string[]>([]);
  const [searchText, setSearchText] = useState("");
  const [loading, setLoading] = useState(true);

  // Nova Loja state
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedInsignia, setSelectedInsignia] = useState("");
  const [lojaName, setLojaName] = useState("");
  const [gpsLoading, setGpsLoading] = useState(false);
  const [allInsignias, setAllInsignias] = useState<string[]>([]);
  const [showInsigniaDropdown, setShowInsigniaDropdown] = useState(false);



  useEffect(() => {
    const fetchLojas = async () => {
      try {
        const week = await getSelectedWeek();
        const insignia = await getSelectedInsignia();
        if (week) {
          let data: any[] = [];
          try {
            const res = await apiFetch(`/api/cabaz/lojas-insignias?semana=${encodeURIComponent(week)}`, { timeout: 3000, retries: 1 });
            if (res.ok) {
              data = await res.json();
              if (Array.isArray(data) && data.length > 0) {
                await AsyncStorage.setItem(`cached_lojas_insignias_${week}`, JSON.stringify(data));
              }
            }
          } catch (e) {
            console.warn("Offline: failed to fetch lojas-insignias", e);
          }

          if (!data || data.length === 0) {
            try {
              const cachedStr = await AsyncStorage.getItem(`cached_lojas_insignias_${week}`);
              if (cachedStr) {
                data = JSON.parse(cachedStr);
              }
            } catch (e) {}
          }

          if (data && data.length > 0) {
            const filtered = data
              .filter(item => item.insignia === insignia)
              .map(item => item.loja);
            const uniqueLojas = Array.from(new Set(filtered)).sort((a, b) => {
              if (a === "Online") return -1;
              if (b === "Online") return 1;
              return a.localeCompare(b, "pt", { sensitivity: "base" });
            });
            setLojas(uniqueLojas);
            setFilteredLojas(uniqueLojas);
          }
        }
      } catch (e) {
        console.error("Error loading lojas:", e);
      } finally {
        setLoading(false);
      }
    };
    
    const fetchInsignias = async () => {
      try {
        const res = await apiFetch("/api/cabaz/insignias-todas");
        if (res.ok) {
          const data = await res.json();
          setAllInsignias(data);
        }
      } catch (e) {
        console.error("Error fetching insignias:", e);
      }
    };

    fetchLojas();
    fetchInsignias();
  }, []);

  const handleSearch = (text: string) => {
    setSearchText(text);
    if (text.trim() === "") {
      setFilteredLojas(lojas);
    } else {
      const filtered = lojas.filter(loja =>
        loja.toLowerCase().includes(text.toLowerCase())
      );
      setFilteredLojas(filtered);
    }
  };

  const handleLojaSelect = async (loja: string) => {
    setLoading(true);
    logGpsAction("DESCARREGAR").catch(() => {});
    resetCollectionSessionGps().catch(() => {});
    await saveSelectedLoja(loja);
    
    // Clear from hidden list so it becomes visible on home screen again
    const week = await getSelectedWeek();
    const insignia = await getSelectedInsignia();
    const basketId = await getSelectedBasketId();
    const cabazType = await getSelectedCabazType();
    
    if (week) {
      const username = await getUsername();
      const storeKey = `${week}|${insignia}|${loja}|${basketId || ""}`;
      const broadStoreKey = `${week}|${insignia}|${loja}`;
      await removeHiddenSubmittedStore(username, week, storeKey);
      await removeHiddenSubmittedStore(username, week, broadStoreKey);
    }

    // --- PRE-FETCH CABAZ FOR OFFLINE USE ---
    if (cabazType !== "livre" && week && insignia && loja) {
      try {
        let articles = await getCachedProducts(week, insignia, loja, basketId || "");
        if (!articles) {
          const res = await apiFetch(
            `/api/cabaz/search?semana=${encodeURIComponent(week)}&insignia=${encodeURIComponent(insignia)}&loja=${encodeURIComponent(loja)}&numeroCabaz=${encodeURIComponent(basketId || "")}&size=3000`,
            { timeout: 25000, retries: 1 }
          );
          if (res?.ok) {
            const data = await res.json();
            const rawArticles = data.content || [];
            articles = await mergePendingWithProducts(rawArticles, week, insignia, loja, basketId || "");
            await cacheProducts(week, insignia, loja, articles, basketId || "");
          }
        }
        try {
          const hasDict = await AsyncStorage.getItem("offline_ean_dict_map");
          if (!hasDict) {
            const dictRes = await apiFetch("/api/cabaz/offline-dictionary", { timeout: 15000, retries: 1 });
            if (dictRes?.ok) {
              const dictData = await dictRes.json();
              await saveOfflineDictionary(dictData);
            }
          }
        } catch (e) {
          console.log("Could not fetch offline dictionary in locationPage", e);
        }
      } catch (e) {
        console.log("Could not pre-fetch cabaz in locationPage", e);
      }
    }
    
    setLoading(false);

    if (cabazType === "livre") {
      router.replace("/(drawer)/listOfProducts");
    } else {
      router.replace("/(drawer)/scanOptions");
    }
  };

  const handleGPSLocation = async () => {
    setGpsLoading(true);
    try {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permissão negada", "É necessária a permissão de localização para identificar a loja.");
        return;
      }

      let location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude, longitude } = location.coords;

      // Reverse geocode via Nominatim
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`,
        {
          headers: {
            "User-Agent": "PromoScannerApp/1.0",
          },
        }
      );
      if (response.ok) {
        const data = await response.json();
        const address = data.address;
        const city = address.city || address.town || address.village || address.suburb || address.county || "Loja GPS";
        setLojaName(city);
      } else {
        setLojaName(`Loja Lat: ${latitude.toFixed(4)}, Lon: ${longitude.toFixed(4)}`);
      }
    } catch (e) {
      console.error("Error getting location:", e);
      Alert.alert("Erro GPS", "Não foi possível obter a sua localização GPS.");
    } finally {
      setGpsLoading(false);
    }
  };

  const handleSubmitNewStore = async () => {
    if (!selectedInsignia || !lojaName.trim()) {
      Alert.alert("Aviso", "Por favor, selecione a insígnia e introduza o local da loja.");
      return;
    }

    try {
      setLoading(true);
      const week = await getSelectedWeek();
      if (!week) return;

      const body = {
        semana: week,
        insignia: selectedInsignia,
        loja: lojaName.trim(),
      };

      const res = await apiFetch("/api/cabaz/lojas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        Alert.alert("Sucesso", "Nova loja registada com sucesso!");
        setModalVisible(false);
        await saveSelectedLoja(lojaName.trim());
        
        // Clear from hidden list so it becomes visible on home screen again
        const basketId = await getSelectedBasketId();
        const username = await getUsername();
        const storeKey = `${week}|${selectedInsignia}|${lojaName.trim()}|${basketId || ""}`;
        await removeHiddenSubmittedStore(username, week, storeKey);

        const cabazType = await getSelectedCabazType();
        if (cabazType === "livre") {
          router.replace("/(drawer)/listOfProducts");
        } else {
          router.replace("/(drawer)/scanOptions");
        }
      } else {
        Alert.alert("Erro", "Erro ao registar a nova loja no servidor.");
      }
    } catch (e) {
      console.error("Error registering store:", e);
      Alert.alert("Erro", "Erro de rede ao registar a loja.");
    } finally {
      setLoading(false);
    }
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
            onPress={() => router.replace("/(drawer)/brandPage")}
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
            style={{ width: 50, justifyContent: "center", alignItems: "flex-end" }}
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
          SELECIONE A LOJA
        </Text>
      </View>
      <View style={GLOBAL_STYLES.viewBackgroundSearch}>
        <View
          style={[
            GLOBAL_STYLES.backgroundFormTextInput,
            {
              marginTop: 10,
              width: "90%",
              height: 45,
              borderColor: COLORS.primary,
            },
          ]}
        >
          <Ionicons
            name="search"
            size={FONT_SIZE.large}
            color={COLORS.primary}
            style={{ marginRight: 8 }}
          />

          <TextInput
            placeholder="Procure o local"
            placeholderTextColor={COLORS.gray}
            style={GLOBAL_STYLES.textInputForm}
            value={searchText}
            onChangeText={handleSearch}
          />
        </View>
      </View>

      {loading ? (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <>
          <FlatList
            data={filteredLojas}
            keyExtractor={(item, index) => index.toString()}
            contentContainerStyle={{ padding: 16 }}
            style={{ flex: 1 }}
            renderItem={({ item }) => (
            <View style={[GLOBAL_STYLES.card, { marginTop: 30 }]}>
              <TouchableOpacity
                onPress={() => handleLojaSelect(item)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-around",
                }}
              >
                <Ionicons
                  name={item === "Online" ? "globe-outline" : "location"}
                  size={FONT_SIZE.xxlarge}
                  color={COLORS.primary}
                  style={{ marginTop: 15, marginLeft: 15 }}
                />
                <Text
                  style={[
                    GLOBAL_STYLES.textSelectStore,
                    { flex: 1, marginLeft: 0 },
                  ]}
                >
                  {item}
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={FONT_SIZE.xxlarge}
                  color={COLORS.primary}
                  style={{ marginTop: 15, marginRight: 15 }}
                />
              </TouchableOpacity>
            </View>
          )}
          ListFooterComponent={() => (
            <View
              style={[
                GLOBAL_STYLES.button,
                {
                  marginTop: 30,
                  marginBottom: 20,
                  height: 66,
                  alignSelf: "center",
                  justifyContent: "center",
                },
              ]}
            > 
              <TouchableOpacity
                onPress={async () => {
                  const insignia = await getSelectedInsignia();
                  setSelectedInsignia(insignia || "");
                  setLojaName("");
                  setModalVisible(true);
                }}
                style={{
                  width: "100%",
                  height: "100%",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={[
                    GLOBAL_STYLES.buttonText,
                    { textAlign: "center", fontSize: FONT_SIZE.large },
                  ]}
                >
                  Adicionar Nova Loja
                </Text>
              </TouchableOpacity>
            </View>
          )}
        />
        </>
      )}

      {/* Register New Store Modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", alignItems: "center" }}>
          <View style={{ backgroundColor: COLORS.white, width: "90%", borderRadius: 16, padding: 24, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 5 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <Text style={{ fontSize: 20, fontWeight: "bold", color: COLORS.primary }}>Registar Nova Loja</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color={COLORS.gray} />
              </TouchableOpacity>
            </View>

            {/* Insignia Selection */}
            <Text style={{ fontSize: 14, fontWeight: "bold", color: COLORS.gray, marginBottom: 8 }}>Insígnia</Text>
            <TouchableOpacity
              style={{
                borderWidth: 1,
                borderColor: COLORS.primary,
                borderRadius: 8,
                padding: 12,
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 16,
              }}
              onPress={() => setShowInsigniaDropdown(!showInsigniaDropdown)}
            >
              <Text style={{ fontSize: 16, color: COLORS.primary }}>
                {selectedInsignia || "Selecione uma Insígnia"}
              </Text>
              <Ionicons name={showInsigniaDropdown ? "chevron-up" : "chevron-down"} size={20} color={COLORS.primary} />
            </TouchableOpacity>

            {/* Dropdown list */}
            {showInsigniaDropdown && (
              <View style={{ maxHeight: 150, borderWidth: 1, borderColor: COLORS.gray, borderRadius: 8, marginBottom: 16, overflow: "hidden" }}>
                <FlatList
                  data={allInsignias}
                  keyExtractor={(item) => item}
                  renderItem={({ item }) => (
                    <TouchableOpacity
                      style={{ padding: 12, borderBottomWidth: 1, borderBottomColor: COLORS.gray, backgroundColor: item === selectedInsignia ? COLORS.primary + "10" : COLORS.white }}
                      onPress={() => {
                        setSelectedInsignia(item);
                        setShowInsigniaDropdown(false);
                      }}
                    >
                      <Text style={{ fontSize: 16, color: COLORS.black }}>{item}</Text>
                    </TouchableOpacity>
                  )}
                  nestedScrollEnabled={true}
                />
              </View>
            )}

            {/* Loja Input with GPS Button */}
            <Text style={{ fontSize: 14, fontWeight: "bold", color: COLORS.gray, marginBottom: 8 }}>Localização da Loja</Text>
            <View style={{ flexDirection: "row", marginBottom: 24 }}>
              <TextInput
                placeholder="Ex: Alverca, Alenquer, etc."
                placeholderTextColor={COLORS.gray}
                value={lojaName}
                onChangeText={setLojaName}
                style={{
                  flex: 1,
                  borderWidth: 1,
                  borderColor: COLORS.primary,
                  borderRadius: 8,
                  padding: 12,
                  fontSize: 16,
                  marginRight: 8,
                }}
              />
              <TouchableOpacity
                onPress={handleGPSLocation}
                disabled={gpsLoading}
                style={{
                  backgroundColor: COLORS.primary,
                  justifyContent: "center",
                  alignItems: "center",
                  borderRadius: 8,
                  paddingHorizontal: 16,
                }}
              >
                {gpsLoading ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <Ionicons name="navigate" size={20} color={COLORS.white} />
                )}
              </TouchableOpacity>
            </View>

            {/* Submit and Cancel Buttons */}
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <TouchableOpacity
                onPress={() => setModalVisible(false)}
                style={{
                  flex: 1,
                  borderWidth: 1,
                  borderColor: COLORS.primary,
                  borderRadius: 8,
                  paddingVertical: 12,
                  alignItems: "center",
                  marginRight: 8,
                }}
              >
                <Text style={{ color: COLORS.primary, fontWeight: "bold", fontSize: 16 }}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleSubmitNewStore}
                style={{
                  flex: 1,
                  backgroundColor: COLORS.primary,
                  borderRadius: 8,
                  paddingVertical: 12,
                  alignItems: "center",
                  marginLeft: 8,
                }}
              >
                <Text style={{ color: COLORS.white, fontWeight: "bold", fontSize: 16 }}>Submeter</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
