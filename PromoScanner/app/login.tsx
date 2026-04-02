import "react-native-reanimated";
import { GLOBAL_STYLES, COLORS, FONT_SIZE } from "../styles/styles";
import { router } from "expo-router";
import { Image, TextInput, Text, View, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import { useNavigation } from "expo-router";
import { NavigationProp } from "@react-navigation/native";
import { RootStackParamList } from "../types/types";

type LoginScreenNavigationProp = NavigationProp<RootStackParamList, "login">;

export default function Login() {
  const [showPassword, setShowPassword] = useState(false);
  const navigation = useNavigation<LoginScreenNavigationProp>();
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
        <View style={{ width: "90%" }}>
          <Text style={[GLOBAL_STYLES.textForm, { marginBottom: 8 }]}>
            NOME
          </Text>
          <View style={GLOBAL_STYLES.backgroundFormTextInput}>
            <Ionicons
              name="person"
              size={FONT_SIZE.large}
              color={COLORS.primary}
              style={{ marginRight: 8 }}
            />

            <TextInput
              placeholder="Digite o seu Utilizador"
              placeholderTextColor={COLORS.gray}
              style={GLOBAL_STYLES.textInputForm}
            />
          </View>
        </View>
        <View style={{ width: "90%", marginTop: 20 }}>
          <Text style={[GLOBAL_STYLES.textForm, { marginBottom: 8 }]}>
            PALAVRA PASSE
          </Text>
          <View style={GLOBAL_STYLES.backgroundFormTextInput}>
            <Ionicons
              name="lock-closed"
              size={FONT_SIZE.large}
              color={COLORS.primary}
              style={{ marginRight: 8 }}
            />

            <TextInput
              placeholder="Digite a sua Palavra passe"
              placeholderTextColor={COLORS.gray}
              style={GLOBAL_STYLES.textInputForm}
              secureTextEntry={!showPassword}
            />

            <Ionicons
              name={showPassword ? "eye-off" : "eye"}
              size={20}
              color={COLORS.primary}
              onPress={() => setShowPassword(!showPassword)}
            />
          </View>
          <Text
            onPress={() => {
              inputRef.current?.blur();
              navigation.navigate("screens/forgotPassword");
            }}
            style={{
              color: COLORS.white,
              marginLeft: 10,
              marginTop: 5,
            }}
          >
            Esqueceu-se da sua palavra passe?
          </Text>
        </View>

        <TouchableOpacity
          style={[GLOBAL_STYLES.button , {marginTop:70}]}
          onPress={() => {
            inputRef.current?.blur();
            router.replace("/(drawer)/home");
          }}
        >
          <Text style={GLOBAL_STYLES.buttonText}>ENTRAR</Text>
        </TouchableOpacity>
        <View
          style={{
            width: "90%",
            flexDirection: "row",
            justifyContent: "flex-end",
          }}
        >
          <Text
            style={{
              color: COLORS.white,
              fontWeight: "bold",
              marginLeft: 10,
              marginTop: 5,
            }}
          >
            Sem conta?
          </Text>
          <Text
            onPress={() => {
              inputRef.current?.blur();
              navigation.navigate("screens/newUser");
            }}
            style={{
              color: COLORS.primary,
              fontWeight: "bold",
              marginLeft: 10,
              marginTop: 5,
            }}
          >
            Registrar
          </Text>
        </View>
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
