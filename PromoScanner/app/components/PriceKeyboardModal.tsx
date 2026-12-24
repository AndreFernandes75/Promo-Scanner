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
import { Ionicons } from "@expo/vector-icons";
import { cleanAndValidateBarcode, isQrOr2DCode } from "@/lib/barcodeValidation";

export type BlockedScanWarning = {
  title: string;
  message: string;
  productName?: string;
  activeFieldLabel?: string;
  scannedEan?: string;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onKeyPress: (key: string) => void;
  title?: string;
  value?: string;
  onHardwareScan?: (ean: string) => void;
  scanWarning?: BlockedScanWarning | null;
  onDismissScanWarning?: () => void;
};

export default function PriceKeyboardModal({
  visible,
  onClose,
  onKeyPress,
  title = "",
  value = "",
  onHardwareScan,
  scanWarning = null,
  onDismissScanWarning,
}: Props) {
  const scannerRef = React.useRef<TextInput>(null);
  const scanTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const hardwareBufferRef = React.useRef("");
  const lastCharTimeRef = React.useRef(0);

  const focusScannerInput = React.useCallback(() => {
    if (!visible || !onHardwareScan) return;
    requestAnimationFrame(() => {
      scannerRef.current?.focus();
    });
  }, [visible, onHardwareScan]);

  React.useEffect(() => {
    if (visible) {
      Keyboard.dismiss();
      hardwareBufferRef.current = "";
      scannerRef.current?.clear();
      focusScannerInput();
      const t1 = setTimeout(focusScannerInput, 60);
      const t2 = setTimeout(focusScannerInput, 180);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        if (scanTimerRef.current) {
          clearTimeout(scanTimerRef.current);
          scanTimerRef.current = null;
        }
      };
    }
    return () => {
      if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
        scanTimerRef.current = null;
      }
    };
  }, [visible, title, scanWarning, focusScannerInput]);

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

  const isCurrencyTitle = React.useMemo(() => {
    const upper = (title || "").toUpperCase();
    return (
      Boolean(upper) &&
      !upper.includes("EAN") &&
      !upper.includes("PESO") &&
      !upper.includes("CONTE")
    );
  }, [title]);

  const displayValue = formatDisplayValue(value);

  const handleScanSubmit = (text: string) => {
    if (scanTimerRef.current) {
      clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    hardwareBufferRef.current = "";
    scannerRef.current?.clear();
    const val = cleanAndValidateBarcode(text);
    if (val && onHardwareScan) {
      onHardwareScan(val);
    }
    focusScannerInput();
  };

  const keyboard = (
    <Pressable
      style={[styles.overlay, Platform.OS === "web" && styles.webOverlay]}
      onPress={() => {
        if (scanWarning) return;
        onClose();
      }}
    >
        <Pressable
          style={styles.container}
          onPress={(event) => event.stopPropagation()}
        >
          
          {/* Hidden input for capturing hardware laser scans while price keyboard is open */}
          {onHardwareScan ? (
            <TextInput
              ref={scannerRef}
              style={styles.hiddenScannerInput}
              autoFocus={true}
              focusable={true}
              blurOnSubmit={false}
              showSoftInputOnFocus={false}
              caretHidden={true}
              contextMenuHidden={true}
              disableFullscreenUI={true}
              selectTextOnFocus={false}
              importantForAccessibility="no"
              onBlur={() => {
                if (visible) {
                  focusScannerInput();
                }
              }}
              onChangeText={(text) => {
                const now = Date.now();
                const elapsed = now - lastCharTimeRef.current;
                lastCharTimeRef.current = now;

                if (scanTimerRef.current) {
                  clearTimeout(scanTimerRef.current);
                  scanTimerRef.current = null;
                }

                let incoming = text;
                if (
                  elapsed > 300 &&
                  hardwareBufferRef.current.length > 0 &&
                  text.startsWith(hardwareBufferRef.current)
                ) {
                  incoming = text.slice(hardwareBufferRef.current.length);
                }
                hardwareBufferRef.current = incoming;

                if (!incoming) {
                  scannerRef.current?.clear();
                  hardwareBufferRef.current = "";
                  return;
                }

                if (incoming.includes("\n") || incoming.includes("\r") || incoming.includes("\t")) {
                  handleScanSubmit(incoming);
                  return;
                }

                if (isQrOr2DCode(undefined, incoming) || incoming.length > 14) {
                  hardwareBufferRef.current = "";
                  scannerRef.current?.clear();
                  return;
                }

                const cleanDigits = incoming.replace(/\D/g, "");
                if (cleanDigits.length >= 13) {
                  const val = cleanAndValidateBarcode(incoming);
                  if (val) {
                    handleScanSubmit(val);
                    return;
                  }
                }

                const val = cleanAndValidateBarcode(incoming);
                if (val) {
                  scanTimerRef.current = setTimeout(() => {
                    handleScanSubmit(val);
                  }, 120);
                } else {
                  scanTimerRef.current = setTimeout(() => {
                    hardwareBufferRef.current = "";
                    scannerRef.current?.clear();
                  }, 300);
                }
              }}
              onSubmitEditing={(e) => {
                const text = e.nativeEvent.text || "";
                if (isQrOr2DCode(undefined, text) || text.length > 14) {
                  hardwareBufferRef.current = "";
                  scannerRef.current?.clear();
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
              <Text style={styles.headerValue}>
                {displayValue}
                {isCurrencyTitle ? " €" : ""}
              </Text>
            </View>
          ) : null}

          {rows.map((row, i) => (
            <View key={i} style={styles.row}>
              {row.map((item) => (
                <TouchableOpacity
                  key={item.key}
                  focusable={false}
                  delayPressIn={0}
                  disabled={!!scanWarning}
                  onPress={() => {
                    onKeyPress(item.key);
                    focusScannerInput();
                  }}
                  style={[
                    styles.key,
                    item.key === "LIMPAR" && styles.clearKey,
                  ]}
                  activeOpacity={0.72}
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
            focusable={false}
            delayPressIn={0}
            disabled={!!scanWarning}
            onPress={() => {
              onKeyPress("enter");
              focusScannerInput();
            }}
            style={styles.enterKey}
            activeOpacity={0.75}
          >
            <Text style={styles.enterKeyText}>ENTER</Text>
          </TouchableOpacity>
        </Pressable>

        {scanWarning ? (
          <Pressable
            style={styles.warningBackdrop}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.warningCard}>
              <View style={styles.warningHeader}>
                <Ionicons name="warning" size={26} color="#FFFFFF" style={{ marginRight: 8 }} />
                <Text style={styles.warningHeaderText}>{scanWarning.title}</Text>
              </View>

              <View style={styles.warningBody}>
                <Text style={styles.warningMessage}>{scanWarning.message}</Text>

                {scanWarning.productName ? (
                  <View style={styles.warningProductBox}>
                    <Text style={styles.warningProductLabel}>ARTIGO AINDA EM EDIÇÃO:</Text>
                    <Text style={styles.warningProductName} numberOfLines={3}>
                      {scanWarning.productName}
                    </Text>
                    {scanWarning.activeFieldLabel ? (
                      <View style={styles.warningFieldBadge}>
                        <Text style={styles.warningFieldBadgeText}>
                          Campo atual: {scanWarning.activeFieldLabel}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                <Text style={styles.warningHint}>
                  Conclua primeiro este artigo (prima ENTER ou GUARDAR) antes de picar o próximo produto.
                </Text>

                <TouchableOpacity
                  style={styles.warningButton}
                  activeOpacity={0.8}
                  onPress={() => {
                    onDismissScanWarning?.();
                    focusScannerInput();
                  }}
                >
                  <Text style={styles.warningButtonText}>ENTENDIDO</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Pressable>
        ) : null}
    </Pressable>
  );

  if (Platform.OS === "web") {
    return visible ? keyboard : null;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onShow={() => {
        Keyboard.dismiss();
        focusScannerInput();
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
    backgroundColor: "#F7FAF2",
    padding: 16,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: "#DCE6D0",
    shadowColor: "#1F2937",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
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

  hiddenScannerInput: {
    position: "absolute",
    top: 0,
    left: 0,
    width: 1,
    height: 1,
    opacity: 0,
    padding: 0,
  },

  warningBackdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(0, 0, 0, 0.68)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 18,
    zIndex: 10000,
  },

  warningCard: {
    width: "100%",
    maxWidth: 400,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "#DC2626",
    elevation: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },

  warningHeader: {
    backgroundColor: "#DC2626",
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
  },

  warningHeaderText: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.3,
  },

  warningBody: {
    padding: 16,
  },

  warningMessage: {
    color: "#111827",
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: "600",
  },

  warningProductBox: {
    marginTop: 12,
    backgroundColor: "#FEF2F2",
    borderWidth: 1.5,
    borderColor: "#FCA5A5",
    borderRadius: 10,
    padding: 12,
  },

  warningProductLabel: {
    color: "#991B1B",
    fontSize: 11.5,
    fontWeight: "800",
    letterSpacing: 0.4,
    marginBottom: 4,
  },

  warningProductName: {
    color: "#111827",
    fontSize: 16.5,
    lineHeight: 21,
    fontWeight: "800",
  },

  warningFieldBadge: {
    marginTop: 8,
    alignSelf: "flex-start",
    backgroundColor: "#DC2626",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },

  warningFieldBadgeText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },

  warningHint: {
    marginTop: 12,
    color: "#374151",
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: "600",
  },

  warningButton: {
    marginTop: 16,
    backgroundColor: "#253D06",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },

  warningButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
});
