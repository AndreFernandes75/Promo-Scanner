import { useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import {
  CameraView,
  BarcodeScanningResult,
  useCameraPermissions,
} from "expo-camera";
import { useRouter, useLocalSearchParams } from "expo-router";

export default function ScanProduct() {
  const router = useRouter();
  const params = useLocalSearchParams<{ name?: string }>();
  const [scanned, setScanned] = useState(false);

  const [permission, requestPermission] = useCameraPermissions();

  if (!permission) {
    return <Text>Requesting camera permissions…</Text>;
  }
  if (!permission.granted) {
    return (
      <View>
        <Text>No camera access</Text>
      </View>
    );
  }

  const handleBarCodeScanned = ({ data }: BarcodeScanningResult) => {
    if (scanned) return;

    setScanned(true);

    router.replace({
      pathname: "/formScan",
      params: { ean: data, name: params.name },
    });

    setTimeout(() => setScanned(false), 2000);
  };

  return (
    <View style={{ flex: 1 }}>
      <CameraView
        style={StyleSheet.absoluteFillObject}
        onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
      />

      <View style={styles.overlay}>
        <View style={styles.scanBox} />
      </View>

      <Text style={styles.instructionText}>
        Aponte a sua Camera para o código EAN
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  scanBox: {
    width: "60%",
    height: 150,
    borderWidth: 2,
    borderColor: COLORS.darkPrimary,
    borderRadius: 8,
  },
  instructionText: {
    position: "absolute",
    bottom: 40,
    alignSelf: "center",
    color: "#fff",
    fontSize: 16,
  },
});
