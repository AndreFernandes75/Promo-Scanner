import "react-native-reanimated";
import { GLOBAL_STYLES, COLORS, FONT_SIZE } from "../styles/styles";
import { router } from "expo-router";
import { Image, TextInput, Text, View, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import { useNavigation } from "expo-router";
import { NavigationProp } from "@react-navigation/native";
import { RootStackParamList } from "../types/types";
import { login } from "./services/authService";
import { getToken, saveToken } from "./storage/authService";

type LoginScreenNavigationProp = NavigationProp<RootStackParamList, "login">;

export default function Login() {
  const [showPassword, setShowPassword] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const navigation = useNavigation<LoginScreenNavigationProp>();
  const inputRef = useRef<TextInput>(null);

  const handleLogin = async () => {
    inputRef.current?.blur();

    const token = await login(username, password);

    if (token) {
      await saveToken(token);
      router.replace("/(drawer)/home");
    } else {
      setError("Credenciais inválidas");
    }
  };

  return (
    <View style={GLOBAL_STYLES.container}>
      <Image
        source={require("@/assets/images/background_login.png")}
        style={GLOBAL_STYLES.backgroundLoginPage}
      />
      <View>
        <Image
          source={require("@/assets/images/banner_login.png")}
          style={GLOBAL_STYLES.bannerLoginPage}
        />
      </View>

      <Image
        source={require("@/assets/images/pingo_doce_transparent.png")}
        style={{
          width: "70%",
          height: "10%",
          alignSelf: "center",
          transform: [{ rotate: "4deg" }],
        }}
      ></Image>
      <Image
        source={require("@/assets/images/promo_scanner.png")}
        style={{
          width: "47%",
          height: "4%",
          alignSelf: "center",
        }}
      ></Image>

      <View style={GLOBAL_STYLES.containerForm}>
        <View style={{ width: "90%" }}>
          <Text style={[GLOBAL_STYLES.textForm, { marginBottom: 8 }]}>
            NOME OU EMAIL
          </Text>
          <View
            style={[
              GLOBAL_STYLES.backgroundFormTextInput,
              error && { borderColor: "red", borderWidth: 2 },
            ]}
          >
            <Ionicons
              name="person"
              size={FONT_SIZE.large}
              color={COLORS.primary}
              style={{ marginRight: 8 }}
            />

            <TextInput
              placeholder="Digite o seu Utilizador ou Email"
              placeholderTextColor={COLORS.gray}
              style={GLOBAL_STYLES.textInputForm}
              value={username}
              onChangeText={(text) => {
                setUsername(text);
                setError("");
              }}
            />
          </View>
        </View>
        <View style={{ width: "90%", marginTop: 20 }}>
          <Text style={[GLOBAL_STYLES.textForm, { marginBottom: 8 }]}>
            PALAVRA PASSE
          </Text>
          <View
            style={[
              GLOBAL_STYLES.backgroundFormTextInput,
              error && { borderColor: "red", borderWidth: 2 },
            ]}
          >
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
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                setError("");
              }}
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

        <View style={{ height: 20, justifyContent: "center", marginTop: 10 }}>
          <Text style={{ color: "red", textAlign: "center" }}>
            {error || ""}
          </Text>
        </View>

        <TouchableOpacity
          style={[GLOBAL_STYLES.button, { marginTop: 60 }]}
          onPress={handleLogin}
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
            source={require("@/assets/images/level_source.png")}
            style={GLOBAL_STYLES.poweredByLogo}
          ></Image>
        </View>
      </View>
    </View>
  );
}
