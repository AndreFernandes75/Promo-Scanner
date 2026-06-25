import { useState } from "react";
import { View, Text, StyleSheet, Dimensions, Button, TouchableOpacity } from "react-native";
import { COLORS, FONT_SIZE } from "@/styles/styles";
import {
  CameraView,
  BarcodeScanningResult,
  useCameraPermissions,
} from "expo-camera";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

const { width } = Dimensions.get("window");
const SCAN_BOX_WIDTH = width * 0.75;
const SCAN_BOX_HEIGHT = 160;

export default function ScanProduct() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const [scanned, setScanned] = useState(false);

  const [permission, requestPermission] = useCameraPermissions();

  if (!permission) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.permissionText}>A carregar permissões da câmara...</Text>
      </View>
    );
  }
  
  if (!permission.granted) {
    return (
      <View style={styles.centerContainer}>
        <Text style={[styles.permissionText, { marginBottom: 20 }]}>
          A aplicação precisa de acesso à câmara para ler os códigos de barras.
        </Text>
        <Button title="Conceder Permissão" onPress={requestPermission} color={COLORS.primary} />
      </View>
    );
  }

  const handleBarCodeScanned = ({ data }: BarcodeScanningResult) => {
    if (scanned) return;
    setScanned(true);

    router.replace({
      pathname: "/formScan",
      params: { ean: data, id: params.id },
    });

    setTimeout(() => setScanned(false), 2000);
  };

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFillObject}
        onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
      />

      {/* Máscara de Foco Profissional (Overlay Escurecido) */}
      <View style={styles.maskContainer}>
        <View style={styles.maskRow} />
        
        <View style={styles.maskCenterRow}>
          <View style={styles.maskSide} />
          
          {/* Caixa de Foco com Cantos Estilizados */}
          <View style={styles.scanBox}>
            <View style={[styles.corner, styles.topLeft]} />
            <View style={[styles.corner, styles.topRight]} />
            <View style={[styles.corner, styles.bottomLeft]} />
            <View style={[styles.corner, styles.bottomRight]} />
          </View>
          
          <View style={styles.maskSide} />
        </View>
        
        <View style={styles.maskRow} />
      </View>

      {/* ⬅️ BOTÃO FLUTUANTE DE VOLTAR ATRÁS (Substitui a Navbar) */}
      <TouchableOpacity 
        style={styles.backButton} 
        onPress={() => router.back()}
        activeOpacity={0.7}
      >
        <Ionicons name="arrow-back" size={24} color={COLORS.white} />
      </TouchableOpacity>

      {/* Instrução Flutuante */}
      <View style={styles.instructionContainer}>
        <Text style={styles.instructionText}>
          Aponte a câmara para o código EAN
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
  },
  centerContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    backgroundColor: COLORS.white,
  },
  permissionText: {
    fontSize: 16,
    color: COLORS.gray,
    textAlign: "center",
  },
  // Estrutura de Máscara (Overlay Escurecido)
  maskContainer: {
    ...StyleSheet.absoluteFillObject,
  },
  maskRow: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.65)", 
  },
  maskCenterRow: {
    flexDirection: "row",
    height: SCAN_BOX_HEIGHT,
  },
  maskSide: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.65)", 
  },
  scanBox: {
    width: SCAN_BOX_WIDTH,
    height: SCAN_BOX_HEIGHT,
    backgroundColor: "transparent",
    position: "relative",
  },
  // Estilização dos Cantos do Quadrado de Foco
  corner: {
    position: "absolute",
    width: 24,
    height: 24,
    borderColor: COLORS.primary, 
    borderWidth: 4,
  },
  topLeft: {
    top: 0,
    left: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderTopLeftRadius: 12,
  },
  topRight: {
    top: 0,
    right: 0,
    borderLeftWidth: 0,
    borderBottomWidth: 0,
    borderTopRightRadius: 12,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderRightWidth: 0,
    borderTopWidth: 0,
    borderBottomLeftRadius: 12,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderLeftWidth: 0,
    borderTopWidth: 0,
    borderBottomRightRadius: 12,
  },
  // Botão de Voltar Minimalista e Flutuante
  backButton: {
    position: "absolute",
    top: 55, // Boa altura para não bater no notch/Dynamic Island do iPhone ou Android
    left: 20,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0, 0, 0, 0.5)", // Fundo escuro blur/transparente para dar contraste contra a câmara
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.2)",
  },
  // Caixa de texto inferior
  instructionContainer: {
    position: "absolute",
    bottom: 50,
    left: 20,
    right: 20,
    backgroundColor: "rgba(0, 0, 0, 0.75)",
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 25,
    alignItems: "center",
    alignSelf: "center",
  },
  instructionText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
  },
});