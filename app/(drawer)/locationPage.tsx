import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useState, useEffect } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  TouchableOpacity,
  View,
  Image,
  Text,
  FlatList,
  TextInput,
  ActivityIndicator,
} from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";
import { apiFetch } from "../services/api";
import { getSelectedWeek, getSelectedInsignia, saveSelectedLoja, getSelectedCabazType } from "../storage/selectionService";

export default function LocationPage() {
  const navigation = useNavigation();
  const [lojas, setLojas] = useState<string[]>([]);
  const [filteredLojas, setFilteredLojas] = useState<string[]>([]);
  const [searchText, setSearchText] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchLojas = async () => {
      try {
        const week = await getSelectedWeek();
        const insignia = await getSelectedInsignia();
        if (week) {
          const res = await apiFetch(`/api/cabaz/lojas-insignias?semana=${encodeURIComponent(week)}`);
          if (res.ok) {
            const data: any[] = await res.json();
            const filtered = data
              .filter(item => item.insignia === insignia)
              .map(item => item.loja);
            const uniqueLojas = Array.from(new Set(filtered));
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
    fetchLojas();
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
    await saveSelectedLoja(loja);
    const cabazType = await getSelectedCabazType();
    if (cabazType === "livre") {
      router.replace("/(drawer)/listOfProducts");
    } else {
      router.replace("/(drawer)/scanOptions");
    }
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
              source={require("@/assets/images/promo_scanner.jpg")}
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
      </SafeAreaView>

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
              width: "72%",
              marginLeft: 10,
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
        <Ionicons
          name="filter"
          size={FONT_SIZE.xxxlarge}
          color={COLORS.primary}
          style={{ marginRight: 10, marginTop: 8 }}
        />
      </View>

      {loading ? (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredLojas}
          keyExtractor={(item, index) => index.toString()}
          contentContainerStyle={{ padding: 16 }}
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
                  name="location"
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
        />
      )}
    </View>
  );
}
