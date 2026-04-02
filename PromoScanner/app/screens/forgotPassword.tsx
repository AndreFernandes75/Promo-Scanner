import "react-native-reanimated";
import { GLOBAL_STYLES, COLORS, FONT_SIZE } from "../../styles/styles";

import { Image, TextInput, Text, View, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import { useNavigation } from "expo-router";
import { NavigationProp } from "@react-navigation/native";
import { RootStackParamList } from "../../types/types";

type ForgotPasswordScreenNavigationProp = NavigationProp<
  RootStackParamList,
  "screens/forgotPassword"
>;

export default function ForgotPassword() {
  const navigation = useNavigation<ForgotPasswordScreenNavigationProp>();
  const inputRef = useRef<TextInput>(null);

  return (
    <View style={GLOBAL_STYLES.container}>
      <Image
        source={require("@/assets/images/background_login.jpg")}
        style={GLOBAL_STYLES.backgroundLoginPage}
      />
      <View>
        <Image
          source={require("@/assets/images/banner_login.jpg")}
          style={GLOBAL_STYLES.bannerLoginPage}
        />
      </View>

      <Image
        source={require("@/assets/images/pingo_doce_transparent.jpg")}
        style={{
          width: "70%",
          height: "10%",
          alignSelf: "center",
          transform: [{ rotate: "4deg" }],
        }}
      ></Image>
      <Image
        source={require("@/assets/images/promo_scanner.jpg")}
        style={{
          width: "47%",
          height: "4%",
          alignSelf: "center",
        }}
      ></Image>

      <View style={GLOBAL_STYLES.containerForm}>
        <Text
          style={[
            { fontSize: FONT_SIZE.xlarge },
            { color: COLORS.white },
            { fontWeight: "bold" },
            { marginBottom: 8 },
            { textAlign: "center" },
          ]}
        >
          Esqueceu a sua Palavra Passe?
        </Text>
        <Text
          style={[
            { fontSize: FONT_SIZE.medium },
            { color: COLORS.white },
            { marginBottom: 8 },
            { textAlign: "center" },
          ]}
        >
          Não se preocupe! Por favor insira um email já registado.
        </Text>
        <View style={{ width: "90%" }}>
          <Text style={[GLOBAL_STYLES.textForm, { marginBottom: 8 }]}>
            EMAIL
          </Text>
          <View style={GLOBAL_STYLES.backgroundFormTextInput}>
            <Ionicons
              name="mail"
              size={FONT_SIZE.large}
              color={COLORS.primary}
              style={{ marginRight: 8 }}
            />

            <TextInput
              placeholder="Digite o seu Email"
              placeholderTextColor={COLORS.gray}
              style={GLOBAL_STYLES.textInputForm}
            />
          </View>
        </View>

        <TouchableOpacity
          style={[GLOBAL_STYLES.button, {marginTop:70}]}
          onPress={() => {
            inputRef.current?.blur();
            navigation.navigate("login");
          }}
        >
          <Text style={GLOBAL_STYLES.buttonText}>ENVIAR EMAIL</Text>
        </TouchableOpacity>
      </View>
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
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
