import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { useSafeAreaInsets, SafeAreaView } from "react-native-safe-area-context";
import {
  TouchableOpacity,
  View,
  Image,
  Text,
  TextInput,
  ScrollView,
} from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";
import { useSearchParams } from "expo-router/build/hooks";
import { getToken } from "@/lib/storage/authService";
import { userInfo } from "@/lib/services/userInfoService";
import { UserInfo } from "@/types/types";
import AsyncStorage from "@react-native-async-storage/async-storage";

export default function ProfilePage() {
  const navigation = useNavigation();
  const params = useSearchParams();
  const name = params.get("name");

  const [user, setUser] = useState<UserInfo | null>(null);

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const cached = await AsyncStorage.getItem("logged_in_username");
        if (cached) {
          setUser({ username: cached } as any);
        }
        const data = await userInfo();
        if (data && data.username) {
          setUser(data);
        }
      } catch (e) {}
    };

    fetchUser();
  }, []);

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
      </View>
      <View style={{ flex: 1 }}>
        <View style={GLOBAL_STYLES.viewTitleListOfProducts}>
          <Text style={GLOBAL_STYLES.textTitleListOfProducts}>PERFIL</Text>
        </View>

        <ScrollView
          style={{ padding: 20, width: "95%", marginLeft: 10, flex: 1 }}
          contentContainerStyle={{ flexGrow: 1 }}
        >
          <View style={{ flex: 1, justifyContent: "space-between" }}>
            <View>
              <View style={{ alignItems: "center" }}>
                <View
                  style={{
                    width: 100,
                    height: 100,
                    borderRadius: 25,
                    marginTop: 10,
                    justifyContent: "center",
                    alignItems: "center",
                  }}
                >
                  <Ionicons
                    name="person-circle"
                    size={100}
                    color={COLORS.gray}
                    style={{ alignSelf: "center" }}
                  />
                </View>
              </View>
              <Text
                style={{
                  color: COLORS.black,
                  fontSize: FONT_SIZE.large,
                  marginTop: 40,
                  marginBottom: 10,
                }}
              >
                NOME DE UTILIZADOR
              </Text>
              <View style={GLOBAL_STYLES.backgroundFormTextInput}>
                <TextInput
                  value={user?.username ?? ""}
                  onChangeText={(text) =>
                    setUser((prev) =>
                      prev
                        ? { ...prev, username: text }
                        : ({ username: text } as UserInfo),
                    )
                  }
                  style={GLOBAL_STYLES.textInputForm}
                />
              </View>

              <Text
                style={{
                  color: COLORS.black,
                  fontSize: FONT_SIZE.large,
                  marginTop: 20,
                  marginBottom: 10,
                }}
              >
                Email
              </Text>
              <View style={GLOBAL_STYLES.backgroundFormTextInput}>
                <TextInput
                  value={user?.email ?? ""}
                  onChangeText={(text) =>
                    setUser((prev) =>
                      prev
                        ? { ...prev, email: text }
                        : ({ email: text } as UserInfo),
                    )
                  }
                  style={GLOBAL_STYLES.textInputForm}
                />
              </View>
            </View>
            <TouchableOpacity
              style={[GLOBAL_STYLES.button, { width: "100%", top: 0 }]}
              onPress={() => {}}
            >
              <Text style={GLOBAL_STYLES.buttonText}>GUARDAR</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
