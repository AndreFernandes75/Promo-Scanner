import React, { useEffect, useState } from "react";
import { getToken } from "../storage/authService";
import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import {
  DrawerContentScrollView,
  DrawerItem,
  DrawerContentComponentProps,
} from "@react-navigation/drawer";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { View, Text, Image } from "react-native";
import { login } from "../services/authService";
import { userInfo } from "../services/userInfoService";

export default function CustomDrawerContent(
  props: DrawerContentComponentProps,
) {
  type UserInfo = {
    username: string;
    email: string;
  };
  const [user, setUser] = useState<UserInfo | null>(null);

  useEffect(() => {
    const fetchUser = async () => {
      const token = await getToken();
      const data = await userInfo(token);
      setUser(data);
    };

    fetchUser();
  }, []);

  return (
    <View style={{ backgroundColor: COLORS.primary, flex: 1 }}>
      <DrawerContentScrollView
        {...props}
        style={{ backgroundColor: COLORS.primary }}
      >
        <View
          style={{ flexDirection: "row", alignItems: "center", margin: 10 }}
        >
          <View
            style={{
              width: 50,
              height: 50,
              borderRadius: 25,
              marginRight: 15,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <Ionicons name="person-circle" size={50} color={COLORS.white} />
          </View>

          <View style={{ flexDirection: "column" }}>
            <Text style={{ color: COLORS.white, fontSize: 18 }}>
              {user?.username ?? "Not Found"}
            </Text>
          </View>
        </View>
        <View>
          <View
            style={{
              borderBottomWidth: 1,
              borderBottomColor: COLORS.white,
              marginVertical: 5,
            }}
          />
          <DrawerItem
            label={() => (
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Ionicons
                  name="person"
                  size={22}
                  color={COLORS.white}
                  style={{ marginRight: 10 }}
                />
                <Text style={{ color: COLORS.white, fontSize: 16 }}>
                  Perfil
                </Text>
              </View>
            )}
            onPress={() => {
              router.push(`/home`);
            }}
            style={{ marginTop: 20 }}
          />

          <DrawerItem
            label={() => (
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Ionicons
                  name="home"
                  size={22}
                  color={COLORS.white}
                  style={{ marginRight: 10 }}
                />
                <Text style={{ color: COLORS.white, fontSize: 16 }}>
                  Página Inicial
                </Text>
              </View>
            )}
            onPress={() => {
              router.push(`/home`);
            }}
            style={{ marginTop: 10 }}
          />

          <DrawerItem
            label={() => (
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Ionicons
                  name="basket"
                  size={26}
                  color={COLORS.white}
                  style={{ marginRight: 10 }}
                />
                <Text style={{ color: COLORS.white, fontSize: 16 }}>
                  Cabazes
                </Text>
              </View>
            )}
            onPress={() => {
              router.push(`/basketPage`);
            }}
            style={{ marginTop: 10 }}
          />
        </View>
      </DrawerContentScrollView>
      <View style={{ paddingLeft: 30, }}>
        <DrawerItem
          label={() => (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                marginBottom: 30,
              }}
            >
              <Ionicons
                name="log-out-outline"
                size={26}
                color={COLORS.white}
                style={{ marginRight: 10 }}
              />
              <Text style={{ color: COLORS.white, fontSize: 16 }}>
                Terminar Sessão
              </Text>
            </View>
          )}
          onPress={() => {
            router.push(`/login`);
          }}
        />
      </View>
      <View style={{ justifyContent: "flex-end", marginBottom: 20 }}>
        <View style={GLOBAL_STYLES.poweredByView}>
          <Text style={GLOBAL_STYLES.poweredByText}>POWERED BY</Text>
          <Image
            source={require("@/assets/images/level_source.jpg")}
            style={GLOBAL_STYLES.poweredByLogo}
          ></Image>
        </View>
      </View>
    </View>
  );
}
