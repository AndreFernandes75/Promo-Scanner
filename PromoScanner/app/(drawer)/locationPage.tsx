import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  TouchableOpacity,
  View,
  Image,
  Text,
  FlatList,
  TextInput,
} from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";

export default function BrandPage() {
  const navigation = useNavigation();
  const locations = [
    {
      name: "COLOMBO",
    },
    {
      name: "OVAR",
    },
    {
      name: "SANTARÉM",
    },
    {
      name: "LOURESSHOPPING",
    },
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
          />
        </View>
        <Ionicons
          name="filter"
          size={FONT_SIZE.xxxlarge}
          color={COLORS.primary}
          style={{ marginRight: 10, marginTop: 8 }}
        />
      </View>
      <FlatList
        data={locations}
        keyExtractor={(item, index) => index.toString()}
        contentContainerStyle={{ padding: 16 }}
        renderItem={({ item }) => (
          <View style={[GLOBAL_STYLES.card, { marginTop: 30 }]}>
            <TouchableOpacity
              onPress={() => {
                router.replace("/categoriesPage");
              }}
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
                {item.name}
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
    </View>
  );
}
