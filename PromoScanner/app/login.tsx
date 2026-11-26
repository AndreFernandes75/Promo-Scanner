import "react-native-reanimated";
import { GLOBAL_STYLES, COLORS, FONT_SIZE } from "../styles/styles";
import { router } from "expo-router";
import { Image, TextInput, Text, View, TouchableOpacity, ScrollView, Platform, Dimensions, SafeAreaView, Animated, Easing } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRef, useState, useEffect } from "react";
import { useNavigation } from "expo-router";
import { NavigationProp } from "@react-navigation/native";
import { RootStackParamList } from "../types/types";
import { login } from "@/lib/services/authService";
import { getToken, saveToken, saveCredentials } from "@/lib/storage/authService";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { logGpsAction, requestGpsPermission } from "@/lib/services/gpsService";
import { userInfo } from "@/lib/services/userInfoService";
import { IS_DEV_BUILD } from "@/lib/config/config";

type LoginScreenNavigationProp = NavigationProp<RootStackParamList, "login">;

export default function Login() {
  const [showPassword, setShowPassword] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigation = useNavigation<LoginScreenNavigationProp>();
  const inputRef = useRef<TextInput>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const spinValue = useRef(new Animated.Value(0)).current;
  const spin = spinValue.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const startSpin = () => {
    spinValue.setValue(0);

    Animated.loop(
      Animated.timing(spinValue, {
        toValue: 1,
        duration: 1000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    ).start();
  };

  useEffect(() => {
    if (loading) {
      startSpin();
    } else {
      stopSpin();
    }
  }, [loading]);

  const stopSpin = () => {
    spinValue.stopAnimation();
  };

  const handlePasswordFocus = () => {
    scrollViewRef.current?.scrollToEnd({ animated: true });
  };

  const handleLogin = async () => {
    if (loading) return;

    try {
      setLoading(true);
      setError("");

      inputRef.current?.blur();

      const token = await login(username, password);

      if (token) {
        await saveToken(token);
        await saveCredentials(username, password);
        await AsyncStorage.setItem("logged_in_username", username);
        try {
          await userInfo();
        } catch (uErr) {
          console.log("Pre-fetch user info error (ignored):", uErr);
        }
        try {
          await requestGpsPermission();
          await logGpsAction("LOGIN");
        } catch (gpsErr) {
          console.log("GPS login error (ignored):", gpsErr);
        }
        router.replace("/(drawer)/home");
      } else {
        setError("Credenciais inválidas");
      }
    } catch (e) {
      setError("Erro ao fazer login");
    } finally {
      setLoading(false);
    }
  };

  const screenHeight = Dimensions.get("window").height;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.primary }}>
      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        bounces={false}
        automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
      >
        <View style={[GLOBAL_STYLES.container, { minHeight: screenHeight }]}>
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
              height: 80,
              alignSelf: "center",
              transform: [{ rotate: "4deg" }],
              marginTop: 10,
            }}
          />
          <Image
            source={require("@/assets/images/promo_scanner.png")}
            style={{
              width: "46%",
              height: 34,
              alignSelf: "center",
              marginTop: 5,
            }}
          />
          {IS_DEV_BUILD && (
            <View
              style={{
                alignSelf: "center",
                backgroundColor: "#e65100",
                paddingHorizontal: 10,
                paddingVertical: 3,
                borderRadius: 12,
                marginTop: 6,
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#fff", fontSize: 11, fontWeight: "700", letterSpacing: 0.5 }}>
                [DEV] 159.173.143.87
              </Text>
            </View>
          )}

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
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  textContentType="username"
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
                  ref={inputRef}
                  placeholder="Digite a sua Palavra passe"
                  placeholderTextColor={COLORS.gray}
                  style={[
                    GLOBAL_STYLES.textInputForm,
                    { color: COLORS.black || "#000" },
                  ]}
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={(text) => {
                    setPassword(text);
                    setError("");
                  }}
                  onFocus={handlePasswordFocus}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="password"
                  textContentType="password"
                />

                <Ionicons
                  name={showPassword ? "eye" : "eye-off"}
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
              style={[
                GLOBAL_STYLES.button,
                { marginTop: 60, opacity: loading ? 0.7 : 1 },
              ]}
              onPress={handleLogin}
              disabled={loading}
            >
              {loading ? (
                <Animated.View style={{ transform: [{ rotate: spin }] }}>
                  <Ionicons name="sync" size={20} color="white" />
                </Animated.View>
              ) : (
                <Text style={GLOBAL_STYLES.buttonText}>ENTRAR</Text>
              )}
            </TouchableOpacity>
          </View>
          <View style={{ flex: 1, justifyContent: "flex-end", paddingBottom: 20 }}>
            <View style={GLOBAL_STYLES.poweredByView}>
              <Text style={GLOBAL_STYLES.poweredByText}>POWERED BY</Text>
              <Image
                source={require("@/assets/images/level_source.png")}
                style={GLOBAL_STYLES.poweredByLogo}
              ></Image>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}