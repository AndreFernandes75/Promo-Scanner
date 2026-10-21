import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { TouchableOpacity, View, Image, Text } from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";
import {
  saveSelectedCategory,
  saveSelectedCategoryFilter,
} from "@/lib/storage/selectionService";

export default function ScanOptions() {
  const navigation = useNavigation();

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
      <View
        style={{
          marginTop: 20,
          width: "100%",
          alignItems: "center",
          padding: 20,
        }}
      >
        <TouchableOpacity
          style={[GLOBAL_STYLES.button, { marginTop: 70 }]}
          onPress={async () => {
            await saveSelectedCategoryFilter(null);
            await saveSelectedCategory(null);
            router.replace("/(drawer)/categoriesPage");
          }}
        >
          <Text style={GLOBAL_STYLES.buttonText}>ESTRUTURA MERCADOLÓGICA</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[GLOBAL_STYLES.button, { marginTop: 70 }]}
          onPress={async () => {
            await saveSelectedCategoryFilter(null);
            await saveSelectedCategory(null);
            router.replace("/(drawer)/listOfProducts");
          }}
        >
          <Text style={GLOBAL_STYLES.buttonText}>LISTA DE PRODUTOS</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[GLOBAL_STYLES.button, { marginTop: 70 }]}
          onPress={() => {
            router.replace("/scanProduct");
          }}
        >
          <Text style={GLOBAL_STYLES.buttonText}>SCAN</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}
