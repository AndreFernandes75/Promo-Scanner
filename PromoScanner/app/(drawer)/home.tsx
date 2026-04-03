import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { TouchableOpacity, View, Image, Text, ScrollView } from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { VictoryBar, VictoryChart, VictoryAxis } from "victory-native";
import { router } from "expo-router";

export default function Home() {
  const [week, setWeek] = useState(10);
  const prevWeek = () => setWeek((w) => Math.max(1, w - 1));
  const nextWeek = () => setWeek((w) => w + 1);
  const navigation = useNavigation();
  const progress = 70;

  const data = [
    { x: "Seg", y: 8 },
    { x: "Ter", y: 9 },
    { x: "Qua", y: 1 },
    { x: "Qui", y: 9 },
    { x: "Sex", y: 3 },
    { x: "Sab", y: 5 },
    { x: "Dom", y: 2 },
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
      <ScrollView
        style={{ backgroundColor: COLORS.white, marginBottom: 20, flex: 1 }}
      >
        <View style={{ backgroundColor: COLORS.white, flex: 1 }}>
          <Text style={GLOBAL_STYLES.textWelcomeHome}>
            BEM VINDO UTILIZADOR
          </Text>
          <View style={GLOBAL_STYLES.containerWeek}>
            <TouchableOpacity
              style={GLOBAL_STYLES.buttonWeek}
              onPress={prevWeek}
            >
              <Ionicons
                name="chevron-back"
                size={FONT_SIZE.medium}
                color={COLORS.white}
              />
            </TouchableOpacity>
            <View style={GLOBAL_STYLES.labelWeek}>
              <Text style={GLOBAL_STYLES.labelTextWeek}>SEMANA {week}</Text>
            </View>

            <TouchableOpacity
              style={GLOBAL_STYLES.buttonChangeWeek}
              onPress={nextWeek}
            >
              <Ionicons
                name="chevron-forward"
                size={FONT_SIZE.medium}
                color={COLORS.white}
              />
            </TouchableOpacity>
          </View>
          <View style={GLOBAL_STYLES.card}>
            <View style={{ width: "100%", alignItems: "center" }}>
              <VictoryChart domainPadding={{ x: 20 }}>
                <VictoryAxis />
                <VictoryBar
                  data={data}
                  style={{
                    data: {
                      fill: COLORS.secondary,
                      width: 30,
                    },
                    labels: { fill: COLORS.gray },
                  }}
                  cornerRadius={{ top: 4 }}
                  labels={({ datum }) => datum.y}
                />
              </VictoryChart>
            </View>
            <View style={GLOBAL_STYLES.divider} />
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-around",
                alignItems: "center",
                marginTop: 10,
              }}
            >
              <Text
                style={{
                  color: COLORS.primary,
                  fontWeight: "bold",
                  width: 60,
                  textAlign: "center",
                }}
              >
                Semanal
              </Text>
              <Text
                style={{
                  color: COLORS.primary,
                  fontWeight: "bold",
                  width: 60,
                  textAlign: "center",
                }}
              >
                Anual
              </Text>
            </View>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-around",
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  color: COLORS.gray,
                  fontWeight: "bold",
                  width: 60,
                  textAlign: "center",
                }}
              >
                1512
              </Text>
              <Text
                style={{
                  color: COLORS.gray,
                  fontWeight: "bold",
                  width: 60,
                  textAlign: "center",
                }}
              >
                8562
              </Text>
            </View>
          </View>
          <View style={GLOBAL_STYLES.card}>
            <View style={{ padding: 8 }}>
              <Text
                style={{
                  color: COLORS.gray,
                  fontSize: FONT_SIZE.large,
                  fontWeight: "bold",
                }}
              >
                Progresso
              </Text>
              <Text
                style={{
                  color: COLORS.darkPrimary,
                  fontSize: FONT_SIZE.medium,
                  fontWeight: "bold",
                  marginTop: 6,
                }}
              >
                70% para completar
              </Text>
              <View
                style={{
                  height: 30,
                  backgroundColor: "#e0e0e0",
                  borderRadius: 6,
                  overflow: "hidden",
                  marginTop: 16,
                }}
              >
                <View
                  style={[GLOBAL_STYLES.progressBar, { width: `${progress}%` }]}
                />
              </View>
            </View>
          </View>
          <View>
            <TouchableOpacity
              style={[
                GLOBAL_STYLES.button,
                { alignSelf: "center", marginTop: 30, marginBottom: 30 },
              ]}
              onPress={() => {
                router.replace("/listOfProducts");
              }}
            >
              <Text style={GLOBAL_STYLES.buttonText}>DESCARREGAR</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
