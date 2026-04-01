import { Image, ImageBackground } from "expo-image";
import { Platform, StyleSheet, View } from "react-native";

import ParallaxScrollView from "@/components/parallax-scroll-view";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Link } from "expo-router";
import { Background } from "@react-navigation/elements";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

export default function HomeScreen() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container}>
         <Image
          source={require("@/assets/images/background_login.jpg")}
          style={{ 
            width: '100%',
            height: '100%',
            position: "absolute",    
          }}
        />
         <Image
          source={require("@/assets/images/banner_login.jpg")}
          style={{
            width: "100%",
            height: "22%",
           
          }}
        />
        {/* Image below */}
       
       
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  image: {
    flex: 1,

    resizeMode: "contain",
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
