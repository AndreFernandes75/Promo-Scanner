import "react-native-reanimated";
import { GLOBAL_STYLES, COLORS, FONT_SIZE } from "../../styles/styles";

import { Image, TextInput, Text, View, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import { router, useNavigation } from "expo-router";
import { NavigationProp } from "@react-navigation/native";
import { RootStackParamList } from "../../types/types";
import { resetPassword } from "@/lib/services/authService";
import { saveToken } from "@/lib/storage/authService";

type ForgotPasswordScreenNavigationProp = NavigationProp<
  RootStackParamList,
  "screens/forgotPassword"
>;

export default function NewPassword() {
  const navigation = useNavigation<ForgotPasswordScreenNavigationProp>();
  const [showPassword, setShowPassword] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");

  const handleNewPassword = async () => {
    inputRef.current?.blur();

    const token = await resetPassword(email, code, newPassword);

    if (token) {
      await saveToken(token);
      router.replace("/login");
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
        <Text
          style={[
            { fontSize: FONT_SIZE.large },
            { color: COLORS.white, fontWeight: "bold" },
            { marginBottom: 30 },
            { textAlign: "center" },
          ]}
        >
          Digite o código recebido no email e digite uma nova palavra passe
        </Text>
        <View style={{ width: "90%" }}>
          <Text style={[GLOBAL_STYLES.textForm, { marginBottom: 8 }]}>
            CÓDIGO RECEBIDO
          </Text>
          <View
            style={[
              GLOBAL_STYLES.backgroundFormTextInput,
              error && { borderColor: "red", borderWidth: 2 },
            ]}
          >
            <Ionicons
              name="archive"
              size={FONT_SIZE.large}
              color={COLORS.primary}
              style={{ marginRight: 8 }}
            />

            <TextInput
              placeholder="Digite o código Recebido"
              placeholderTextColor={COLORS.gray}
              style={GLOBAL_STYLES.textInputForm}
              value={code}
              onChangeText={(text) => {
                setCode(text);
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
              error && { borderColor: "red", borderWidth: 2 },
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
              placeholder="Digite uma nova Palavra passe"
              placeholderTextColor={COLORS.gray}
              style={GLOBAL_STYLES.textInputForm}
              secureTextEntry={!showPassword}
              value={newPassword}
              onChangeText={(text) => {
                setNewPassword(text);
                setError("");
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

        <View style={{ height: 20, justifyContent: "center", marginTop: 10 }}>
          <Text style={{ color: "red", textAlign: "center" }}>
            {error || ""}
          </Text>
        </View>

        <TouchableOpacity
          style={[GLOBAL_STYLES.button, { marginTop: 20 }]}
          onPress={handleNewPassword}
        >
          <Text style={GLOBAL_STYLES.buttonText}>REGISTRAR PALAVRA PASSE</Text>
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
            Já te lembras da Palavra Passe?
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
