import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { TouchableOpacity, View, Image, Text, FlatList } from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router, useLocalSearchParams } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";

export default function ListOfProducts() {
  const [completedItems, setCompletedItems] = useState<string[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const { completed } = useLocalSearchParams();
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

  const saveCompletedItems = async (items: string[]) => {
    try {
      await AsyncStorage.setItem("completedItems", JSON.stringify(items));
    } catch (e) {
      console.log("Error saving", e);
    }
  };
  const loadCompletedItems = async () => {
    try {
      const data = await AsyncStorage.getItem("completedItems");
      if (data) {
        setCompletedItems(JSON.parse(data));
      }
    } catch (e) {
      console.log("Error loading", e);
    } finally {
      setIsLoaded(true);
    }
  };

  useEffect(() => {
    loadCompletedItems();
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    if (typeof completed === "string") {
      setCompletedItems((prev) => {
        if (prev.includes(completed)) return prev;

        const updated = [...prev, completed];
        saveCompletedItems(updated);
        return updated;
      });
    }
  }, [completed]);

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
          <TouchableOpacity
            style={GLOBAL_STYLES.card2}
            onPress={() => {
              router.replace(`/formScan?name=${encodeURIComponent(item.name)}`);
            }}
          >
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
