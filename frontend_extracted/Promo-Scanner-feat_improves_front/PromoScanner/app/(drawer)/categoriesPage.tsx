import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { TouchableOpacity, View, Image, Text, FlatList } from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";

export default function CategoriesPage() {
  const navigation = useNavigation();
  const categories = [
    {
      name: "Vinhos",
      image: require("../../assets/images/categories/wines.jpg"),
    },
    {
      name: "Padaria",
      image: require("../../assets/images/categories/bakery.jpg"),
    },
    {
      name: "Carnes",
      image: require("../../assets/images/categories/meat.jpg"),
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
          SELECIONE UMA CATEGORIA
        </Text>
      </View>
      <FlatList
        data={categories}
        keyExtractor={(item, index) => index.toString()}
        contentContainerStyle={{ padding: 16 }}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={GLOBAL_STYLES.card}
            onPress={() => {
              router.replace("/listOfProducts");
            }}
          >
            <Image
              source={item.image}
              style={{
                width: "100%",
                height: 150,
                marginBottom: 10,
                borderTopLeftRadius: 16,
                borderTopRightRadius: 16,
              }}
            />
            <Text
              style={{
                color: COLORS.black,
                textAlign: "center",
                fontSize: FONT_SIZE.xlarge,
              }}
            >
              {item.name}
            </Text>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}
