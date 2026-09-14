import "react-native-reanimated";
import { GLOBAL_STYLES, COLORS, FONT_SIZE } from "../../styles/styles";

import { Image, TextInput, Text, View, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import { router, useNavigation } from "expo-router";
import { NavigationProp } from "@react-navigation/native";
import { RootStackParamList } from "../../types/types";
import { forgotPassword } from "@/lib/services/authService";
import { saveToken } from "@/lib/storage/authService";

type ForgotPasswordScreenNavigationProp = NavigationProp<
  RootStackParamList,
  "screens/forgotPassword"
>;

export default function ForgotPassword() {
  const navigation = useNavigation<ForgotPasswordScreenNavigationProp>();
  const inputRef = useRef<TextInput>(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleForgot = async () => {
    if (loading) return;
    setLoading(true);
    setError("");
    inputRef.current?.blur();

    try {
      const token = await forgotPassword(email);

      if (token) {
        await saveToken(token);
        navigation.navigate("screens/newPassword");
      } else {
        setError("Email não registado");
      }
    } catch (err) {
      setError("Erro ao tentar recuperar password");
    } finally {
      setLoading(false);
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
              onChangeText={(text) => {
                setEmail(text);
                setError("");
              }}
            />
          </View>
        </View>

        <View style={{ height: 20, justifyContent: "center", marginTop: 10 }}>
          <Text style={{ color: "red", textAlign: "center" }}>
            {error || ""}
          </Text>
        </View>

        <TouchableOpacity
          style={[GLOBAL_STYLES.button, { marginTop: 70 }]}
          onPress={handleForgot}
          disabled={loading}
        >
          <Text style={GLOBAL_STYLES.buttonText}>  {loading ? "A ENVIAR ..." : "ENVIAR EMAIL"}</Text>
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
