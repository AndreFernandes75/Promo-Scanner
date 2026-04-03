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
} from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";

export default function ListOfProducts() {
  const navigation = useNavigation();
  const products = [
    {
      name: "Frango",
      image: require("../../assets/images/products/chicken.jpeg"),
    },
    {
      name: "Morangos",
      image: require("../../assets/images/products/strawberry.jpeg"),
    },
    {
      name: "Cogumelos",
      image: require("../../assets/images/products/mushrooms.jpeg"),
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
          LISTA DE PRODUTOS
        </Text>
      </View>
      <FlatList
        data={products}
        keyExtractor={(item, index) => index.toString()}
        contentContainerStyle={{ padding: 16 }}
        renderItem={({ item }) => (
          <View style={GLOBAL_STYLES.card}>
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
          </View>
        )}
      />
      <TouchableOpacity
        style={[
          GLOBAL_STYLES.button,
          { alignSelf: "center", marginTop: 30, marginBottom: 30 },
        ]}
        onPress={() => {
          router.replace("/brandPage");
        }}
      >
        <Text style={GLOBAL_STYLES.buttonText}>SELECIONAR LOJA</Text>
      </TouchableOpacity>
    </View>
  );
}
