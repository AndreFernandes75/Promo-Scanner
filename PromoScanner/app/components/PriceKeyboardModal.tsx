import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  Pressable,
  StyleSheet,
  Platform,
  TextInput,
  Keyboard,
} from "react-native";
import { cleanAndValidateBarcode, isQrOr2DCode } from "@/lib/barcodeValidation";

type Props = {
  visible: boolean;
  onClose: () => void;
  onKeyPress: (key: string) => void;
  title?: string;
  value?: string;
  onHardwareScan?: (ean: string) => void;
};

export default function PriceKeyboardModal({
  visible,
  onClose,
  onKeyPress,
  title = "",
  value = "",
  onHardwareScan,
}: Props) {
  const [scannerInput, setScannerInput] = React.useState("");
  const scanTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    if (visible) {
      Keyboard.dismiss();
    }
    return () => {
      if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
        scanTimerRef.current = null;
      }
    };
  }, [visible]);

  const rows = [
    [{ key: "1" }, { key: "2" }, { key: "3" }],
    [{ key: "4" }, { key: "5" }, { key: "6" }],
    [{ key: "7" }, { key: "8" }, { key: "9" }],
    [{ key: "LIMPAR" }, { key: "0" }, { key: "." }],
  ];

  const formatDisplayValue = (val: string) => {
    if (!val) {
      const upperTitle = (title || "").toUpperCase();
      if (upperTitle.includes("EAN")) return "---";
      if (upperTitle.includes("PESO") || upperTitle.includes("CONTEÚDO") || upperTitle.includes("CONTEUDO")) return "0.00";
      return "0.00";
    }
    return val;
  };

  const displayValue = formatDisplayValue(value);

  const handleScanSubmit = (text: string) => {
    if (scanTimerRef.current) {
      clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    const val = cleanAndValidateBarcode(text);
    if (val && onHardwareScan) {
      onHardwareScan(val);
      setScannerInput("");
    } else {
      setScannerInput("");
    }
  };

  const keyboard = (
    <Pressable
      style={[styles.overlay, Platform.OS === "web" && styles.webOverlay]}
      onPress={onClose}
    >
        <Pressable
          style={styles.container}
          onPress={(event) => event.stopPropagation()}
        >
          
          {/* Hidden input for capturing hardware scans while keyboard is open */}
          {onHardwareScan ? (
            <TextInput
              style={{ width: 1, height: 1, opacity: 0, position: 'absolute' }}
              autoFocus={false}
              showSoftInputOnFocus={false}
              value={scannerInput}
              onChangeText={(text) => {
                if (scanTimerRef.current) {
                  clearTimeout(scanTimerRef.current);
                  scanTimerRef.current = null;
                }
                if (text.includes("\n") || text.includes("\r")) {
                  handleScanSubmit(text);
                  return;
                }
                if (isQrOr2DCode(undefined, text) || text.length > 14) {
                  setScannerInput("");
                  return;
                }
                setScannerInput(text);
                const val = cleanAndValidateBarcode(text);
                if (val) {
                  scanTimerRef.current = setTimeout(() => {
                    handleScanSubmit(val);
                  }, 200);
                } else {
                  scanTimerRef.current = setTimeout(() => {
                    setScannerInput("");
                  }, 250);
                }
              }}
              onSubmitEditing={(e) => {
                const text = e.nativeEvent.text || "";
                if (isQrOr2DCode(undefined, text) || text.length > 14) {
                  setScannerInput("");
                  return;
                }
                handleScanSubmit(text);
              }}
            />
          ) : null}

          {/* Header showing title and value */}
          {title ? (
            <View style={styles.header}>
              <Text style={styles.headerTitle}>{title}</Text>
              <Text style={styles.headerValue}>{displayValue}</Text>
            </View>
          ) : null}

          {rows.map((row, i) => (
            <View key={i} style={styles.row}>
              {row.map((item) => (
                <TouchableOpacity
                  key={item.key}
                  onPress={() => onKeyPress(item.key)}
                  style={[
                    styles.key,
                    item.key === "LIMPAR" && styles.clearKey,
                  ]}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.keyText,
                      item.key === "LIMPAR" && styles.clearKeyText,
                    ]}
                  >
                    {item.key}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          ))}

          {/* Full-width ENTER button */}
          <TouchableOpacity
            onPress={() => onKeyPress("enter")}
            style={styles.enterKey}
            activeOpacity={0.7}
          >
            <Text style={styles.enterKeyText}>ENTER</Text>
          </TouchableOpacity>
        </Pressable>
    </Pressable>
  );

  if (Platform.OS === "web") {
    return visible ? keyboard : null;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onShow={() => {
        Keyboard.dismiss();
      }}
    >
      {keyboard}
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "transparent",
  },

  webOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9999,
  },

  container: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    backgroundColor: "#F7FAF2", // Premium cream-green background matching the screenshot
    padding: 16,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 10,
  },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8D5",
    paddingBottom: 12,
  },

  headerTitle: {
    color: "#253D06", // Dark green theme color
    fontSize: 18,
    fontWeight: "bold",
  },

  headerValue: {
    color: "#000000",
    fontSize: 22,
    fontWeight: "bold",
  },

  row: {
    flexDirection: "row",
    width: "100%",
    justifyContent: "space-between",
    marginBottom: 10,
  },

  key: {
    width: "31%",
    marginHorizontal: 0,
    height: 60, // Increased height to make keys larger
    borderRadius: 14,
    backgroundColor: "#8BC43F", // Primary key color
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },

  keyText: {
    color: "#FFFFFF",
    fontSize: 30, // Increased font size
    fontWeight: "bold",
  },

  clearKey: {
    backgroundColor: "#6B9435", // Darker green for CLEAR key
  },

  clearKeyText: {
    color: "#FFFFFF",
    fontSize: 18, // Increased font size
    fontWeight: "800",
    letterSpacing: 0.5,
  },

  enterKey: {
    backgroundColor: "#253D06", // Dark primary color
    height: 62, // Increased height
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    marginHorizontal: 5,
    marginTop: 2,
    marginBottom: Platform.OS === "android" ? 24 : 10, // Shift ENTER button higher up on Android
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 3,
  },

  enterKeyText: {
    color: "#FFFFFF",
    fontSize: 20, // Increased font size
    fontWeight: "bold",
    letterSpacing: 1,
  },
});
