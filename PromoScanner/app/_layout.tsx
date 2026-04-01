import "react-native-reanimated";

import { useColorScheme } from "@/hooks/use-color-scheme";
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import {
  Image,
  StyleSheet,
  TextInput,
  Text,
  View,
  TouchableOpacity,
  Dimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Button } from "@react-navigation/elements";

export const unstable_settings = {
  anchor: "(tabs)",
};

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const [showPassword, setShowPassword] = useState(false);
  const insets = useSafeAreaInsets();
  const screenWidth = Dimensions.get("window").width;
  const screenHeight = Dimensions.get("window").height;

  return (
    <View style={styles.container}>
      <Image
        source={require("@/assets/images/background_login.jpg")}
        style={{
          width: "100%",
          height: "100%",
          position: "absolute",
        }}
      />
      <View>
        <Image
          source={require("@/assets/images/banner_login.jpg")}
          style={{
            width: screenWidth,
            height: screenHeight * 0.22,
            resizeMode: "cover",
          }}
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

      <View style={{ padding: 20, alignItems: "center" }}>
        <View style={{ width: "90%" }}>
          <Text
            style={{
              fontSize: 18,
              fontWeight: "bold",
              color: "white",
              marginBottom: 8,
            }}
          >
            NOME
          </Text>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: "white",
              borderRadius: 8,
              borderWidth: 1,
              borderColor: "#ccc",
              paddingHorizontal: 10,
            }}
          >
            <Ionicons
              name="person"
              size={20}
              color="#6B9435"
              style={{ marginRight: 8 }}
            />

            <TextInput
              placeholder="Digite o seu Utilizador"
              placeholderTextColor="gray"
              style={{
                flex: 1,
                height: 50,
              }}
            />
          </View>
        </View>
        <View style={{ width: "90%", marginTop: 20 }}>
          <Text
            style={{
              fontSize: 18,
              fontWeight: "bold",
              color: "white",
              marginBottom: 8,
            }}
          >
            PALAVRA PASSE
          </Text>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: "white",
              borderRadius: 8,
              borderWidth: 1,
              borderColor: "#ccc",
              paddingHorizontal: 10,
            }}
          >
            <Ionicons
              name="lock-closed"
              size={20}
              color="#6B9435"
              style={{ marginRight: 8 }}
            />

            <TextInput
              placeholder="Digite a sua Palavra passe"
              placeholderTextColor="gray"
              style={{
                flex: 1,
                height: 50,
              }}
              secureTextEntry={!showPassword}
            />

            <Ionicons
              name={showPassword ? "eye-off" : "eye"}
              size={20}
              color="#6B9435"
              onPress={() => setShowPassword(!showPassword)}
            />
          </View>
          <Text
            style={{
              color: "white",
              marginLeft: 10,
              marginTop: 5,
            }}
          >
            Esqueceu-se da sua palavra passe?
          </Text>
        </View>

        <TouchableOpacity
          style={{
            backgroundColor: "#8BC43F", // green button
            height: 50,
            width: "90%",
            marginTop: 70,
            borderRadius: 8,
            justifyContent: "center",
            alignItems: "center",
          }}
          onPress={() => {
            console.log("Login pressed!");
          }}
        >
          <Text style={{ color: "white", fontSize: 18, fontWeight: "bold" }}>
            ENTRAR
          </Text>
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
              color: "white",
              fontWeight: "bold",
              marginLeft: 10,
              marginTop: 5,
            }}
          >
            Sem conta?
          </Text>
          <Text
            style={{
              color: "#6B9435",
              fontWeight: "bold",
              marginLeft: 10,
              marginTop: 5,
            }}
          >
            Registrar
          </Text>
        </View>
      </View>
      <View
        style={{
          width: "90%",
          flexDirection: "row",
          justifyContent: "flex-end",
          alignItems:"center",
          bottom: screenHeight * -0.09,  
          right: screenWidth * -0.05, 
        }}
      >
        <Text
          style={{
            color: "white",
            fontSize:13,
            fontWeight: "bold",
            marginRight: 5,
            marginTop: 5,
          }}
        >
          POWERED BY
        </Text>
        <Image
          source={require("@/assets/images/level_source.jpg")}
          style={{
            alignSelf: "center",
            width: 30,
            height: 30,
           
            
          }}
        ></Image>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  image: {
    flex: 1,

  },
  titleContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  stepContainer: {
    gap: 8,
    marginBottom: 8,
  },
  reactLogo: {
    height: 200,
    width: 390,
    bottom: 0,
    left: 0,
    position: "absolute",
  },
  backgroundLogin: {
    flex: 1,
    height: 300,
  },
});
