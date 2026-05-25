import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { TouchableOpacity, View, Image, Text, FlatList } from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";

export default function BrandPage() {
  const navigation = useNavigation();
  const stores = [
    {
      name: "CONTINENTE",
      image: require("../../assets/images/stores/continente.png"),
    },
    {
      name: "AUCHAN",
      image: require("../../assets/images/stores/auchan.jpeg"),
    },
    {
      name: "ALDI",
      image: require("../../assets/images/stores/aldi.jpeg"),
    },
    {
      name: "LIDL",
      image: require("../../assets/images/stores/lidl.jpeg"),
    },
    {
      name: "MERCADONA",
      image: require("../../assets/images/stores/mercadona.jpeg"),
    },
    {
      name: "INTERMACHÉ",
      image: require("../../assets/images/stores/intermache.png"),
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
          SELECIONE A MARCA
        </Text>
      </View>
      <FlatList
        data={stores}
        keyExtractor={(item, index) => index.toString()}
        contentContainerStyle={{ padding: 16 }}
        renderItem={({ item }) => (
          <View style={GLOBAL_STYLES.card}>
            <TouchableOpacity
              style={{ flexDirection: "row", alignItems: "center" }}
              onPress={() => {
                router.replace("/locationPage");
              }}
            >
              <Image
                source={item.image}
                style={GLOBAL_STYLES.imageSelectStore}
              />
              <Text style={GLOBAL_STYLES.textSelectStore}>{item.name}</Text>
            </TouchableOpacity>
          </View>
        )}
      />
    </View>
  );
}
