import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  TouchableOpacity,
  View,
  Image,
  Text,
  ActivityIndicator,
  Alert,
  ScrollView,
} from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";
import { apiFetch } from "@/lib/services/api";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  saveSelectedCategory,
  saveSelectedCategoryFilter,
  getSelectedWeek,
  getSelectedInsignia,
  getSelectedLoja,
  getSelectedBasketId,
  getSelectedCabazType,
} from "@/lib/storage/selectionService";
import {
  cacheProducts,
  mergePendingWithProducts,
  saveOfflineDictionary,
} from "@/lib/storage/offlineService";

export default function ScanOptions() {
  const navigation = useNavigation();
  const [updating, setUpdating] = useState(false);

  const handleUpdateCabaz = async () => {
    if (updating) return;
    setUpdating(true);
    try {
      const [week, insignia, loja, basketId, cabazType] = await Promise.all([
        getSelectedWeek(),
        getSelectedInsignia(),
        getSelectedLoja(),
        getSelectedBasketId(),
        getSelectedCabazType(),
      ]);

      if (!week || !insignia || !loja) {
        Alert.alert("Aviso", "Por favor selecione primeiro a semana, insígnia e loja.");
        return;
      }

      if (cabazType === "livre") {
        const res = await apiFetch("/api/shopping-livre");
        if (res.ok) {
          const remoteCollections = await res.json();
          await AsyncStorage.setItem("shopping_livre_collections", JSON.stringify(remoteCollections));
          Alert.alert("Sucesso", `Shopping Livre atualizado com sucesso!\n\n${remoteCollections.length} artigos carregados.`);
        } else {
          throw new Error("Erro ao descarregar Shopping Livre");
        }
      } else {
        const res = await apiFetch(
          `/api/cabaz/search?semana=${encodeURIComponent(week)}&insignia=${encodeURIComponent(insignia)}&loja=${encodeURIComponent(loja)}&numeroCabaz=${encodeURIComponent(basketId || "")}&size=3000`,
          { timeout: 30000, retries: 2 }
        );

        if (res?.ok) {
          const data = await res.json();
          const rawArticles = data.content || [];
          const articles = await mergePendingWithProducts(rawArticles, week, insignia, loja, basketId || "");
          await cacheProducts(week, insignia, loja, articles, basketId || "");

          try {
            const dictRes = await apiFetch("/api/cabaz/offline-dictionary", { timeout: 15000, retries: 1 });
            if (dictRes?.ok) {
              const dictData = await dictRes.json();
              await saveOfflineDictionary(dictData);
            }
          } catch (e) {
            console.log("Dictionary fetch warning during update:", e);
          }

          Alert.alert(
            "Sucesso",
            `Cabaz atualizado com sucesso!\n\nForam descarregados ${rawArticles.length} artigos para esta loja.`
          );
        } else {
          throw new Error(`Resposta do servidor: HTTP ${res?.status || "indisponível"}`);
        }
      }
    } catch (e: any) {
      console.error("Erro ao atualizar cabaz:", e);
      Alert.alert(
        "Erro ao Atualizar",
        `Não foi possível descarregar os artigos: ${e?.message || "Erro de ligação"}.\n\nVerifique a sua ligação à internet.`
      );
    } finally {
      setUpdating(false);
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
            onPress={() => router.replace("/(drawer)/locationPage")}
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
      </View>

      <View style={GLOBAL_STYLES.viewTitleListOfProducts}>
        <Text style={GLOBAL_STYLES.textTitleListOfProducts}>
          SELECIONE A OPÇÃO DE SCAN
        </Text>
      </View>
      <ScrollView
        contentContainerStyle={{
          alignItems: "center",
          paddingVertical: 20,
          paddingHorizontal: 20,
        }}
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity
          style={[GLOBAL_STYLES.button, { marginTop: 30 }]}
          disabled={updating}
          onPress={async () => {
            await saveSelectedCategoryFilter(null);
            await saveSelectedCategory(null);
            router.replace("/(drawer)/categoriesPage");
          }}
        >
          <Text style={GLOBAL_STYLES.buttonText}>ESTRUTURA MERCADOLÓGICA</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[GLOBAL_STYLES.button, { marginTop: 30 }]}
          disabled={updating}
          onPress={async () => {
            await saveSelectedCategoryFilter(null);
            await saveSelectedCategory(null);
            router.replace("/(drawer)/listOfProducts");
          }}
        >
          <Text style={GLOBAL_STYLES.buttonText}>LISTA DE PRODUTOS</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[GLOBAL_STYLES.button, { marginTop: 30 }]}
          disabled={updating}
          onPress={() => {
            router.replace("/scanProduct");
          }}
        >
          <Text style={GLOBAL_STYLES.buttonText}>SCAN</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={{
            marginTop: 35,
            width: "90%",
            minHeight: 70,
            backgroundColor: "#3A601A",
            borderRadius: 12,
            borderWidth: 1.5,
            borderColor: "#4E7B24",
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 16,
            paddingVertical: 12,
            shadowColor: "#000",
            shadowOffset: { width: 0, height: 3 },
            shadowOpacity: 0.2,
            shadowRadius: 5,
            elevation: 4,
            opacity: updating ? 0.85 : 1,
          }}
          activeOpacity={0.85}
          disabled={updating}
          onPress={handleUpdateCabaz}
        >
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: "rgba(255, 255, 255, 0.16)",
              justifyContent: "center",
              alignItems: "center",
              marginRight: 14,
            }}
          >
            {updating ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <Ionicons
                name="cloud-download-outline"
                size={24}
                color={COLORS.white}
              />
            )}
          </View>

          <View style={{ flex: 1, justifyContent: "center" }}>
            <Text
              style={{
                color: COLORS.white,
                fontSize: 16,
                fontWeight: "bold",
                letterSpacing: 0.5,
              }}
            >
              {updating ? "A ATUALIZAR CABAZ..." : "ATUALIZAR CABAZ"}
            </Text>
            <Text
              style={{
                color: "rgba(255, 255, 255, 0.85)",
                fontSize: 12,
                fontWeight: "500",
                marginTop: 2,
              }}
            >
              {updating
                ? "A transferir dados do servidor..."
                : "Descarregar artigos e preços da loja"}
            </Text>
          </View>

          <Ionicons
            name={updating ? "hourglass-outline" : "chevron-forward"}
            size={22}
            color="rgba(255, 255, 255, 0.65)"
          />
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}
