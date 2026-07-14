import "react-native-reanimated";
import { GLOBAL_STYLES, COLORS, FONT_SIZE } from "../../styles/styles";

import { Image, TextInput, Text, View, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import { router } from "expo-router";
import { NavigationProp } from "@react-navigation/native";
import { RootStackParamList } from "../../types/types";
import { register } from "@/lib/services/authService";

type NewUserScreenNavigationProp = NavigationProp<
  RootStackParamList,
  "screens/newUser"
>;

export default function NewUser() {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [errorPass, setErrorPass] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const inputRef = useRef<TextInput>(null);

  const handleRegister = async () => {
    inputRef.current?.blur();

    setError("");
    setErrorPass("");

    if (!username || !password || !confirmPassword || !email) {
      setError("Preencha todos os campos");
      return;
    }

    if (password !== confirmPassword) {
      setErrorPass("As palavras-passe não coincidem");
      return;
    }

    const success = await register(email, username, password);

    if (success) {
      setError("Registo feito com sucesso!");
      router.replace("/login");
    } else {
      setError("Erro ao registar utilizador");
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
          width: "60%",
          height: "7%",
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

      <View
        style={{
          alignItems: "center",
          marginLeft: 20,
          marginRight: 20,
        }}
      >
        <Text
          style={[
            { fontSize: FONT_SIZE.xlarge },
            { color: COLORS.white },
            { fontWeight: "bold" },
            { textAlign: "center", marginBottom: 10 },
          ]}
        >
          Crie um novo utilizador
        </Text>
        <View style={{ width: "90%" }}>
          <Text style={[GLOBAL_STYLES.textForm, { marginBottom: 8 }]}>
            NOME
          </Text>
          <View
            style={[
              GLOBAL_STYLES.backgroundFormTextInput,
              error && { borderColor: "red" },
            ]}
          >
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
              value={username}
              onChangeText={(text) => {
                setUsername(text);
                setError("");
              }}
            />
          </View>
        </View>
        <View style={{ width: "90%", marginTop: 10 }}>
          <Text style={[GLOBAL_STYLES.textForm, { marginBottom: 8 }]}>
            EMAIL
          </Text>
          <View
            style={[
              GLOBAL_STYLES.backgroundFormTextInput,
              error && { borderColor: "red" },
            ]}
          >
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
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                setError("");
              }}
            />
          </View>
        </View>
        <View style={{ width: "90%", marginTop: 10 }}>
          <Text style={[GLOBAL_STYLES.textForm, { marginBottom: 8 }]}>
            PALAVRA PASSE
          </Text>
          <View
            style={[
              GLOBAL_STYLES.backgroundFormTextInput,
              error && { borderColor: "red" },
              errorPass && { borderColor: "red" },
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
                setErrorPass("");
              }}
            />

            <Ionicons
              name={showPassword ? "eye" : "eye-off"}
              size={20}
              color={COLORS.primary}
              onPress={() => setShowPassword(!showPassword)}
            />
          </View>
        </View>
        <View style={{ width: "90%", marginTop: 10 }}>
          <Text style={[GLOBAL_STYLES.textForm, { marginBottom: 8 }]}>
            CONFIRMAR PALAVRA PASSE
          </Text>
          <View
            style={[
              GLOBAL_STYLES.backgroundFormTextInput,
              error && { borderColor: "red" },
              errorPass && { borderColor: "red" },
            ]}
          >
            <Ionicons
              name="lock-closed"
              size={FONT_SIZE.large}
              color={COLORS.primary}
              style={{ marginRight: 8 }}
            />

            <TextInput
              placeholder="Confirme a sua Palavra passe"
              placeholderTextColor={COLORS.gray}
              style={GLOBAL_STYLES.textInputForm}
              secureTextEntry={!showConfirm}
              value={confirmPassword}
              onChangeText={(text) => {
                setConfirmPassword(text);
                setError("");
                setErrorPass("");
              }}
            />

            <Ionicons
              name={showConfirm ? "eye" : "eye-off"}
              size={20}
              color={COLORS.primary}
              onPress={() => setShowConfirm(!showConfirm)}
            />
          </View>
          {error ? (
            <Text style={{ color: "red", marginTop: 5, alignSelf: "center" }}>
              {error}
            </Text>
          ) : null}
          {errorPass ? (
            <Text style={{ color: "red", marginTop: 5, alignSelf: "center" }}>
              {errorPass}
            </Text>
          ) : null}
        </View>

        <TouchableOpacity
          style={[GLOBAL_STYLES.button, { marginTop: 20 }]}
          onPress={handleRegister}
        >
          <Text style={GLOBAL_STYLES.buttonText}>REGISTRAR</Text>
        </TouchableOpacity>
        <View
          style={{
            width: "90%",
            flexDirection: "row",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              color: COLORS.white,
              marginLeft: 10,
              marginTop: 10,
            }}
          >
            Já tem uma conta?
          </Text>
          <Text
            onPress={() => {
              inputRef.current?.blur();
              router.replace("/login");
            }}
            style={{
              color: COLORS.primary,
              fontWeight: "bold",
              marginLeft: 10,
              marginTop: 10,
            }}
          >
            Iniciar Sessão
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
