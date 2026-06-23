import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { TouchableOpacity, View, Image, Text, FlatList } from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";
import { saveSelectedCabazType } from "../storage/selectionService";
import { userInfo } from "../services/userInfoService";

export default function BasketPage() {
  const navigation = useNavigation();
  const [allowedBaskets, setAllowedBaskets] = React.useState<any[]>([
    {
      name: "CABAZ SEMANAL",
      type: "semanal",
    },
  ]);

  React.useEffect(() => {
    const checkRole = async () => {
      const u = await userInfo();
      if (u) {
        const roleUpper = u.role ? u.role.toUpperCase() : "";
        if (roleUpper === "ADMIN" || roleUpper === "SHOPPERLIVRE") {
          setAllowedBaskets([
            {
              name: "CABAZ SEMANAL",
              type: "semanal",
            },
            {
              name: "SHOPPING LIVRE",
              type: "livre",
            },
          ]);
        }
      }
    };
    checkRole();
  }, []);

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
            onPress={() => router.replace("/(drawer)/home")}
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
      </SafeAreaView>

      <View style={GLOBAL_STYLES.viewTitleListOfProducts}>
        <Text style={GLOBAL_STYLES.textTitleListOfProducts}>
          SELECIONE O CABAZ
        </Text>
      </View>
      <FlatList
        data={allowedBaskets}
        keyExtractor={(item, index) => index.toString()}
        contentContainerStyle={{ padding: 16 }}
        renderItem={({ item }) => (
          <View style={GLOBAL_STYLES.card}>
            <TouchableOpacity
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
              }}
              onPress={async () => {
                await saveSelectedCabazType(item.type);
                router.replace("/brandPage");
              }}
            >
              <Text style={[GLOBAL_STYLES.textSelectStore, { marginLeft: 0 }]}>
                {item.name}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      />
    </View>
  );
}
