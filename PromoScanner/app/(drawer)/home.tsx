import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { TouchableOpacity, View, Image, Text } from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";

export default function Home() {
  const [week, setWeek] = useState(10);
  const prevWeek = () => setWeek((w) => Math.max(1, w - 1));
  const nextWeek = () => setWeek((w) => w + 1);
  const navigation = useNavigation();
  
  return (
    
    <View style={{ flex: 1, backgroundColor: COLORS.white }}>
      <SafeAreaView
        style={{ backgroundColor: COLORS.primary, flex: 0 }}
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
        <View style={{ backgroundColor: COLORS.white }}>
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
        </View>
      </SafeAreaView>
    </View>
  );
}
