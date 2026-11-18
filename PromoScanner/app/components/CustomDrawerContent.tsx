import React, { useEffect, useState } from "react";
import { COLORS, GLOBAL_STYLES } from "@/styles/styles";
// @ts-ignore
import {
  DrawerContentScrollView,
  DrawerItem,
  DrawerContentComponentProps,
} from "@react-navigation/drawer";
import { router, usePathname } from "expo-router"; // 👈 Adicionado usePathname
import { Ionicons } from "@expo/vector-icons";
import { View, Text, Image } from "react-native";
import { userInfo } from "@/lib/services/userInfoService";
import { UserInfo } from "@/types/types";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { IS_DEV_BUILD, GIT_BRANCH } from "@/lib/config/config";

export default function CustomDrawerContent(props: DrawerContentComponentProps) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const pathname = usePathname(); // 👈 Deteta em que ecrã a app está neste momento

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const cachedUsername = await AsyncStorage.getItem("logged_in_username");
        if (cachedUsername) {
          setUser({ username: cachedUsername } as any);
        }
        const data = await userInfo();
        if (data && data.username) {
          setUser(data);
        }
      } catch (error) {
        console.error("Erro ao procurar info do utilizador", error);
      }
    };

    fetchUser();
  }, []);

  // Função utilitária para verificar se a rota está ativa
  const isActive = (route: string) => pathname === route;

  return (
    <View style={{ backgroundColor: COLORS.primary, flex: 1 }}>
      {/* Removemos as margens padrão do ScrollView para o cabeçalho ocupar o topo elegantemente */}
      <DrawerContentScrollView
        {...props}
        contentContainerStyle={{ paddingTop: 0 }} 
        style={{ backgroundColor: COLORS.primary }}
      >
        {/* Cabeçalho do Utilizador Melhorado */}
        <View
          style={{
            paddingHorizontal: 20,
            paddingTop: 60,
            paddingBottom: 25,
            backgroundColor: "rgba(255, 255, 255, 0.05)", // Dá um fundo ligeiramente contrastante ao header
            flexDirection: "row",
            alignItems: "center",
          }}
        >
          <View
            style={{
              width: 54,
              height: 54,
              borderRadius: 27,
              marginRight: 16,
              backgroundColor: "rgba(255, 255, 255, 0.15)",
              justifyContent: "center",
              alignItems: "center",
              borderWidth: 1,
              borderColor: "rgba(255, 255, 255, 0.2)",
            }}
          >
            <Ionicons name="person" size={28} color={COLORS.white} />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={{ color: "rgba(255, 255, 255, 0.6)", fontSize: 13, fontWeight: "500", marginBottom: 2 }}>
              Olá, bem-vindo
            </Text>
            <Text
              style={{ color: COLORS.white, fontSize: 18, fontWeight: "700" }}
              numberOfLines={1}
            >
              {user?.username ? user.username.replace(/[._]/g, " ") : "Utilizador"}
            </Text>
          </View>
        </View>

        {/* Itens do Menu Otimizados */}
        <View style={{ paddingHorizontal: 10, marginTop: 15 }}>
          
          <DrawerItem
            label="Página Inicial"
            labelStyle={{ fontSize: 15, fontWeight: "500", marginLeft: -10 }}
            icon={({ size, color }) => (
              <Ionicons name={isActive("/home") ? "home" : "home-outline"} size={22} color={color} />
            )}
            focused={isActive("/home")}
            activeTintColor={COLORS.white}
            inactiveTintColor="rgba(255, 255, 255, 0.75)"
            activeBackgroundColor="rgba(255, 255, 255, 0.15)"
            style={{ borderRadius: 8, marginVertical: 4 }}
            onPress={() => router.push("/home")}
          />

          <DrawerItem
            label="Cabazes"
            labelStyle={{ fontSize: 15, fontWeight: "500", marginLeft: -10 }}
            icon={({ size, color }) => (
              <Ionicons name={isActive("/basketPage") ? "basket" : "basket-outline"} size={22} color={color} />
            )}
            focused={isActive("/basketPage")}
            activeTintColor={COLORS.white}
            inactiveTintColor="rgba(255, 255, 255, 0.75)"
            activeBackgroundColor="rgba(255, 255, 255, 0.15)"
            style={{ borderRadius: 8, marginVertical: 4 }}
            onPress={() => router.push("/basketPage")}
          />

          <DrawerItem
            label="Perfil"
            labelStyle={{ fontSize: 15, fontWeight: "500", marginLeft: -10 }}
            icon={({ size, color }) => (
              <Ionicons name={isActive("/profilePage") ? "person" : "person-outline"} size={22} color={color} />
            )}
            focused={isActive("/profilePage")}
            activeTintColor={COLORS.white}
            inactiveTintColor="rgba(255, 255, 255, 0.75)"
            activeBackgroundColor="rgba(255, 255, 255, 0.15)"
            style={{ borderRadius: 8, marginVertical: 4 }}
            onPress={() => router.push("/profilePage")}
          />

        </View>
      </DrawerContentScrollView>

      {/* Secção de Terminar Sessão Separada e Limpa */}
      <View style={{ paddingHorizontal: 10, borderTopWidth: 1, borderTopColor: "rgba(255, 255, 255, 0.1)", paddingVertical: 10 }}>
        <DrawerItem
          label="Terminar Sessão"
          labelStyle={{ fontSize: 15, fontWeight: "500", marginLeft: -10 }}
          icon={() => (
            <Ionicons
              name="log-out-outline"
              size={22}
              color="rgba(255, 255, 255, 0.6)"
            />
          )}
          inactiveTintColor="rgba(255, 255, 255, 0.6)"
          style={{ borderRadius: 8 }}
          onPress={() => router.push("/login")}
        />
      </View>

      {/* Rodapé Powered By */}
      <View style={{ justifyContent: "flex-end", marginBottom: 24 }}>
        {IS_DEV_BUILD && (
          <View style={{ alignItems: "center", marginBottom: 12 }}>
            <View
              style={{
                backgroundColor: "rgba(230, 81, 0, 0.25)",
                borderWidth: 1,
                borderColor: "#ff9800",
                paddingHorizontal: 12,
                paddingVertical: 4,
                borderRadius: 12,
              }}
            >
              <Text style={{ color: "#ffb74d", fontSize: 11, fontWeight: "bold", textAlign: "center" }}>
                AMBIENTE DEV (159.173.143.87)
              </Text>
              <Text style={{ color: "rgba(255, 255, 255, 0.6)", fontSize: 10, textAlign: "center", marginTop: 2 }}>
                Branch: {GIT_BRANCH}
              </Text>
            </View>
          </View>
        )}
        <View style={GLOBAL_STYLES.poweredByView}>
          <Text style={[GLOBAL_STYLES.poweredByText, { opacity: 0.5, letterSpacing: 1 }]}>POWERED BY</Text>
          <Image
            source={require("@/assets/images/level_source.png")}
            style={[GLOBAL_STYLES.poweredByLogo, { tintColor: COLORS.white, opacity: 0.8 }]} // Opcional: força a imagem a ficar branca se for um PNG de silhueta
          />
        </View>
      </View>
    </View>
  );
}