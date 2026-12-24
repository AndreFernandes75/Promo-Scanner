import { useState, useCallback, useRef, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  Button,
  TouchableOpacity,
  TextInput,
  Alert,
  BackHandler,
  Modal,
  Keyboard,
  AppState,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { COLORS, FONT_SIZE } from "@/styles/styles";
import {
  CameraView,
  BarcodeScanningResult,
  useCameraPermissions,
} from "expo-camera";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useIsFocused, useFocusEffect } from "@react-navigation/native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import {
  getPreferredScanMode,
  savePreferredScanMode,
  getSelectedCategoryFilter,
  getSelectedCategory,
  getSelectedCabazType,
  getSelectedWeek,
  getSelectedInsignia,
  getSelectedLoja,
  getSelectedBasketId,
} from "@/lib/storage/selectionService";
import { cleanAndValidateBarcode, ALLOWED_1D_BARCODE_TYPES, isQrOr2DCode } from "@/lib/barcodeValidation";
import { findProductInBasket, getCachedProducts, preloadOfflineDictionary } from "@/lib/storage/offlineService";
import { setInstantProductHandoff } from "@/lib/instantHandoff";
import * as Haptics from "expo-haptics";

const { width } = Dimensions.get("window");
const SCAN_BOX_WIDTH = width * 0.75;
const SCAN_BOX_HEIGHT = 160;

interface ScanNotice {
  type: "not_found" | "other_basket" | "wrong_insignia";
  barcode: string;
  scannedInsignia?: string;
  activeInsignia?: string;
}

export default function ScanProduct() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; scanMethod?: string; returnTo?: string }>();
  const [scanned, setScanned] = useState(false);
  const [scanMode, setScanMode] = useState<"select" | "camera" | "hardware">("select");
  const hardwareBufferRef = useRef("");
  const [scanNotice, setScanNotice] = useState<ScanNotice | null>(null);
  const [activeScanFeedback, setActiveScanFeedback] = useState<{
    barcode: string;
    state: "reading" | "found" | "queued" | "not_found";
  } | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isManualModalVisible, setIsManualModalVisible] = useState(false);
  const isManualModalVisibleRef = useRef(false);
  const [manualSearchInput, setManualSearchInput] = useState("");
  const manualInputRef = useRef<TextInput>(null);
  const scanNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<TextInput>(null);
  const scanDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastInputTimeRef = useRef(0);
  const isProcessingScanRef = useRef(false);
  const queuedBarcodesRef = useRef<Array<{ barcode: string; method: "camera" | "hardware" }>>([]);
  const lastProcessedBarcodeRef = useRef({ code: "", timestamp: 0 });
  const storeContextRef = useRef<{
    cabazType: string | null;
    week: string | null;
    insignia: string | null;
    loja: string | null;
    basketId: string | null;
  } | null>(null);
  const [activeStoreContext, setActiveStoreContext] = useState<{ insignia: string | null; loja: string | null } | null>(null);
  const isFocused = useIsFocused();

  const [permission, requestPermission] = useCameraPermissions();

  useFocusEffect(
    useCallback(() => {
      setScanned(false);
      hardwareBufferRef.current = "";
      inputRef.current?.clear();
      setScanNotice(null);
      setActiveScanFeedback(null);
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
      isManualModalVisibleRef.current = false;
      setIsManualModalVisible(false);
      setManualSearchInput("");
      isProcessingScanRef.current = false;
      queuedBarcodesRef.current = [];
      if (scanDebounceTimerRef.current) {
        clearTimeout(scanDebounceTimerRef.current);
        scanDebounceTimerRef.current = null;
      }
      if (scanNoticeTimerRef.current) {
        clearTimeout(scanNoticeTimerRef.current);
        scanNoticeTimerRef.current = null;
      }

      // Preload store context in memory to avoid 5 AsyncStorage disk reads on every scan
      // and pre-warm memory cache & offline dictionary immediately
      Promise.all([
        getSelectedCabazType(),
        getSelectedWeek(),
        getSelectedInsignia(),
        getSelectedLoja(),
        getSelectedBasketId(),
      ]).then(([cabazType, week, insignia, loja, basketId]) => {
        storeContextRef.current = { cabazType, week, insignia, loja, basketId };
        setActiveStoreContext({ insignia, loja });
        if (week && insignia && loja) {
          getCachedProducts(week, insignia, loja, basketId).catch(() => {});
          preloadOfflineDictionary().catch(() => {});
        }
      }).catch(() => {});

      const loadPreferredMode = async () => {
        let activeMode: "camera" | "hardware" | "select" = "select";
        if (params.scanMethod === "camera" || params.scanMethod === "hardware") {
          activeMode = params.scanMethod;
          setScanMode(params.scanMethod);
          await savePreferredScanMode(params.scanMethod);
        } else {
          const pref = await getPreferredScanMode();
          if (pref === "camera" || pref === "hardware") {
            activeMode = pref;
            setScanMode(pref);
          } else {
            setScanMode("select");
          }
        }

        if (activeMode === "hardware") {
          hardwareBufferRef.current = "";
          inputRef.current?.clear();
          inputRef.current?.focus();
        }
      };

      loadPreferredMode();

      // Multi-stage focus to guarantee focus after screen transition animation completes
      const focusT1 = setTimeout(() => {
        if (!isManualModalVisibleRef.current) {
          inputRef.current?.focus();
        }
      }, 100);

      const focusT2 = setTimeout(() => {
        if (!isManualModalVisibleRef.current) {
          inputRef.current?.focus();
        }
      }, 300);

      return () => {
        clearTimeout(focusT1);
        clearTimeout(focusT2);
      };
    }, [params.scanMethod])
  );

  const handleBackNavigation = async () => {
    if (params.returnTo === "listOfProducts") {
      router.replace("/(drawer)/listOfProducts");
      return;
    }
    if (params.returnTo === "categoriesPage") {
      router.replace("/(drawer)/categoriesPage");
      return;
    }
    const catFilter = await getSelectedCategoryFilter();
    const cat = await getSelectedCategory();
    if (catFilter || cat) {
      router.replace("/(drawer)/listOfProducts");
      return;
    }
    if (scanMode !== "select") {
      setScanMode("select");
      return;
    }
    router.replace("/(drawer)/scanOptions");
  };

  useFocusEffect(
    useCallback(() => {
      const onBackPress = () => {
        if (isManualModalVisible || isManualModalVisibleRef.current) {
          Keyboard.dismiss();
          isManualModalVisibleRef.current = false;
          setIsManualModalVisible(false);
          return true;
        }
        handleBackNavigation();
        return true;
      };

      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        onBackPress
      );

      return () => subscription.remove();
    }, [params.returnTo, scanMode, isManualModalVisible])
  );

  // Focus input automatically in hardware scan mode without popping soft keyboard
  useEffect(() => {
    if (scanMode === "hardware" && isFocused && !isManualModalVisible && !isManualModalVisibleRef.current) {
      hardwareBufferRef.current = "";
      inputRef.current?.clear();
      inputRef.current?.focus();
    }
  }, [scanMode, isFocused, isManualModalVisible]);

  // Focus input automatically on hardware scan mode activation or focus transition without flooding Android InputConnection
  useEffect(() => {
    if (scanMode === "hardware" && isFocused && !isManualModalVisible && !isManualModalVisibleRef.current) {
      inputRef.current?.focus();
    }
  }, [scanMode, isFocused, isManualModalVisible]);

  // Re-focus immediately on AppState active (e.g. PDA screen turned back on or returning from another app)
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      if (nextAppState === "active" && scanMode === "hardware" && isFocused && !isManualModalVisible && !isManualModalVisibleRef.current) {
        inputRef.current?.focus();
      }
    });
    return () => subscription.remove();
  }, [scanMode, isFocused, isManualModalVisible]);

  if (!permission) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.permissionText}>A carregar permissões da câmara...</Text>
      </View>
    );
  }

  const processScannedBarcode = async (validBarcode: string, scanMethod: "camera" | "hardware") => {
    const now = Date.now();
    // Trailing Enter or duplicate keystrokes of the exact same barcode within 600ms -> ignore safely
    if (
      lastProcessedBarcodeRef.current.code === validBarcode &&
      now - lastProcessedBarcodeRef.current.timestamp < 600
    ) {
      inputRef.current?.clear();
      hardwareBufferRef.current = "";
      return;
    }

    if (isProcessingScanRef.current) {
      // Hardware scanner is busy processing previous item; queue this new scan (FIFO) so rapid trigger pulls are never dropped
      const alreadyQueued = queuedBarcodesRef.current.some((item) => item.barcode === validBarcode);
      if (!alreadyQueued) {
        queuedBarcodesRef.current.push({ barcode: validBarcode, method: scanMethod });
        setActiveScanFeedback({ barcode: validBarcode, state: "queued" });
        try {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        } catch (_) {}
      }
      return;
    }

    isProcessingScanRef.current = true;
    lastProcessedBarcodeRef.current = { code: validBarcode, timestamp: now };
    setScanned(true);

    const unlockAndDrainQueue = () => {
      isProcessingScanRef.current = false;
      setScanned(false);
      const next = queuedBarcodesRef.current.shift();
      if (next) {
        processScannedBarcode(next.barcode, next.method);
      } else {
        if (scanMode === "hardware" && !isManualModalVisible && !isManualModalVisibleRef.current) {
          inputRef.current?.focus();
        }
        if (feedbackTimerRef.current) {
          clearTimeout(feedbackTimerRef.current);
        }
        feedbackTimerRef.current = setTimeout(() => {
          setActiveScanFeedback(null);
        }, 1200);
      }
    };

    const unlockWatchdog = setTimeout(() => {
      unlockAndDrainQueue();
    }, 1500);

    try {
      let ctx = storeContextRef.current;
      if (!ctx || !ctx.week) {
        const [cabazType, week, insignia, loja, basketId] = await Promise.all([
          getSelectedCabazType(),
          getSelectedWeek(),
          getSelectedInsignia(),
          getSelectedLoja(),
          getSelectedBasketId(),
        ]);
        ctx = { cabazType, week, insignia, loja, basketId };
        storeContextRef.current = ctx;
      }

      // In Shopping Livre mode, allow scanning any article freely
      if (ctx.cabazType === "livre") {
        clearTimeout(unlockWatchdog);
        isProcessingScanRef.current = false;
        setScanned(false);
        queuedBarcodesRef.current = [];
        setActiveScanFeedback({ barcode: validBarcode, state: "found" });
        try {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        } catch (_) {}
        router.replace({
          pathname: "/formScan",
          params: { ean: validBarcode, fromScan: "true", scanMethod, returnTo: params.returnTo },
        });
        return;
      }

      // Cabaz Semanal mode: validate against active basket!
      const scanResult = await findProductInBasket(validBarcode, ctx.week, ctx.insignia, ctx.loja, ctx.basketId);

      if (scanResult.status === "FOUND" && scanResult.product) {
        clearTimeout(unlockWatchdog);
        isProcessingScanRef.current = false;
        setScanned(false);
        queuedBarcodesRef.current = [];
        setScanNotice(null);
        setActiveScanFeedback({ barcode: validBarcode, state: "found" });
        try {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        } catch (_) {}
        const isCreated = Boolean(
          scanResult.product.isCreatedArticle ||
          String(scanResult.product.descricaoArea || "").toUpperCase() === "OUTROS" ||
          (scanResult.product.id !== undefined && Number(scanResult.product.id) < 0) ||
          scanResult.product.descricaoSubCategoria === "Artigos Criados"
        );
        if (isCreated) {
          router.replace({
            pathname: "/newProduct",
            params: {
              id: scanResult.product.id ? String(scanResult.product.id) : undefined,
              ean: validBarcode,
              returnTo: params.returnTo || "scanProduct",
            },
          });
          return;
        }
        setInstantProductHandoff({
          id: scanResult.product.id ? String(scanResult.product.id) : undefined,
          ean: validBarcode,
          product: scanResult.product,
          dictEntry: (scanResult as any).dictEntry || null,
          storeContext: ctx,
        });
        router.replace({
          pathname: "/formScan",
          params: {
            id: scanResult.product.id ? String(scanResult.product.id) : undefined,
            ean: validBarcode,
            fromScan: "true",
            scanMethod,
            returnTo: params.returnTo,
          },
        });
      } else if (scanResult.status === "WRONG_INSIGNIA") {
        // Scanned barcode belongs strictly to ANOTHER competitor insignia (e.g. Continente barcode inside Mercadona)
        clearTimeout(unlockWatchdog);
        inputRef.current?.clear();
        hardwareBufferRef.current = "";

        setActiveScanFeedback({
          barcode: validBarcode,
          state: "not_found",
        });

        try {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        } catch (_) {}

        setScanNotice({
          type: "wrong_insignia",
          barcode: validBarcode,
          scannedInsignia: scanResult.scannedInsignia || "Outra Insígnia",
          activeInsignia: scanResult.activeInsignia || ctx.insignia || "Loja Atual",
        });

        if (scanMode === "hardware") {
          inputRef.current?.focus();
          requestAnimationFrame(() => inputRef.current?.focus());
          setTimeout(() => inputRef.current?.focus(), 40);
          setTimeout(() => inputRef.current?.focus(), 120);
        }

        if (scanNoticeTimerRef.current) {
          clearTimeout(scanNoticeTimerRef.current);
        }
        scanNoticeTimerRef.current = setTimeout(() => {
          setScanNotice(null);
          setActiveScanFeedback(null);
        }, 5000);

        unlockAndDrainQueue();
      } else if (scanResult.status === "OTHER_BASKET") {
        // Scanned article belongs to ANOTHER cabaz!
        clearTimeout(unlockWatchdog);
        inputRef.current?.clear();
        hardwareBufferRef.current = "";

        setActiveScanFeedback({
          barcode: validBarcode,
          state: "not_found",
        });

        try {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        } catch (_) {}

        setScanNotice({
          type: "other_basket",
          barcode: validBarcode,
        });

        if (scanMode === "hardware") {
          inputRef.current?.focus();
          requestAnimationFrame(() => inputRef.current?.focus());
          setTimeout(() => inputRef.current?.focus(), 40);
          setTimeout(() => inputRef.current?.focus(), 120);
        }

        if (scanNoticeTimerRef.current) {
          clearTimeout(scanNoticeTimerRef.current);
        }
        scanNoticeTimerRef.current = setTimeout(() => {
          setScanNotice(null);
          setActiveScanFeedback(null);
        }, 4000);

        unlockAndDrainQueue();
      } else {
        // Scanned article was NOT recognized anywhere (not found in active basket or catalog)
        // Never block! Scanner stays 100% live and ready for next scan!
        clearTimeout(unlockWatchdog);
        inputRef.current?.clear();
        hardwareBufferRef.current = "";

        setActiveScanFeedback({
          barcode: validBarcode,
          state: "not_found",
        });

        try {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        } catch (_) {}

        setScanNotice({
          type: "not_found",
          barcode: validBarcode,
        });

        if (scanMode === "hardware") {
          inputRef.current?.focus();
          requestAnimationFrame(() => inputRef.current?.focus());
          setTimeout(() => inputRef.current?.focus(), 40);
          setTimeout(() => inputRef.current?.focus(), 120);
        }

        if (scanNoticeTimerRef.current) {
          clearTimeout(scanNoticeTimerRef.current);
        }
        scanNoticeTimerRef.current = setTimeout(() => {
          setScanNotice(null);
          setActiveScanFeedback(null);
        }, 4000);

        unlockAndDrainQueue();
      }
    } catch (err) {
      clearTimeout(unlockWatchdog);
      console.warn("Error verifying basket article in scanner:", err);
      inputRef.current?.clear();
      hardwareBufferRef.current = "";
      setActiveScanFeedback(null);
      unlockAndDrainQueue();
      router.replace({
        pathname: "/formScan",
        params: { ean: validBarcode, fromScan: "true", scanMethod, returnTo: params.returnTo },
      });
    }
  };

  const handleBarCodeScanned = ({ data, type, bounds }: BarcodeScanningResult) => {
    if (scanned || isProcessingScanRef.current) return;

    // Strictly reject QR codes and 2D matrix formats from camera
    if (isQrOr2DCode(type, data)) {
      return;
    }

    // Extra safety: Check bounding box aspect ratio
    // 1D barcodes are elongated (aspect ratio > 1.3). QR codes are square (aspect ratio ~ 1.0).
    if (bounds?.size?.width && bounds?.size?.height) {
      const w = bounds.size.width;
      const h = bounds.size.height;
      if (w > 40 && h > 40) {
        const ratio = Math.max(w, h) / Math.min(w, h);
        if (ratio < 1.3) {
          // Characteristic square of a QR code or 2D matrix
          return;
        }
      }
    }

    const validBarcode = cleanAndValidateBarcode(data);
    if (!validBarcode) {
      return;
    }

    setScanNotice(null);
    processScannedBarcode(validBarcode, "camera");
  };

  const handleHardwareScan = (data: string) => {
    if (scanDebounceTimerRef.current) {
      clearTimeout(scanDebounceTimerRef.current);
      scanDebounceTimerRef.current = null;
    }

    const cleanData = (data || "").trim().replace(/[\r\n\t]/g, "");
    if (!cleanData) {
      inputRef.current?.clear();
      hardwareBufferRef.current = "";
      return;
    }

    // Direct match check first
    let validBarcode = cleanAndValidateBarcode(cleanData);

    // If cleanData is > 14 or concatenated multiple scans (e.g. 26 digits),
    // recover the valid retail barcode from the trailing digits (EAN-13, ITF-14, UPC-A, EAN-8, CNP, etc.)
    if (!validBarcode && cleanData.length >= 6) {
      const cleanDigits = cleanData.replace(/\D/g, "");
      for (const len of [13, 14, 12, 8, 7, 6, 11, 10]) {
        if (cleanDigits.length >= len) {
          const candidate = cleanDigits.slice(-len);
          const candidateValid = cleanAndValidateBarcode(candidate);
          if (candidateValid) {
            validBarcode = candidateValid;
            break;
          }
        }
      }
    }

    // Always synchronously clear the native Android EditText and buffer ref
    inputRef.current?.clear();
    hardwareBufferRef.current = "";

    if (!validBarcode) {
      return;
    }

    // IMMEDIATE SENSORY RESPONSE: 0ms Haptic kick & visual state update on EVERY trigger pull!
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } catch (_) {}

    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    setActiveScanFeedback({ barcode: validBarcode, state: "reading" });

    if (scanNoticeTimerRef.current) {
      clearTimeout(scanNoticeTimerRef.current);
      scanNoticeTimerRef.current = null;
    }
    setScanNotice(null);
    processScannedBarcode(validBarcode, "hardware");
  };

  const openManualModal = () => {
    isManualModalVisibleRef.current = true;
    if (scanDebounceTimerRef.current) {
      clearTimeout(scanDebounceTimerRef.current);
      scanDebounceTimerRef.current = null;
    }
    inputRef.current?.blur();
    setManualSearchInput("");
    setIsManualModalVisible(true);
  };

  const closeManualModal = () => {
    Keyboard.dismiss();
    isManualModalVisibleRef.current = false;
    setIsManualModalVisible(false);
    if (scanMode === "hardware") {
      setTimeout(() => {
        if (!isManualModalVisibleRef.current) {
          inputRef.current?.focus();
        }
      }, 120);
    }
  };

  const handleManualSearchSubmit = (inputCode: string) => {
    Keyboard.dismiss();
    isManualModalVisibleRef.current = false;
    setIsManualModalVisible(false);
    const trimmed = (inputCode || "").trim().replace(/\r|\n/g, "");
    if (!trimmed) {
      if (scanMode === "hardware") {
        setTimeout(() => {
          if (!isManualModalVisibleRef.current) {
            inputRef.current?.focus();
          }
        }, 120);
      }
      return;
    }
    const cleanDigits = trimmed.replace(/\D/g, "");
    const finalCode = cleanDigits.length >= 3 && cleanDigits.length <= 14 ? cleanDigits : trimmed;
    setScanNotice(null);
    processScannedBarcode(finalCode, "hardware");
  };

  const renderManualSearchModal = () => (
    <Modal
      visible={isManualModalVisible}
      transparent={true}
      animationType="fade"
      onShow={() => {
        inputRef.current?.blur();
        setTimeout(() => {
          manualInputRef.current?.focus();
        }, 80);
      }}
      onRequestClose={closeManualModal}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <View style={styles.modalHeaderIcon}>
              <Ionicons name="search" size={24} color={COLORS.primary} />
            </View>
            <Text style={styles.modalTitle}>Pesquisa Manual de Código</Text>
          </View>

          <Text style={styles.modalSubtitle}>
            Introduza o código de barras (EAN) ou código de artigo:
          </Text>

          <TextInput
            ref={manualInputRef}
            style={styles.modalInput}
            value={manualSearchInput}
            onChangeText={setManualSearchInput}
            placeholder="Ex: 5601234567890"
            placeholderTextColor={COLORS.gray}
            keyboardType="numeric"
            showSoftInputOnFocus={true}
            autoFocus={true}
            returnKeyType="search"
            onSubmitEditing={() => {
              if (manualSearchInput.trim()) {
                handleManualSearchSubmit(manualSearchInput.trim());
              }
            }}
          />

          <View style={styles.modalButtonsRow}>
            <TouchableOpacity
              style={styles.modalCancelButton}
              onPress={closeManualModal}
              activeOpacity={0.8}
            >
              <Text style={styles.modalCancelButtonText}>Cancelar</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.modalSearchButton,
                !manualSearchInput.trim() && { opacity: 0.5 },
              ]}
              disabled={!manualSearchInput.trim()}
              onPress={() => {
                if (manualSearchInput.trim()) {
                  handleManualSearchSubmit(manualSearchInput.trim());
                }
              }}
              activeOpacity={0.8}
            >
              <Ionicons name="search-outline" size={18} color={COLORS.white} style={{ marginRight: 6 }} />
              <Text style={styles.modalSearchButtonText}>Pesquisar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );

  const handleSelectMode = async (mode: "camera" | "hardware") => {
    setScanMode(mode);
    await savePreferredScanMode(mode);
  };

  // Render Selection Mode
  if (scanMode === "select") {
    return (
      <SafeAreaView style={styles.selectContainer}>
        <View style={styles.selectHeader}>
          <TouchableOpacity 
            style={styles.backButtonTop} 
            onPress={handleBackNavigation}
          >
            <Ionicons name="arrow-back" size={24} color={COLORS.primary} />
          </TouchableOpacity>
          <Text style={styles.selectTitle}>Método de Leitura</Text>
        </View>

        <View style={styles.selectContent}>
          <Text style={styles.selectSubtitle}>
            Como deseja ler os códigos de barras dos produtos?
          </Text>

          <View style={styles.cardsContainer}>
            {/* Card 1: Hardware Scan */}
            <TouchableOpacity
              style={styles.selectCard}
              onPress={() => handleSelectMode("hardware")}
              activeOpacity={0.8}
            >
              <View style={[styles.iconCircle, { backgroundColor: "#E8F5E9" }]}>
                <Ionicons name="barcode-outline" size={44} color={COLORS.primary} />
              </View>
              <Text style={styles.cardTitle}>Leitor Físico (Scan)</Text>
              <Text style={styles.cardDesc}>
                Utilize o leitor laser integrado do seu terminal profissional PDA.
              </Text>
            </TouchableOpacity>

            {/* Card 2: Camera Scan */}
            <TouchableOpacity
              style={styles.selectCard}
              onPress={() => {
                if (!permission.granted) {
                  requestPermission().then((res) => {
                    if (res.granted) {
                      handleSelectMode("camera");
                    }
                  });
                } else {
                  handleSelectMode("camera");
                }
              }}
              activeOpacity={0.8}
            >
              <View style={[styles.iconCircle, { backgroundColor: "#E3F2FD" }]}>
                <Ionicons name="camera-outline" size={44} color="#1E88E5" />
              </View>
              <Text style={styles.cardTitle}>Câmara do Telemóvel</Text>
              <Text style={styles.cardDesc}>
                Utilize a câmara fotográfica do próprio smartphone.
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  // Render Hardware Scan Mode
  if (scanMode === "hardware") {
    return (
      <SafeAreaView
        style={styles.hardwareContainer}
        onTouchStart={() => {
          if (scanMode === "hardware" && !isManualModalVisibleRef.current) {
            inputRef.current?.focus();
          }
        }}
        onTouchEnd={() => {
          if (scanMode === "hardware" && !isManualModalVisibleRef.current) {
            inputRef.current?.focus();
          }
        }}
      >
        {/* Leitor laser invisível permanente para captura do PDA - montado no topo da SafeAreaView */}
        <TextInput
          ref={inputRef}
          style={styles.hiddenHardwareInput}
          onChangeText={(text) => {
            const now = Date.now();
            const timeSinceLastChar = now - lastInputTimeRef.current;
            lastInputTimeRef.current = now;

            if (scanDebounceTimerRef.current) {
              clearTimeout(scanDebounceTimerRef.current);
              scanDebounceTimerRef.current = null;
            }

            // If more than 300ms elapsed since previous character, treat as brand new scan burst
            let incomingText = text;
            if (timeSinceLastChar > 300 && hardwareBufferRef.current.length > 0 && text.startsWith(hardwareBufferRef.current)) {
              incomingText = text.slice(hardwareBufferRef.current.length);
            }
            hardwareBufferRef.current = incomingText;

            if (!incomingText) {
              inputRef.current?.clear();
              hardwareBufferRef.current = "";
              return;
            }

            if (scanNotice) {
              if (scanNoticeTimerRef.current) {
                clearTimeout(scanNoticeTimerRef.current);
                scanNoticeTimerRef.current = null;
              }
              setScanNotice(null);
            }

            // 1. Suffix detection: Enter, newline, or Tab (\r, \n, \t) -> submit immediately!
            if (incomingText.includes("\n") || incomingText.includes("\r") || incomingText.includes("\t")) {
              handleHardwareScan(incomingText);
              return;
            }

            // 2. 2D / QR or oversize detection (>14) -> handleHardwareScan recovers trailing barcode & wipes native buffer
            if (isQrOr2DCode(undefined, incomingText) || incomingText.length > 14) {
              handleHardwareScan(incomingText);
              return;
            }

            // 3. Clean numeric digits
            const cleanDigits = incomingText.replace(/\D/g, "");

            // Complete standard retail barcode (13 or 14 digits) -> trigger immediately (0ms)!
            if (cleanDigits.length >= 13) {
              const valid = cleanAndValidateBarcode(incomingText);
              if (valid) {
                handleHardwareScan(valid);
                return;
              }
            }

            // Shorter barcode candidates (6 to 12 digits, e.g. CNP, EAN-8, UPC) -> wait 70ms for remaining digits
            if (cleanDigits.length >= 6 && cleanDigits.length <= 12) {
              const valid = cleanAndValidateBarcode(incomingText);
              if (valid) {
                scanDebounceTimerRef.current = setTimeout(() => {
                  handleHardwareScan(valid);
                }, 70);
                return;
              }
            }

            // Incomplete or non-matching barcode: auto-wipe after 400ms
            scanDebounceTimerRef.current = setTimeout(() => {
              inputRef.current?.clear();
              hardwareBufferRef.current = "";
            }, 400);
          }}
          onSubmitEditing={(e) => {
            if (scanDebounceTimerRef.current) {
              clearTimeout(scanDebounceTimerRef.current);
              scanDebounceTimerRef.current = null;
            }
            const text = e.nativeEvent.text || "";
            handleHardwareScan(text);
          }}
          autoFocus={true}
          focusable={true}
          blurOnSubmit={false}
          onBlur={() => {
            if (scanMode === "hardware" && !isManualModalVisibleRef.current) {
              requestAnimationFrame(() => {
                if (!isManualModalVisibleRef.current) {
                  inputRef.current?.focus();
                }
              });
            }
          }}
          showSoftInputOnFocus={false}
          caretHidden={true}
          contextMenuHidden={true}
          disableFullscreenUI={true}
          selectTextOnFocus={false}
          importantForAccessibility="no"
        />

        <View style={styles.hardwareHeader}>
          <TouchableOpacity 
            focusable={false}
            accessible={false}
            importantForAccessibility="no"
            style={styles.backButtonHeader} 
            onPress={handleBackNavigation}
          >
            <Ionicons name="arrow-back" size={24} color={COLORS.primary} />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 8 }}>
            <Text style={styles.headerTitle}>Scan Físico Ativo</Text>
            {activeStoreContext?.insignia ? (
              <Text style={{ fontSize: 13, color: COLORS.primary, fontWeight: "700" }}>
                {activeStoreContext.insignia} {activeStoreContext.loja ? `— ${activeStoreContext.loja}` : ""}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.hardwareContent}>
          <View
            style={[
              styles.iconScanContainer,
              activeScanFeedback?.state === "found" && styles.iconScanContainerFound,
              activeScanFeedback?.state === "reading" && styles.iconScanContainerReading,
              activeScanFeedback?.state === "queued" && styles.iconScanContainerQueued,
              activeScanFeedback?.state === "not_found" && styles.iconScanContainerNotFound,
            ]}
            focusable={false}
          >
            <MaterialCommunityIcons
              name={
                activeScanFeedback?.state === "found"
                  ? "check-circle"
                  : activeScanFeedback?.state === "not_found"
                  ? "alert-circle"
                  : "barcode-scan"
              }
              size={90}
              color={
                activeScanFeedback?.state === "found"
                  ? "#16A34A"
                  : activeScanFeedback?.state === "not_found"
                  ? "#DC2626"
                  : activeScanFeedback?.state === "reading"
                  ? "#D97706"
                  : COLORS.primary
              }
            />
          </View>
          
          <Text style={styles.hardwareTitle}>
            {activeScanFeedback?.state === "found"
              ? "Artigo Encontrado!"
              : activeScanFeedback?.state === "not_found"
              ? "Artigo Fora do Cabaz"
              : activeScanFeedback?.state === "reading"
              ? "Leitura Detetada!"
              : activeScanFeedback?.state === "queued"
              ? "Leitura em Fila!"
              : "Gatilho de Hardware Pronto"}
          </Text>
          <Text style={styles.hardwareInstruction}>
            {activeScanFeedback?.state === "found"
              ? `EAN: ${activeScanFeedback.barcode} — A abrir formulário...`
              : activeScanFeedback?.state === "not_found"
              ? `EAN: ${activeScanFeedback.barcode} — Pode criar novo ou ler outro artigo.`
              : activeScanFeedback?.state === "reading"
              ? `EAN: ${activeScanFeedback.barcode} (A processar...)`
              : activeScanFeedback?.state === "queued"
              ? `EAN: ${activeScanFeedback.barcode} (Aguarde conclusão...)`
              : "Pressione o gatilho lateral ou traseiro do seu PDA para digitalizar o código de barras."}
          </Text>

          {/* Aviso Flutuante / Inline de Não Encontrado ou Outro Cabaz (Não-Bloqueador) */}
          {scanNotice && (
            <View
              focusable={false}
              style={[
                styles.noticeBanner,
                scanNotice.type === "wrong_insignia"
                  ? styles.noticeWrongInsignia
                  : scanNotice.type === "not_found"
                  ? styles.noticeNotFound
                  : styles.noticeOtherBasket,
              ]}
            >
              <View style={styles.noticeHeader} focusable={false}>
                <Ionicons
                  name={scanNotice.type === "other_basket" ? "information-circle" : "alert-circle"}
                  size={24}
                  color={
                    scanNotice.type === "wrong_insignia"
                      ? "#DC2626"
                      : scanNotice.type === "not_found"
                      ? "#B45309"
                      : "#1D4ED8"
                  }
                />
                <View style={{ flex: 1, marginLeft: 10 }} focusable={false}>
                  <Text
                    style={[
                      styles.noticeTitle,
                      {
                        color:
                          scanNotice.type === "wrong_insignia"
                            ? "#991B1B"
                            : scanNotice.type === "not_found"
                            ? "#92400E"
                            : "#1E40AF",
                      },
                    ]}
                  >
                    {scanNotice.type === "wrong_insignia"
                      ? "Insígnia Incompatível"
                      : scanNotice.type === "not_found"
                      ? "Artigo Não Encontrado"
                      : "Artigo Fora do Cabaz"}
                  </Text>
                  <Text style={styles.noticeEanText}>
                    {scanNotice.type === "wrong_insignia"
                      ? `EAN ${scanNotice.barcode} pertence ao ${scanNotice.scannedInsignia}!\nA sua loja ativa no ecrã é ${scanNotice.activeInsignia}.`
                      : `EAN: ${scanNotice.barcode}`}
                  </Text>
                </View>
                <TouchableOpacity
                  focusable={false}
                  accessible={false}
                  importantForAccessibility="no"
                  onPress={() => setScanNotice(null)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="close" size={20} color={COLORS.gray} />
                </TouchableOpacity>
              </View>

              <Text style={styles.noticeInstructionText}>
                {scanNotice.type === "wrong_insignia"
                  ? "Este artigo não pertence à loja selecionada. Volte atrás para mudar de loja."
                  : scanNotice.type === "not_found"
                  ? "Não consta neste cabaz. Dispare o scanner para ler o próximo artigo."
                  : "Pertence a outro cabaz. Dispare o scanner para ler o próximo artigo."}
              </Text>

              {scanNotice.type === "not_found" && (
                <TouchableOpacity
                  focusable={false}
                  accessible={false}
                  importantForAccessibility="no"
                  style={styles.noticeCreateButton}
                  activeOpacity={0.8}
                  onPress={() => {
                    const eanToCreate = scanNotice.barcode;
                    setScanNotice(null);
                    router.push({
                      pathname: "/(drawer)/newProduct",
                      params: { ean: eanToCreate, returnTo: params.returnTo || "" },
                    });
                  }}
                >
                  <Ionicons name="add-circle-outline" size={18} color={COLORS.white} style={{ marginRight: 6 }} />
                  <Text style={styles.noticeCreateButtonText}>Criar Artigo Novo</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Indicador de Estado do Sensor com Resposta Imediata ao Disparo */}
          {activeScanFeedback ? (
            <View
              style={[
                styles.sensorStatusBadge,
                activeScanFeedback.state === "found"
                  ? styles.sensorBadgeFound
                  : activeScanFeedback.state === "not_found"
                  ? styles.sensorBadgeNotFound
                  : activeScanFeedback.state === "queued"
                  ? styles.sensorBadgeQueued
                  : styles.sensorBadgeReading,
              ]}
              focusable={false}
            >
              <Ionicons
                name={
                  activeScanFeedback.state === "found"
                    ? "checkmark-circle"
                    : activeScanFeedback.state === "not_found"
                    ? "alert-circle"
                    : activeScanFeedback.state === "queued"
                    ? "hourglass"
                    : "flash"
                }
                size={16}
                color={
                  activeScanFeedback.state === "found"
                    ? "#15803D"
                    : activeScanFeedback.state === "not_found"
                    ? "#DC2626"
                    : activeScanFeedback.state === "queued"
                    ? "#1D4ED8"
                    : "#B45309"
                }
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.sensorText,
                  {
                    color:
                      activeScanFeedback.state === "found"
                        ? "#15803D"
                        : activeScanFeedback.state === "not_found"
                        ? "#DC2626"
                        : activeScanFeedback.state === "queued"
                        ? "#1D4ED8"
                        : "#B45309",
                    fontWeight: "700",
                  },
                ]}
              >
                {activeScanFeedback.state === "found"
                  ? `✓ Lido: ${activeScanFeedback.barcode}`
                  : activeScanFeedback.state === "not_found"
                  ? `⚠️ Lido (Fora do Cabaz): ${activeScanFeedback.barcode}`
                  : activeScanFeedback.state === "queued"
                  ? `⚡ Em fila: ${activeScanFeedback.barcode}`
                  : `⚡ Lido: ${activeScanFeedback.barcode}`}
              </Text>
            </View>
          ) : (
            <View style={styles.sensorStatusBadge} focusable={false}>
              <View style={styles.pulseDot} />
              <Text style={styles.sensorText}>Sensor Laser Ativo</Text>
            </View>
          )}

          {/* Botão Explícito para Digitar Código Manualmente */}
          <TouchableOpacity
            focusable={false}
            accessible={false}
            importantForAccessibility="no"
            style={styles.manualCodeButton}
            onPressIn={() => {
              isManualModalVisibleRef.current = true;
            }}
            onPress={openManualModal}
            activeOpacity={0.8}
          >
            <Ionicons name="keypad-outline" size={22} color={COLORS.primary} style={{ marginRight: 8 }} />
            <Text style={styles.manualCodeButtonText}>Digitar Código Manual</Text>
          </TouchableOpacity>
        </View>

        {renderManualSearchModal()}
      </SafeAreaView>
    );
  }

  // Render Camera Mode (default fallback / current)
  return (
    <SafeAreaView edges={["bottom"]} style={styles.container}>
      {isFocused && (
        <CameraView
          style={StyleSheet.absoluteFillObject}
          facing="back"
          barcodeScannerSettings={{
            barcodeTypes: [
              "ean13",
              "ean8",
              "code128",
              "code39",
              "upc_a",
              "upc_e",
              "itf14",
              "codabar",
            ],
          }}
          onBarcodeScanned={scanned || isManualModalVisible ? undefined : handleBarCodeScanned}
        />
      )}

      {/* Máscara de Foco Profissional */}
      <View style={styles.maskContainer}>
        <View style={styles.maskRow} />
        
        <View style={styles.maskCenterRow}>
          <View style={styles.maskSide} />
          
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

      {/* ⬅️ BOTÃO FLUTUANTE DE VOLTAR ATRÁS */}
      <TouchableOpacity 
        style={styles.backButton} 
        onPress={handleBackNavigation}
        activeOpacity={0.7}
      >
        <Ionicons name="arrow-back" size={24} color={COLORS.white} />
      </TouchableOpacity>

      {/* Aviso Flutuante de Não Encontrado ou Outro Cabaz (Não-Bloqueador) */}
      {scanNotice && (
        <View style={[styles.noticeBanner, styles.noticeBannerFloating]}>
          <View style={styles.noticeHeader}>
            <Ionicons
              name={scanNotice.type === "not_found" ? "alert-circle" : "information-circle"}
              size={24}
              color={scanNotice.type === "not_found" ? "#B45309" : "#1D4ED8"}
            />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text
                style={[
                  styles.noticeTitle,
                  { color: scanNotice.type === "not_found" ? "#92400E" : "#1E40AF" },
                ]}
              >
                {scanNotice.type === "not_found"
                  ? "Artigo Não Encontrado"
                  : "Artigo Fora do Cabaz"}
              </Text>
              <Text style={styles.noticeEanText}>EAN: {scanNotice.barcode}</Text>
            </View>
            <TouchableOpacity
              onPress={() => setScanNotice(null)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={20} color={COLORS.gray} />
            </TouchableOpacity>
          </View>

          <Text style={styles.noticeInstructionText}>
            {scanNotice.type === "not_found"
              ? "Não consta neste cabaz. Aponte a câmara para outro código."
              : "Pertence a outro cabaz. Aponte a câmara para outro código."}
          </Text>

          {scanNotice.type === "not_found" && (
            <TouchableOpacity
              style={styles.noticeCreateButton}
              activeOpacity={0.8}
              onPress={() => {
                const eanToCreate = scanNotice.barcode;
                setScanNotice(null);
                router.push({
                  pathname: "/(drawer)/newProduct",
                  params: { ean: eanToCreate, returnTo: params.returnTo || "" },
                });
              }}
            >
              <Ionicons name="add-circle-outline" size={18} color={COLORS.white} style={{ marginRight: 6 }} />
              <Text style={styles.noticeCreateButtonText}>Criar Artigo Novo</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Botão Digitar Código Manual na Câmara */}
      <TouchableOpacity
        style={styles.cameraManualCodeButton}
        onPressIn={() => {
          isManualModalVisibleRef.current = true;
        }}
        onPress={openManualModal}
        activeOpacity={0.8}
      >
        <Ionicons name="keypad-outline" size={18} color={COLORS.white} style={{ marginRight: 8 }} />
        <Text style={styles.cameraManualCodeButtonText}>Digitar Código Manual</Text>
      </TouchableOpacity>

      {/* Instrução Flutuante */}
      <View style={styles.instructionContainer}>
        <Text style={styles.instructionText}>
          Aponte a câmara para o código EAN
        </Text>
      </View>

      {renderManualSearchModal()}
    </SafeAreaView>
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
  // Selection mode styles
  selectContainer: {
    flex: 1,
    backgroundColor: "#F5F5F5",
  },
  selectHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: "#E0E0E0",
    backgroundColor: COLORS.white,
  },
  backButtonTop: {
    marginRight: 15,
    padding: 5,
  },
  selectTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: COLORS.darkPrimary,
  },
  selectContent: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 30,
    alignItems: "center",
  },
  selectSubtitle: {
    fontSize: 16,
    color: COLORS.gray,
    textAlign: "center",
    marginBottom: 40,
    lineHeight: 22,
  },
  cardsContainer: {
    width: "100%",
    gap: 20,
  },
  selectCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 25,
    alignItems: "center",
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 15,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: COLORS.darkPrimary,
    marginBottom: 8,
  },
  cardDesc: {
    fontSize: 13,
    color: COLORS.gray,
    textAlign: "center",
    lineHeight: 18,
  },
  // Hardware Scan mode styles
  hardwareContainer: {
    flex: 1,
    backgroundColor: "#F5F5F5",
  },
  hardwareHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: "#E0E0E0",
    backgroundColor: COLORS.white,
  },
  backButtonHeader: {
    marginRight: 15,
    padding: 5,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: COLORS.darkPrimary,
  },
  hardwareContent: {
    flex: 1,
    paddingHorizontal: 30,
    paddingTop: 40,
    alignItems: "center",
  },
  iconScanContainer: {
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: "#E8F5E9",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 25,
  },
  iconScanContainerReading: {
    backgroundColor: "#FEF3C7",
    borderColor: "#F59E0B",
    borderWidth: 3,
  },
  iconScanContainerFound: {
    backgroundColor: "#DCFCE7",
    borderColor: "#22C55E",
    borderWidth: 3,
  },
  iconScanContainerQueued: {
    backgroundColor: "#DBEAFE",
    borderColor: "#3B82F6",
    borderWidth: 3,
  },
  iconScanContainerNotFound: {
    backgroundColor: "#FEE2E2",
    borderColor: "#EF4444",
    borderWidth: 3,
  },
  hardwareTitle: {
    fontSize: 22,
    fontWeight: "bold",
    color: COLORS.darkPrimary,
    marginBottom: 10,
    textAlign: "center",
  },
  hardwareInstruction: {
    fontSize: 14,
    color: COLORS.gray,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 20,
  },
  hiddenHardwareInput: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: "100%",
    height: "100%",
    opacity: 0.001,
    backgroundColor: "transparent",
    zIndex: 0,
  },
  sensorStatusBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#E8F5E9",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    marginTop: 10,
    marginBottom: 25,
  },
  sensorBadgeReading: {
    backgroundColor: "#FEF3C7",
    borderColor: "#F59E0B",
    borderWidth: 1.5,
  },
  sensorBadgeFound: {
    backgroundColor: "#DCFCE7",
    borderColor: "#22C55E",
    borderWidth: 1.5,
  },
  sensorBadgeQueued: {
    backgroundColor: "#DBEAFE",
    borderColor: "#3B82F6",
    borderWidth: 1.5,
  },
  sensorBadgeNotFound: {
    backgroundColor: "#FEE2E2",
    borderColor: "#EF4444",
    borderWidth: 1.5,
  },
  pulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#4CAF50",
    marginRight: 8,
  },
  sensorText: {
    fontSize: 13,
    color: "#2E7D32",
    fontWeight: "600",
  },
  manualCodeButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.white,
    borderWidth: 2,
    borderColor: COLORS.primary,
    borderRadius: 14,
    width: "100%",
    height: 54,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  manualCodeButtonText: {
    color: COLORS.primary,
    fontSize: 16,
    fontWeight: "bold",
  },
  cameraManualCodeButton: {
    position: "absolute",
    bottom: 95,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.75)",
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.6)",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 25,
    zIndex: 10,
  },
  cameraManualCodeButtonText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "bold",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalContent: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: COLORS.white,
    borderRadius: 18,
    padding: 24,
    elevation: 5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  modalHeaderIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#E8F5E9",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: COLORS.darkPrimary,
  },
  modalSubtitle: {
    fontSize: 14,
    color: COLORS.gray,
    marginBottom: 18,
    lineHeight: 20,
  },
  modalInput: {
    height: 52,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 18,
    color: COLORS.black,
    fontWeight: "600",
    backgroundColor: "#F9FBF7",
    marginBottom: 20,
  },
  modalButtonsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  modalCancelButton: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    backgroundColor: "#F1F1F1",
    justifyContent: "center",
    alignItems: "center",
  },
  modalCancelButtonText: {
    color: COLORS.gray,
    fontSize: 15,
    fontWeight: "bold",
  },
  modalSearchButton: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
  modalSearchButtonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "bold",
  },
  // Camera view mask styles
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
  backButton: {
    position: "absolute",
    top: 55,
    left: 20,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.2)",
  },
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
  noticeBanner: {
    width: "100%",
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1.5,
  },
  noticeNotFound: {
    backgroundColor: "#FEF3C7",
    borderColor: "#F59E0B",
  },
  noticeOtherBasket: {
    backgroundColor: "#EFF6FF",
    borderColor: "#3B82F6",
  },
  noticeWrongInsignia: {
    backgroundColor: "#FEE2E2",
    borderColor: "#EF4444",
  },
  noticeHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  noticeTitle: {
    fontSize: 15,
    fontWeight: "bold",
  },
  noticeEanText: {
    fontSize: 13,
    color: "#4B5563",
    fontWeight: "600",
    marginTop: 1,
  },
  noticeInstructionText: {
    fontSize: 12,
    color: "#6B7280",
    marginTop: 6,
    fontWeight: "500",
  },
  noticeCreateButton: {
    marginTop: 10,
    backgroundColor: "#D97706",
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  noticeCreateButtonText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "bold",
  },
  noticeBannerFloating: {
    position: "absolute",
    bottom: 110,
    left: 20,
    right: 20,
    width: "auto",
    zIndex: 999,
  },
});