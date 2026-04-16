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
        saveCompletedItems(updated); // persist here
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
            style={GLOBAL_STYLES.card}
            onPress={() => {
              router.replace(`/formScan?name=${encodeURIComponent(item.name)}`);
            }}
          >
            <View>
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
              {completedItems.includes(item.name) && (
                <>
                  <View
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      backgroundColor: "rgba(0,0,0,0.4)",
                      borderRadius: 16,
                      height: 210,
                    }}
                  />
                  <View
                    style={{
                      position: "absolute",
                      top: "50%",
                      left: "50%",
                      transform: [{ translateX: -35 }, { translateY: -40 }],
                    }}
                  >
                    <Ionicons
                      name="checkmark-circle"
                      size={72}
                      color={COLORS.secondary}
                    />
                  </View>
                </>
              )}
            </View>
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
