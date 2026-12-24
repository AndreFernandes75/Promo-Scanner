import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState, useCallback, useRef } from "react";
import { useSafeAreaInsets, SafeAreaView } from "react-native-safe-area-context";
// @ts-ignore
import Checkbox from "expo-checkbox";
import { Keyboard, ActivityIndicator, Alert, Platform, BackHandler, Vibration } from "react-native";
import * as Haptics from "expo-haptics";
import PriceKeyboardModal, { BlockedScanWarning } from "../components/PriceKeyboardModal";
import {
  TouchableOpacity,
  View,
  Image,
  Text,
  TextInput,
  ScrollView,
} from "react-native";
import { DrawerActions, useNavigation, useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";
import { useLocalSearchParams } from "expo-router/build/hooks";
import { useFormScan } from "@/lib/hooks/useFormScan";
import { apiFetch } from "@/lib/services/api";
import {
  getSelectedWeek,
  getSelectedInsignia,
  getSelectedLoja,
  getSelectedBasketId,
  getSelectedCategory,
  getSelectedCategoryFilter,
  getSelectedCabazType,
} from "@/lib/storage/selectionService";
import {
  getCachedProducts,
  saveCollectionLocally,
  getPendingCollections,
  updateWeeklyStatsCache,
  savePendingCollections,
  removePendingCollection,
  getOfflineArtigoByEan,
  isBasketMatch,
  isParafarmaciaBasket,
  isEanValidForInsignia,
  formatInsigniaName,
} from "@/lib/storage/offlineService";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { cleanAndValidateBarcode, isQrOr2DCode } from "@/lib/barcodeValidation";
import { recordArticleCollectionGps } from "@/lib/services/gpsService";
import { ALLOWED_PACKS, detectPackFromDescription } from "@/lib/packUtils";
import { resolveScannedAlternative } from "@/lib/competitorAlternatives";
import {
  consumeInstantProductHandoff,
  peekInstantProductHandoff,
} from "@/lib/instantHandoff";

export default function FormScan() {
  const navigation = useNavigation();
  const { id, ean, fromScan, scanMethod, returnTo } = useLocalSearchParams<{
    id?: string;
    ean?: string;
    fromScan?: string;
    scanMethod?: string;
    returnTo?: string;
  }>();

  const form = useFormScan();
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [product, setProduct] = useState<any>(() => {
    const peeked = peekInstantProductHandoff(
      id ? String(id) : undefined,
      ean ? String(ean) : undefined
    );
    return peeked?.product || null;
  });
  const [loading, setLoading] = useState<boolean>(() => {
    const peeked = peekInstantProductHandoff(
      id ? String(id) : undefined,
      ean ? String(ean) : undefined
    );
    return !peeked?.product;
  });

  const [isChecked, setIsChecked] = useState(false);
  const [naoEncontrado, setNaoEncontrado] = useState(false);
  const [semEtiqueta, setSemEtiqueta] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [tipoMarcaDropdownOpen, setTipoMarcaDropdownOpen] = useState(false);
  const [umvDropdownOpen, setUmvDropdownOpen] = useState(false);
  const [packDropdownOpen, setPackDropdownOpen] = useState(false);
  const [pesoVariavel, setPesoVariavel] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [isAutoLookupLoading, setIsAutoLookupLoading] = useState(false);
    const [showObsInput, setShowObsInput] = useState(false);
  const [showNotFoundModal, setShowNotFoundModal] = useState(false);
  const [notFoundEan, setNotFoundEan] = useState("");
  const [notFoundProductName, setNotFoundProductName] = useState("");
  const [modalScannerInput, setModalScannerInput] = useState("");
  const [storeContext, setStoreContext] = useState<{ insignia: string; loja: string; basketId: string } | null>(null);
  const [scannedDictEntry, setScannedDictEntry] = useState<any>(null);
  const [selectedAltIndex, setSelectedAltIndex] = useState<number | null>(null);

  useEffect(() => {
    if (modalScannerInput.length >= 6) {
      if (isQrOr2DCode(undefined, modalScannerInput) || modalScannerInput.length > 14) {
        setModalScannerInput("");
        return;
      }
      const validCode = cleanAndValidateBarcode(modalScannerInput);
      if (!validCode) {
        setModalScannerInput("");
        return;
      }
      if (validCode === notFoundEan || validCode === ean || validCode === form.codigoEan) {
        setModalScannerInput("");
        return;
      }
      const timer = setTimeout(() => {
        setShowNotFoundModal(false);
        router.replace({
          pathname: "/formScan",
          params: { ean: validCode, fromScan: "true", scanMethod: "hardware", returnTo: returnTo }
        });
        setModalScannerInput("");
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [modalScannerInput]);

  const notFoundInputRef = useRef<TextInput>(null);
  const bgScannerRef = useRef<TextInput>(null);
  const bgScanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bgHardwareBufferRef = useRef("");
  const bgLastCharTimeRef = useRef(0);
  const lastBlockedAlertAtRef = useRef(0);
  const [blockedScanWarning, setBlockedScanWarning] = useState<BlockedScanWarning | null>(null);

  const shouldCaptureBackgroundScan =
    !loading &&
    form.activePriceField === null &&
    !showNotFoundModal &&
    !showObsInput &&
    !keyboardVisible;

  useEffect(() => {
    if (shouldCaptureBackgroundScan) {
      bgHardwareBufferRef.current = "";
      bgScannerRef.current?.clear();
      const t = setTimeout(() => {
        bgScannerRef.current?.focus();
      }, 80);
      return () => clearTimeout(t);
    }
    return () => {
      if (bgScanTimerRef.current) {
        clearTimeout(bgScanTimerRef.current);
        bgScanTimerRef.current = null;
      }
    };
  }, [shouldCaptureBackgroundScan, blockedScanWarning]);

  const handleContinuousScan = (newEan: string) => {
    // Feature 1: Strict scanner lock during price input + immediate visual & haptic alert
    const now = Date.now();
    if (blockedScanWarning || now - lastBlockedAlertAtRef.current < 500) {
      return;
    }
    lastBlockedAlertAtRef.current = now;

    if (Platform.OS !== "web") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      try {
        Vibration.vibrate([0, 120, 80, 160]);
      } catch {}
    }

    const activeFieldLabel =
      form.activePriceField === "promocao"
        ? "PREÇO PROMOÇÃO"
        : form.activePriceField === "prateleira"
        ? "PREÇO NORMAL"
        : form.activePriceField === "conteudoLiquido"
        ? (pesoVariavel ? "PESO VARIÁVEL" : "CONTEÚDO LÍQUIDO")
        : form.activePriceField === "ean"
        ? "CÓDIGO EAN"
        : "POR GUARDAR";

    const currentProductName =
      product?.descricaoArtigo?.trim() ||
      product?.descricaoArtigoConcorrente?.trim() ||
      form.nomeProduto?.trim() ||
      "Artigo atual";

    const cleanScanned = String(newEan || "").trim();
    const currentCode = String(form.codigoEan || product?.ean || ean || "").trim();
    const isSameCode =
      cleanScanned.length > 0 &&
      currentCode.length > 0 &&
      cleanScanned.replace(/^0+/, "") === currentCode.replace(/^0+/, "");

    setBlockedScanWarning({
      title: "ATENÇÃO — ARTIGO POR CONCLUIR",
      message: isSameCode
        ? "Voltou a picar o código de barras, mas este artigo ainda não foi concluído."
        : `Picou um novo produto (EAN ${cleanScanned}), mas o novo artigo NÃO foi aberto porque ainda está a preencher:`,
      productName: currentProductName,
      activeFieldLabel,
      scannedEan: cleanScanned,
    });
  };

  const showPromoField = isChecked || form.activePriceField === "promocao" || (!!form.precoPromocao && form.precoPromocao !== "");

  useEffect(() => {
    if (form.observacoes) {
      setShowObsInput(true);
    }
  }, [form.observacoes]);

  const normalizeScannedCode = (value?: string) => {
    if (!value) return "";
    return String(value).trim().replace(/[^0-9]/g, "");
  };

  const applyFoundProductToForm = (foundProduct: any, fallbackEan?: string, dictEntry?: any) => {
    setProduct(foundProduct);
    setScannedDictEntry(dictEntry || null);

    const { matched, all } = resolveScannedAlternative(foundProduct, fallbackEan, dictEntry);
    if (fallbackEan && matched && all.length > 1) {
      const idx = all.findIndex(
        (a) => a.descricao === matched.descricao && a.ean === matched.ean
      );
      setSelectedAltIndex(idx >= 0 ? idx : 0);
    } else if (!fallbackEan && all.length > 1 && foundProduct?.recolhido && foundProduct?.ean) {
      const cleanSaved = String(foundProduct.ean).trim().replace(/^0+/, "");
      const savedIdx = all.findIndex(
        (a) => a.ean && a.ean.replace(/^0+/, "") === cleanSaved
      );
      setSelectedAltIndex(savedIdx >= 0 ? savedIdx : null);
    } else {
      setSelectedAltIndex(null);
    }

    const defaultEan =
      fallbackEan
        ? String(fallbackEan)
        : (matched?.ean || foundProduct.ean || (foundProduct.codigoArtigo ? String(foundProduct.codigoArtigo) : ""));

    form.setcodigoEan(defaultEan);
    form.setNomeProduto(foundProduct.descricaoArtigo || "");
    form.setTipoMarca(foundProduct.tipoMarca || "");
    const resolvedQty =
      (!foundProduct.recolhido && fallbackEan && matched?.quantidadeLiquida)
        ? matched.quantidadeLiquida
        : (foundProduct.conteudoLiquido || matched?.quantidadeLiquida || foundProduct.quantidadeLiquida || "");
    form.setConteudoLiquido(resolvedQty);
    form.setUmv(foundProduct.umv || "");
    const initialPack = foundProduct.pack || detectPackFromDescription(foundProduct.descricaoArtigo || matched?.descricao || foundProduct.descricaoArtigoConcorrente || "");
    form.setPack(initialPack);
    setSemEtiqueta(!!foundProduct.semEtiqueta);
    
    // Auto-launch price keyboard immediately if not marked semEtiqueta
    if (!foundProduct.semEtiqueta) {
      form.setActivePriceField("prateleira");
    }
  };

  useEffect(() => {
    form.setPesoVariavel(pesoVariavel);
  }, [pesoVariavel]);

  const hasMountedFocusRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (hasMountedFocusRef.current) {
        setReloadToken((value) => value + 1);
      } else {
        hasMountedFocusRef.current = true;
      }
    }, []),
  );

  // Load product details
  useEffect(() => {
    const populateLoadedProductState = (foundProduct: any, fallbackEan: string, dictEntry?: any) => {
      applyFoundProductToForm(foundProduct, fallbackEan, dictEntry);
      const formatPrice = (val: any) => {
        if (val === undefined || val === null || val === "") return "";
        if (typeof val === "number") return val.toFixed(2);
        return String(val);
      };
      form.setPrecoPrateleira(formatPrice(foundProduct.precoRegular));
      form.setPrecoPromocao(formatPrice(foundProduct.precoPromocao));
      setIsChecked(!!foundProduct.temPromocao);
      setNaoEncontrado(!!foundProduct.naoEncontrado);
      setSemEtiqueta(!!foundProduct.semEtiqueta);
      setPesoVariavel(!!foundProduct.pesoVariavel);
      if (foundProduct.pack) {
        form.setPack(foundProduct.pack);
      }
      form.setObservacoes(foundProduct.observacoes || "");
    };

    const loadProduct = async () => {
      // 0ms fast-path when navigating directly from ListOfProducts or ScanProduct
      const instant = consumeInstantProductHandoff(
        id ? String(id) : undefined,
        ean ? String(ean) : undefined
      );
      if (instant?.product) {
        if (instant.storeContext) {
          setStoreContext({
            insignia: instant.storeContext.insignia || "",
            loja: instant.storeContext.loja || "",
            basketId: instant.storeContext.basketId || "",
          });
        } else {
          Promise.all([getSelectedInsignia(), getSelectedLoja(), getSelectedBasketId()])
            .then(([ins, lj, bId]) =>
              setStoreContext({ insignia: ins || "", loja: lj || "", basketId: bId || "" })
            )
            .catch(() => {});
        }
        const handoffProd = { ...instant.product };
        if (instant.dictEntry) {
          if (!handoffProd.descricaoArtigoConcorrente && instant.dictEntry.nome) {
            handoffProd.descricaoArtigoConcorrente = instant.dictEntry.nome;
          }
          if (!handoffProd.quantidadeLiquida && instant.dictEntry.conteudo) {
            handoffProd.quantidadeLiquida = instant.dictEntry.conteudo;
          }
        }
        populateLoadedProductState(handoffProd, ean ? String(ean) : "", instant.dictEntry);
        setLoading(false);
        return;
      }

      setProduct(null);
      form.setPrecoPrateleira("");
      form.setPrecoPromocao("");
      form.setTipoMarca("");
      form.setConteudoLiquido("");
      form.setUmv("");
      form.setPack("UN");
      form.setObservacoes("");
      form.setActivePriceField(null);
      setIsChecked(false);
      setNaoEncontrado(false);
      setSemEtiqueta(false);
      setPesoVariavel(false);

      if (!id && !ean) {
        form.setcodigoEan("");
        form.setNomeProduto("");
        setLoading(false);
        return;
      }

      setLoading(true);

      try {
        const isBarcodeScan = !!(ean && String(ean).trim().length > 0);
        // CRITICAL: When an EAN is scanned, NEVER match by an old route parameter id!
        const searchId = isBarcodeScan ? undefined : id;

        // 1. Search in local offline cache first (by id, ean, or codigoArtigo)
        const [cabazType, week, insignia, loja, basketId] = await Promise.all([
          getSelectedCabazType(),
          getSelectedWeek(),
          getSelectedInsignia(),
          getSelectedLoja(),
          getSelectedBasketId()
        ]);
        const isCabazMode = cabazType !== "livre";
        setStoreContext({ insignia: insignia || "", loja: loja || "", basketId: basketId || "" });

        let foundProduct = null;
        let dictEntry: any = null;

        if (isBarcodeScan) {
          dictEntry = await getOfflineArtigoByEan(ean);
        }

        // 0. Search in local pending collections first (if the shopper already recolheu this product in this store)
        const targetEan = String(ean || "").trim();
        const cleanTargetEan = targetEan.replace(/^0+/, "");
        const dictCod = dictEntry?.codigoArtigo ? String(dictEntry.codigoArtigo).trim() : "";
        const cleanDictCod = dictCod.replace(/^0+/, "");

        // STRICT ISOLATION: Reject barcodes belonging strictly to another competitor chain
        if (isBarcodeScan && !isEanValidForInsignia(dictEntry, insignia, targetEan)) {
          const detectedIns = formatInsigniaName(
            dictEntry?.insignias || (targetEan.startsWith("5601312") || targetEan.startsWith("5601493") ? "Continente" : targetEan.startsWith("8480000") ? "Mercadona" : targetEan.startsWith("5604260") ? "Intermarché" : "Outra Insígnia")
          );
          Alert.alert(
            "Insígnia Incompatível",
            `O código de barras ${targetEan} pertence ao ${detectedIns || "outra insígnia"} e não à loja ativa (${insignia || "Desconhecida"}).\n\nPor favor confirme a loja selecionada no ecrã inicial.`,
            [{ text: "OK", onPress: () => handleBackNavigation() }]
          );
          setLoading(false);
          return;
        }

        try {
          const pending = await getPendingCollections();
          for (const item of Object.values(pending) as any[]) {
            if (item && item.semana === week && item.insignia === insignia && item.loja === loja) {
              if (isCabazMode && !isBasketMatch(item.numeroCabaz, basketId)) continue;
              const pId = item.id !== undefined && item.id !== null ? String(item.id).trim() : "";
              const prodEan = String(item.ean || "").trim();
              const cleanProdEan = prodEan.replace(/^0+/, "");
              const prodCod = String(item.codigoArtigo || "").trim();
              const cleanProdCod = prodCod.replace(/^0+/, "");

              const matches =
                (searchId && pId && pId === String(searchId)) ||
                (isBarcodeScan && isEanValidForInsignia(dictEntry, insignia, targetEan) && (
                  (prodEan && (prodEan === targetEan || cleanProdEan === cleanTargetEan)) ||
                  (prodCod && (prodCod === targetEan || cleanProdCod === cleanTargetEan)) ||
                  (dictCod && (prodCod === dictCod || cleanProdCod === cleanDictCod))
                ));

              if (matches) {
                foundProduct = item;
                break;
              }
            }
          }
        } catch (e) {
          console.warn("Error checking pending collections in formScan:", e);
        }

        // 1. Search in local offline cache if not in pending collections
        if (!foundProduct && week && insignia && loja) {
          const cached = await getCachedProducts(week, insignia, loja, basketId);
          if (cached && Array.isArray(cached)) {
            const matchesProduct = (p: any) => {
              if (isCabazMode && !isBasketMatch(p.numeroCabaz, basketId)) return false;
              if (searchId && String(p.id) === String(searchId)) {
                return true;
              }
              if (!isBarcodeScan) return false;

              const prodEan = String(p.ean || "").trim();
              const cleanProdEan = prodEan.replace(/^0+/, "");
              const prodCod = String(p.codigoArtigo || "").trim();
              const cleanProdCod = prodCod.replace(/^0+/, "");
              const desc = String(p.descricaoArtigo || "");
              const concDesc = String(p.descricaoArtigoConcorrente || "");

              // 1. Direct EAN, secondary competitor EANs, or article code match
              if (prodEan && (prodEan === targetEan || cleanProdEan === cleanTargetEan)) return true;
              if (prodCod && (prodCod === targetEan || cleanProdCod === cleanTargetEan)) return true;
              if (p.eansConcorrente) {
                const extraEans = String(p.eansConcorrente).split(",");
                for (const rawExtra of extraEans) {
                  const trimmedExtra = rawExtra.trim();
                  if (trimmedExtra && (trimmedExtra === targetEan || trimmedExtra.replace(/^0+/, "") === cleanTargetEan)) {
                    return true;
                  }
                }
              }

              // 2. Offline dictionary bridge match (only if valid for current insignia)
              if (dictCod && (prodCod === dictCod || cleanProdCod === cleanDictCod) && isEanValidForInsignia(dictEntry, insignia, targetEan)) return true;

              // 3. Embedded CNP match in description (for parafarmacia where CNP is part of title)
              if (cleanTargetEan.length >= 6 && cleanTargetEan.length <= 8) {
                if (
                  desc.includes(targetEan) || desc.includes(cleanTargetEan) ||
                  concDesc.includes(targetEan) || concDesc.includes(cleanTargetEan)
                ) {
                  return true;
                }
              }

              return false;
            };

            // A. Search for UNCOLLECTED items first
            foundProduct = cached.find((p: any) => matchesProduct(p) && !p.recolhido && !p.naoEncontrado);

            // B. If not found among uncollected, check collected items
            if (!foundProduct) {
              foundProduct = cached.find((p: any) => matchesProduct(p));
            }

            if (foundProduct && dictEntry) {
              if (!foundProduct.descricaoArtigoConcorrente && dictEntry.nome) {
                foundProduct.descricaoArtigoConcorrente = dictEntry.nome;
              }
              if (!foundProduct.quantidadeLiquida && dictEntry.conteudo) {
                foundProduct.quantidadeLiquida = dictEntry.conteudo;
              }
            }
          }
        }

        // 2. Fallback to API if not in cache (only if searchId or barcode not mapped in dictionary)
        // Note: If dictEntry exists, we already know the article code and it wasn't in cached (not in this basket!)
        let networkUnavailable = false;
        if (!foundProduct && !dictEntry) {
          try {
            if (searchId) {
              const res = await apiFetch(`/api/cabaz/${searchId}`, { timeout: 1500, retries: 1 });
              if (res?.ok) {
                const prod = await res.json();
                if (!isCabazMode || isBasketMatch(prod.numeroCabaz, basketId)) {
                  foundProduct = prod;
                }
              }
            } else if (isBarcodeScan && week && insignia && loja) {
              const res = await apiFetch(
                `/api/cabaz/search?semana=${encodeURIComponent(week)}&insignia=${encodeURIComponent(insignia)}&loja=${encodeURIComponent(loja)}&numeroCabaz=${encodeURIComponent(basketId || "230")}&codigoArtigo=${encodeURIComponent(String(ean))}&size=5`,
                { timeout: 800, retries: 1 }
              );
              if (res?.ok) {
                const data = await res.json();
                const list = data.content || [];
                if (list.length > 0) {
                  const prod = list[0];
                  if (!isCabazMode || isBasketMatch(prod.numeroCabaz, basketId)) {
                    foundProduct = prod;
                  }
                }
              }
            }
          } catch (e) {
            networkUnavailable = true;
            console.log("Offline mode: Product search API unavailable", e);
          }
        }

        // 3. Fallback: scoped lookup by scanned EAN (strictly in active basket)
        // Skip if network is already known to be unavailable to avoid hanging offline
        if (!foundProduct && ean && !dictEntry && !networkUnavailable) {
          try {
            const normalizedEan = normalizeScannedCode(String(ean));
            if (normalizedEan.length >= 6) {
              const url = (week && basketId)
                ? `/api/cabaz/ean/${encodeURIComponent(normalizedEan)}?semana=${encodeURIComponent(week)}&numeroCabaz=${encodeURIComponent(basketId)}`
                : `/api/cabaz/ean/${encodeURIComponent(normalizedEan)}`;
              const res = await apiFetch(url, { timeout: 800, retries: 1 });
              if (res?.ok) {
                const prod = await res.json();
                if (!isCabazMode || isBasketMatch(prod.numeroCabaz, basketId)) {
                  foundProduct = prod;
                }
              }
            }
          } catch (e) {
            console.log("Fallback EAN lookup unavailable", e);
          }
        }

        // 4. Offline fallback: populate from offline dictionary ONLY in Shopping Livre mode!
        // In Cabaz Semanal, never synthesize fake products for other cabazes!
        if (!foundProduct && ean && !isCabazMode) {
          const offlineEntry = dictEntry || (await getOfflineArtigoByEan(ean));
          if (offlineEntry) {
            foundProduct = {
              id: -(Date.now()),
              semana: week || "202647",
              insignia: insignia || "",
              loja: loja || "",
              codigoArtigo: offlineEntry.codigoArtigo,
              descricaoArtigo: offlineEntry.nome || `Artigo ${offlineEntry.codigoArtigo}`,
              descricaoArtigoConcorrente: offlineEntry.nome || "",
              quantidadeLiquida: offlineEntry.conteudo || "",
              ean: String(ean).trim(),
              tipoMarca: "PROPRIA",
              umv: "UN",
              numeroCabaz: basketId || "230",
            };
          }
        }

        if (foundProduct) {
          const isCreated = Boolean(
            foundProduct.isCreatedArticle ||
            String(foundProduct.descricaoArea || "").toUpperCase() === "OUTROS" ||
            (foundProduct.id !== undefined && Number(foundProduct.id) < 0) ||
            foundProduct.descricaoSubCategoria === "Artigos Criados"
          );
          if (isCreated) {
            router.replace({
              pathname: "/newProduct",
              params: {
                id: foundProduct.id ? String(foundProduct.id) : undefined,
                ean: foundProduct.ean || foundProduct.codigoArtigo || (ean ? String(ean) : undefined),
                returnTo: returnTo || "listOfProducts",
              },
            });
            return;
          }

          populateLoadedProductState(foundProduct, ean ? String(ean) : "", dictEntry);
        } else {
          // If in Cabaz Semanal mode and an EAN was scanned:
          if (isCabazMode && isBarcodeScan) {
            const activeIsPara = isParafarmaciaBasket(basketId);
            const dictBasket = dictEntry?.numeroCabaz || dictEntry?.numero_cabaz;
            const isOtherPara = activeIsPara && dictBasket && isParafarmaciaBasket(dictBasket) && String(dictBasket).trim() !== String(basketId).trim();

            if (isOtherPara) {
              // Recognized in another parafarmacia cabaz!
              Alert.alert(
                "Artigo Fora do Cabaz",
                `O artigo scaneado (${ean}) pertence a outra parafarmácia.`,
                [
                  {
                    text: "OK",
                    onPress: () => {
                      if (returnTo === "listOfProducts") {
                        router.replace("/(drawer)/listOfProducts");
                      } else if (returnTo === "categoriesPage") {
                        router.replace("/(drawer)/categoriesPage");
                      } else {
                        router.replace({
                          pathname: "/(drawer)/scanProduct",
                          params: { scanMethod: scanMethod || "camera", returnTo },
                        });
                      }
                    },
                  },
                ],
                { cancelable: false }
              );
              return;
            } else {
              // Unrecognized in active basket -> provide option to create new article!
              form.setcodigoEan(ean ? String(ean) : "");
              form.setNomeProduto(dictEntry?.nome || "");
              setNotFoundEan(String(ean));
              setNotFoundProductName(dictEntry?.nome || "");
              setShowNotFoundModal(true);
              Keyboard.dismiss();
              return;
            }
          }

          form.setcodigoEan(ean ? String(ean) : "");
          form.setNomeProduto(dictEntry?.nome || "");
          if (ean && fromScan === "true" && !dictEntry) {
            setNotFoundEan(String(ean));
            setNotFoundProductName("");
            setShowNotFoundModal(true);
            Keyboard.dismiss();
          }
        }
      } catch (e) {
        console.error("Error loading product details:", e);
      } finally {
        setLoading(false);
      }
    };
    loadProduct();
  }, [id, ean, reloadToken]);

  // Set scanned EAN code
  useEffect(() => {
    if (ean) {
      form.setcodigoEan(String(ean));
    }
  }, [ean]);

  // Auto lookup while typing EAN in the form (useful for web/manual testing)
  useEffect(() => {
    // Skip completely when arriving from scanner, route EAN, or list item unless user explicitly opened EAN editing
    if (fromScan === "true" || ean || (id && form.activePriceField !== "ean")) return;

    const typedEan = normalizeScannedCode(form.codigoEan);

    // Avoid lookup when the field is empty or too short.
    if (!typedEan || typedEan.length < 6) {
      if (!product) {
        form.setNomeProduto("");
        form.setTipoMarca("");
        form.setConteudoLiquido("");
        form.setUmv("");
      }
      return;
    }

    const currentEan = normalizeScannedCode(String(product?.ean || ""));
    const currentArtigo = normalizeScannedCode(String(product?.codigoArtigo || ""));
    const currentScanned = normalizeScannedCode(String(ean || ""));
    if (product && (typedEan === currentEan || typedEan === currentArtigo || typedEan === currentScanned)) {
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsAutoLookupLoading(true);
        const [week, insignia, loja, basketId] = await Promise.all([
          getSelectedWeek(),
          getSelectedInsignia(),
          getSelectedLoja(),
          getSelectedBasketId()
        ]);

        let found = null;
        let dictEntry: any = await getOfflineArtigoByEan(typedEan);

        // STRICT ISOLATION: Reject barcodes belonging strictly to another competitor chain
        if (!isEanValidForInsignia(dictEntry, insignia, typedEan)) {
          const detectedIns = formatInsigniaName(
            dictEntry?.insignias || (typedEan.startsWith("5601312") || typedEan.startsWith("5601493") ? "Continente" : typedEan.startsWith("8480000") ? "Mercadona" : typedEan.startsWith("5604260") ? "Intermarché" : "Outra Insígnia")
          );
          Alert.alert(
            "Insígnia Incompatível",
            `O código de barras ${typedEan} pertence ao ${detectedIns || "outra insígnia"} e não à loja ativa (${insignia || "Desconhecida"}).`
          );
          setIsAutoLookupLoading(false);
          return;
        }

        if (week && insignia && loja) {
          const cached = await getCachedProducts(week, insignia, loja, basketId);
          if (cached && Array.isArray(cached)) {
            // A. Search for uncollected items first
            found = cached.find((p: any) => {
              const target = typedEan.trim();
              const cleanTarget = target.replace(/^0+/, "");
              const prodEan = String(p.ean || "").trim();
              const prodCod = String(p.codigoArtigo || "").trim();
              const cleanProdCod = prodCod.replace(/^0+/, "");
              
              const matches = (prodEan && (prodEan === target || prodEan === cleanTarget)) ||
                              (prodCod && (prodCod === target || cleanProdCod === cleanTarget));
              return matches && !p.recolhido && !p.naoEncontrado;
            });

            // B. If not found by direct EAN, check offline dictionary bridge
            if (!found && dictEntry?.codigoArtigo && isEanValidForInsignia(dictEntry, insignia, typedEan)) {
              const dictCod = String(dictEntry.codigoArtigo).trim();
              const cleanDictCod = dictCod.replace(/^0+/, "");
              found = cached.find((p: any) => {
                const prodCod = String(p.codigoArtigo || "").trim();
                const cleanProdCod = prodCod.replace(/^0+/, "");
                return (prodCod === dictCod || cleanProdCod === cleanDictCod) && !p.recolhido && !p.naoEncontrado;
              });
            }

            // C. Fallback to any matching item if no uncollected one exists
            if (!found) {
              found = cached.find((p: any) => {
                const target = typedEan.trim();
                const cleanTarget = target.replace(/^0+/, "");
                const prodEan = String(p.ean || "").trim();
                const prodCod = String(p.codigoArtigo || "").trim();
                const cleanProdCod = prodCod.replace(/^0+/, "");
                const dictCod = dictEntry?.codigoArtigo ? String(dictEntry.codigoArtigo).trim() : "";
                const cleanDictCod = dictCod.replace(/^0+/, "");
                
                return (prodEan && (prodEan === target || prodEan === cleanTarget)) ||
                       (prodCod && (prodCod === target || cleanProdCod === cleanTarget)) ||
                       (dictCod && (prodCod === dictCod || cleanProdCod === cleanDictCod) && isEanValidForInsignia(dictEntry, insignia, typedEan));
              });
            }

            if (found && dictEntry) {
              if (!found.descricaoArtigoConcorrente && dictEntry.nome) {
                found.descricaoArtigoConcorrente = dictEntry.nome;
              }
              if (!found.quantidadeLiquida && dictEntry.conteudo) {
                found.quantidadeLiquida = dictEntry.conteudo;
              }
            }
          }
        }

        if (found) {
          applyFoundProductToForm(found, typedEan, dictEntry);
          setNaoEncontrado(false);
          setIsAutoLookupLoading(false);
          return;
        }

        // Fallback: check offline dictionary if offline or not in cached basket
        if (!dictEntry) {
          dictEntry = await getOfflineArtigoByEan(typedEan);
        }
        if (dictEntry?.codigoArtigo) {
          const offlineFallbackItem = {
            id: -(Date.now()),
            semana: week || "offline",
            insignia: insignia || "",
            loja: loja || "",
            codigoArtigo: dictEntry.codigoArtigo,
            descricaoArtigo: dictEntry.nome || `Artigo ${dictEntry.codigoArtigo}`,
            descricaoArtigoConcorrente: dictEntry.nome || "",
            quantidadeLiquida: dictEntry.conteudo || "",
            ean: typedEan.trim(),
            recolhido: false,
          };
          applyFoundProductToForm(offlineFallbackItem, typedEan);
          setNaoEncontrado(false);
          setIsAutoLookupLoading(false);
          return;
        }

        const res = await apiFetch(`/api/cabaz/ean/${encodeURIComponent(typedEan)}`, { timeout: 800, retries: 1 });
        if (res?.ok) {
          const fetched = await res.json();
          applyFoundProductToForm(fetched, typedEan);
          setNaoEncontrado(false);
        }
      } catch (error) {
        console.log("Auto EAN lookup failed", error);
      } finally {
        setIsAutoLookupLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [form.codigoEan]);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () =>
      setKeyboardVisible(true),
    );
    const hide = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardVisible(false),
    );

    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const handleCheckboxChange = (value: boolean) => {
    setIsChecked(value);
    if (value) {
      form.setActivePriceField("promocao");
      form.scrollToPromocao();
    } else {
      form.setPrecoPromocao("");
    }
  };

  useEffect(() => {
    if (form.precoPromocao && parseFloat(form.precoPromocao.replace(",", ".")) > 0) {
      setIsChecked(true);
    } else if (!form.precoPromocao) {
      setIsChecked(false);
    }
  }, [form.precoPromocao]);

  const handleSubmit = async (bypassHeuristic: any = false, forcedReg: string | null = null, forcedPromo: string | null = null) => {
    const week = await getSelectedWeek();
    const insignia = await getSelectedInsignia();
    const loja = await getSelectedLoja();
    const basketId = await getSelectedBasketId();

    let targetProduct = product;
    if (!targetProduct) {
      const fallbackEan = (form.codigoEan || (ean ? String(ean) : "")).trim();
      if (!fallbackEan && !form.nomeProduto) {
        Alert.alert("Atenção", "Nenhum artigo selecionado para guardar.");
        return;
      }
      targetProduct = {
        id: -Date.now(),
        semana: week || "202647",
        insignia: insignia || "",
        loja: loja || "",
        ean: fallbackEan,
        codigoArtigo: fallbackEan,
        descricaoArtigo: form.nomeProduto || (fallbackEan ? `Artigo ${fallbackEan}` : "Artigo"),
        descricaoArtigoConcorrente: form.nomeProduto || "",
        quantidadeLiquida: form.conteudoLiquido || "",
        tipoMarca: form.tipoMarca || "PROPRIA",
        umv: form.umv || "UN",
        pack: form.pack || "UN",
        numeroCabaz: basketId || "230",
        recolhido: false,
      };
      setProduct(targetProduct);
    }

    let updatedProduct: any;
    let confirmMsg = "";

    if (naoEncontrado) {
      updatedProduct = {
        ...(targetProduct || {}),
        recolhido: true,
        dataRecolha: new Date().toISOString(),
        naoEncontrado: true,
        precoRegular: null,
        precoPromocao: null,
        temPromocao: false,
        observacoes: form.observacoes,
        semana: week || targetProduct?.semana || "202647",
        insignia: insignia || targetProduct?.insignia || "",
        loja: loja || targetProduct?.loja || "",
        numeroCabaz: basketId || targetProduct?.numeroCabaz || "230",
      };
      confirmMsg =
        "O artigo será marcado como NÃO ENCONTRADO e removido da lista.";
    } else if (semEtiqueta) {
      updatedProduct = {
        ...(targetProduct || {}),
        recolhido: true,
        dataRecolha: new Date().toISOString(),
        semEtiqueta: true,
        naoEncontrado: false,
        precoRegular: null,
        precoPromocao: null,
        temPromocao: false,
        observacoes: form.observacoes,
        tipoMarca: form.tipoMarca || targetProduct?.tipoMarca || "PROPRIA",
        conteudoLiquido: form.conteudoLiquido || targetProduct?.quantidadeLiquida || "",
        umv: form.umv || targetProduct?.umv || "UN",
        pack: form.pack || targetProduct?.pack || "UN",
        pesoVariavel: pesoVariavel,
        cabazSemanalId: targetProduct?.id,
        semana: week || targetProduct?.semana || "202647",
        insignia: insignia || targetProduct?.insignia || "",
        loja: loja || targetProduct?.loja || "",
        numeroCabaz: basketId || targetProduct?.numeroCabaz || "230",
      };
      confirmMsg = "O artigo será marcado como SEM ETIQUETA.";
    } else {
      const rawReg = forcedReg !== null ? forcedReg : (form.precoPrateleira || "");
      const rawPromo = forcedPromo !== null ? forcedPromo : (form.precoPromocao || "");
      
      if (!bypassHeuristic && !naoEncontrado) {
        let blockReg = false;
        let blockPromo = false;

        const precoRegNum = parseFloat(rawReg.replace(",", "."));
        if (!isNaN(precoRegNum) && targetProduct.historicoReg) {
            try {
                let hStr = targetProduct.historicoReg;
                const histReg = typeof hStr === "string" ? JSON.parse(hStr) : hStr;
                if (Array.isArray(histReg) && histReg.length > 0 && !histReg.includes(precoRegNum)) {
                    blockReg = true;
                }
            } catch(e) {}
        }
        
        const precoPromoNum = parseFloat(rawPromo.replace(",", "."));
        if (isChecked && !isNaN(precoPromoNum) && targetProduct.historicoPromo) {
            try {
                let hStr = targetProduct.historicoPromo;
                const histPromo = typeof hStr === "string" ? JSON.parse(hStr) : hStr;
                if (Array.isArray(histPromo) && histPromo.length > 0 && !histPromo.includes(precoPromoNum)) {
                    blockPromo = true;
                }
            } catch(e) {}
        }

        if (blockReg || blockPromo) {
           let msgParts = [];
           if (blockReg) msgParts.push(precoRegNum + '€ (Normal)');
           if (blockPromo) msgParts.push(precoPromoNum + '€ (Promoção)');
           
           const alertMsg = `Por favor verifique o preço introduzido pois não consta na lista de preços levantados nas ultimas 7 semanas! Confirmas o novo valor de: ${msgParts.join(' e ')}?`;
           if (Platform.OS === "web") {
              if (!window.confirm(alertMsg)) {
                setTimeout(() => {
                  form.setActivePriceField("prateleira");
                }, 150);
                return;
              }
           } else {
              Alert.alert(
                "Atenção - Preço Suspeito!",
                alertMsg,
                [
                  { 
                    text: "Corrigir", 
                    style: "cancel",
                    onPress: () => {
                      setTimeout(() => {
                        form.setActivePriceField("prateleira");
                      }, 150);
                    }
                  },
                  { text: "Confirmar", onPress: () => handleSubmit(true, forcedReg, forcedPromo) }
                ]
              );
              return;
           }
        }
      }



      if (!bypassHeuristic) {
        const checkHeuristic = (rawVal: string, valName: string) => {
          if (!rawVal.includes(",") && !rawVal.includes(".")) {
             const num = parseFloat(rawVal);
             if (num >= 20) {
                return { hasError: true, num, rawVal, name: valName };
             }
          }
          return { hasError: false, num: 0, rawVal: "", name: "" };
        };

        const heurReg = checkHeuristic(rawReg, "prateleira");
        const heurPromo = checkHeuristic(rawPromo, "promoção");
        const heur = heurReg.hasError ? heurReg : (heurPromo.hasError ? heurPromo : null);

        if (heur) {
          const correctVal = (heur.num / 100).toFixed(2).replace(".", ",");
          if (Platform.OS !== "web") {
            Alert.alert(
              "Atenção - Preço Elevado!", 
              `Inseriu ${heur.num}€ no preço de ${heur.name}.\n\nEsqueceu-se da vírgula e queria dizer ${correctVal}€?`,
              [
                { 
                  text: "Corrigir", 
                  style: "cancel",
                  onPress: () => {
                    setTimeout(() => {
                      form.setActivePriceField("prateleira");
                    }, 150);
                  }
                },
                { 
                  text: "Confirmar", 
                  onPress: () => handleSubmit(true, forcedReg, forcedPromo) 
                }
              ]
            );
          } else {
            if (window.confirm(`Inseriu ${heur.num}€ no preço de ${heur.name}.\n\nEsqueceu-se da vírgula e queria dizer ${correctVal}€?\n\nOK para Confirmar ou Cancelar para Corrigir.`)) {
               handleSubmit(true, forcedReg, forcedPromo);
            } else {
               setTimeout(() => {
                 form.setActivePriceField("prateleira");
               }, 150);
            }
          }
          return;
        }
      }

      const regPrice = rawReg
        ? parseFloat(rawReg.replace(",", "."))
        : 0;
      const parsedPromoPrice = rawPromo
        ? parseFloat(rawPromo.replace(",", "."))
        : 0;

      const isPromoActive = isChecked || (!isNaN(parsedPromoPrice) && parsedPromoPrice > 0.01);
      const promoPrice = isPromoActive ? parsedPromoPrice : 0;

      if (regPrice <= 0 && promoPrice <= 0) {
        const errorMsg = "Preço inválido! Insira o preço de prateleira ou o preço de promoção.";
        if (Platform.OS === "web") {
          alert(errorMsg);
        } else {
          Alert.alert("Erro", errorMsg);
        }
        setTimeout(() => {
          form.setActivePriceField("prateleira");
        }, 150);
        return;
      }

      if (regPrice > 0 && regPrice <= 0.01) {
        const errorMsg = "Preço inválido! O preço de prateleira deve ser maior que 0.01 €.";
        if (Platform.OS === "web") {
          alert(errorMsg);
        } else {
          Alert.alert("Erro", errorMsg);
        }
        return;
      }

      if (isPromoActive && promoPrice <= 0.01) {
        const errorMsg = "Preço inválido! O preço de promoção deve ser maior que 0.01 €.";
        if (Platform.OS === "web") {
          alert(errorMsg);
        } else {
          Alert.alert("Erro", errorMsg);
        }
        return;
      }

      if (regPrice > 0 && isPromoActive && promoPrice >= regPrice) {
        const errorMsg = "Erro: O preço de promoção deve ser inferior ao preço normal.";
        if (Platform.OS === "web") {
          alert(errorMsg);
        } else {
          Alert.alert("Erro", errorMsg);
        }
        return;
      }

      updatedProduct = {
        ...(targetProduct || {}),
        ean: form.codigoEan || targetProduct?.ean || "",
        precoRegular: regPrice > 0 ? regPrice : null,
        precoPromocao: isPromoActive && promoPrice > 0 ? promoPrice : null,
        temPromocao: isPromoActive,
        tipoMarca: form.tipoMarca || targetProduct?.tipoMarca || "PROPRIA",
        conteudoLiquido: form.conteudoLiquido || targetProduct?.conteudoLiquido || targetProduct?.quantidadeLiquida || "",
        umv: form.umv || targetProduct?.umv || "UN",
        pack: form.pack || targetProduct?.pack || "UN",
        observacoes: form.observacoes || "",
        pesoVariavel: pesoVariavel,
        cabazSemanalId: (targetProduct?.numeroCabaz && basketId && String(targetProduct.numeroCabaz) !== String(basketId) && ["181", "182", "183", "184", "185", "186"].includes(String(basketId))) ? undefined : targetProduct?.id,
        recolhido: true,
        dataRecolha: new Date().toISOString(),
        naoEncontrado: false,
        semEtiqueta: false,
        semana: week || targetProduct?.semana || "202647",
        insignia: insignia || targetProduct?.insignia || "",
        loja: loja || targetProduct?.loja || "",
        numeroCabaz: basketId || targetProduct?.numeroCabaz || "230",
      };

      const priceMsg = isPromoActive
        ? `${regPrice > 0 ? `Prateleira: ${regPrice.toFixed(2)}€ | ` : ""}Promoção: ${promoPrice.toFixed(2)}€`
        : `Prateleira: ${regPrice.toFixed(2)}€`;
      confirmMsg = `Preço levantado: ${priceMsg}`;
    }

    const saveAction = async () => {
      // Calculate changes for weekly progress stats cache in background (non-blocking)
      const wasCollected = !!targetProduct?.recolhido;
      const isCollected = true; // since it is being saved as collected/naoEncontrado
      updateWeeklyStatsCache(updatedProduct.semana, wasCollected, isCollected).catch(() => {});

      // Save locally offline (instant in-memory + fast sqlite record)
      await saveCollectionLocally(updatedProduct);
      recordArticleCollectionGps();

      if (fromScan === "true") {
        router.replace({
          pathname: "/scanProduct",
          params: { scanMethod: scanMethod || "camera", returnTo: returnTo }
        });
      } else {
        router.replace("/(drawer)/listOfProducts");
      }
    };

    await saveAction();
  };

  const handleBackNavigation = async () => {
    if (returnTo === "listOfProducts") {
      router.replace("/(drawer)/listOfProducts");
      return;
    }
    if (returnTo === "categoriesPage") {
      router.replace("/(drawer)/categoriesPage");
      return;
    }
    const catFilter = await getSelectedCategoryFilter();
    const cat = await getSelectedCategory();
    if (catFilter || cat) {
      router.replace("/(drawer)/listOfProducts");
      return;
    }
    if (fromScan === "true") {
      router.replace({
        pathname: "/scanProduct",
        params: { scanMethod: scanMethod || "camera", returnTo: returnTo }
      });
      return;
    }
    router.replace("/(drawer)/listOfProducts");
  };

  useFocusEffect(
    useCallback(() => {
      const onBackPress = () => {
        handleBackNavigation();
        return true;
      };

      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        onBackPress
      );

      return () => subscription.remove();
    }, [fromScan, scanMethod, returnTo])
  );

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView edges={["bottom"]} style={{ flex: 1, backgroundColor: COLORS.white }}>
      <View
        style={{
          backgroundColor: COLORS.primary,
          paddingTop: Platform.OS === "android" ? 4 : 8,
        }}
      >
        <View style={[GLOBAL_STYLES.navbar, { height: 50 }]}>
          <TouchableOpacity
            style={GLOBAL_STYLES.menuIcon}
            onPress={handleBackNavigation}
          >
            <Ionicons
              name="arrow-back"
              size={FONT_SIZE.xlarge}
              color={COLORS.white}
            />
          </TouchableOpacity>

          <View style={GLOBAL_STYLES.logoNavbarContainer}>
            <Image
              source={require("@/assets/images/promo_scanner.png")}
              style={{ width: 160, height: 32, resizeMode: "contain" }}
            />
          </View>

          <TouchableOpacity
            style={{
              width: 50,
              justifyContent: "center",
              alignItems: "flex-end",
            }}
            onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
          >
            <Ionicons
              name="menu"
              size={FONT_SIZE.xlarge}
              color={COLORS.white}
            />
          </TouchableOpacity>
        </View>

        {storeContext && storeContext.insignia ? (
          <View
            style={{
              backgroundColor: "rgba(0, 0, 0, 0.18)",
              paddingVertical: 3,
              paddingHorizontal: 12,
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "row",
            }}
          >
            <Ionicons name="storefront" size={13} color="#A7F3D0" style={{ marginRight: 5 }} />
            <Text
              style={{
                color: "#FFFFFF",
                fontSize: 12.5,
                fontWeight: "700",
                letterSpacing: 0.4,
              }}
              numberOfLines={1}
            >
              {storeContext.insignia.toUpperCase()} — {storeContext.loja}
            </Text>
          </View>
        ) : null}
      </View>
      <ScrollView
        ref={form.scrollRef}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        style={{ paddingHorizontal: 12, paddingTop: 5, width: "100%", flex: 1, backgroundColor: "#F7F9F6" }}
        contentContainerStyle={{
          paddingBottom: form.activePriceField !== null
            ? 220
            : keyboardVisible
            ? Platform.OS === "ios"
              ? 180
              : 220
            : 20,
        }}
      >
        {/* EAN Code Row (Single EAN at the top, centered) */}
        <View style={{ flexDirection: "row", width: "100%", marginTop: 0, alignItems: "center", justifyContent: "space-between" }}>
          <TouchableOpacity
            delayPressIn={0}
            style={[
              GLOBAL_STYLES.backgroundFormTextInput,
              {
                width: "81.5%",
                height: 36,
                borderRadius: 9,
                backgroundColor: form.activePriceField === "ean" ? "#F3FAEA" : COLORS.white,
                borderColor: form.activePriceField === "ean" ? COLORS.primary : "#DCE4D5",
                borderWidth: form.activePriceField === "ean" ? 1.6 : 1,
                paddingHorizontal: 10,
                justifyContent: "center",
              },
            ]}
            onPress={() => {
              Keyboard.dismiss();
              form.setActivePriceField("ean");
            }}
            activeOpacity={0.75}
          >
            <Ionicons name="barcode-outline" size={16} color={COLORS.primary} style={{ marginRight: 4 }} />
            <TextInput
              value={form.codigoEan}
              editable={false}
              pointerEvents="none"
              showSoftInputOnFocus={false}
              placeholder="Código EAN"
              placeholderTextColor="#94A3B8"
              style={[
                GLOBAL_STYLES.textInputForm,
                {
                  width: "100%",
                  fontSize: 15.5,
                  fontWeight: "700",
                  color: "#111827",
                  textAlign: "center",
                  paddingRight: 16,
                },
              ]}
            />
          </TouchableOpacity>
          {isAutoLookupLoading && (
            <View style={{ justifyContent: "center", alignItems: "center", marginLeft: 4 }}>
              <ActivityIndicator size="small" color={COLORS.primary} />
            </View>
          )}
          <TouchableOpacity
            delayPressIn={0}
            style={[
              GLOBAL_STYLES.button,
              {
                width: "16.5%",
                height: 36,
                borderRadius: 9,
                backgroundColor: COLORS.primary,
                justifyContent: "center",
                alignItems: "center",
                alignSelf: "center",
              },
            ]}
            onPress={() => {
              router.push("/scanProduct");
            }}
          >
            <Ionicons name="barcode-sharp" size={21} color={COLORS.white} />
          </TouchableOpacity>
        </View>

        {/* Product Description Block — Centered PD & Competitor Descriptors */}
        <View
          style={{
            width: "100%",
            backgroundColor: COLORS.white,
            borderColor: "#E1E8DA",
            borderWidth: 1,
            borderRadius: 11,
            paddingVertical: 6,
            paddingHorizontal: 10,
            marginTop: 5,
            alignItems: "center",
            shadowColor: "#1F2937",
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: 0.035,
            shadowRadius: 2,
            elevation: 1,
          }}
        >
          {product ? (
            <>
              <Text
                style={{
                  width: "100%",
                  color: "#111827",
                  textAlign: "center",
                  fontSize:
                    (product.descricaoArtigo?.length || 0) > 60
                      ? 15
                      : (product.descricaoArtigo?.length || 0) > 42
                      ? 17
                      : 19,
                  fontWeight: "700",
                  lineHeight:
                    (product.descricaoArtigo?.length || 0) > 60
                      ? 18.5
                      : (product.descricaoArtigo?.length || 0) > 42
                      ? 21
                      : 23,
                }}
              >
                {product.descricaoArtigo}
              </Text>
              {(() => {
                const { matched: scannedMatchedAlt, all: allCompAlts } = resolveScannedAlternative(
                  product,
                  ean ? String(ean) : null,
                  scannedDictEntry
                );
                const hasMultipleAlts = allCompAlts.length > 1;
                const isDirectBarcodeMatch = !!(ean && hasMultipleAlts && scannedMatchedAlt);

                if (allCompAlts.length === 0 && !product.descricaoArtigoConcorrente) {
                  return null;
                }

                // Case A: Scanned a specific barcode among multiple regional alternatives -> show ONLY the scanned product cleanly centered
                if (isDirectBarcodeMatch && scannedMatchedAlt) {
                  const singleDesc = scannedMatchedAlt.descricao;
                  return (
                    <View
                      style={{
                        backgroundColor: "#F3F8FD",
                        borderColor: "#CCE0F5",
                        borderWidth: 1,
                        borderRadius: 8,
                        paddingVertical: 3.5,
                        paddingHorizontal: 8,
                        marginTop: 4,
                        width: "100%",
                        alignItems: "center",
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginBottom: 1 }}>
                        <Ionicons name="storefront-outline" size={12} color={COLORS.primary} style={{ marginRight: 4 }} />
                        <Text
                          style={{
                            color: COLORS.primary,
                            fontSize: 10.5,
                            fontWeight: "700",
                            textTransform: "uppercase",
                            letterSpacing: 0.4,
                          }}
                        >
                          Artigo Concorrente  •  1 de {allCompAlts.length} opções
                        </Text>
                      </View>
                      <Text
                        style={{
                          width: "100%",
                          color: "#1E293B",
                          fontSize: singleDesc.length > 55 ? 14.5 : singleDesc.length > 40 ? 15.5 : 16,
                          fontWeight: "700",
                          textAlign: "center",
                          lineHeight: singleDesc.length > 55 ? 18 : singleDesc.length > 40 ? 19.5 : 20.5,
                        }}
                      >
                        {singleDesc}
                      </Text>
                    </View>
                  );
                }

                // Case B: Opened from List (no specific barcode matched) and 2+ regional alternatives exist -> show all compact, centered & selectable
                if (hasMultipleAlts) {
                  const hasDistinctMetadata = allCompAlts.some((a) => !!a.ean || !!a.quantidadeLiquida);
                  return (
                    <View
                      style={{
                        backgroundColor: "#F3F8FD",
                        borderColor: "#CCE0F5",
                        borderWidth: 1,
                        borderRadius: 8,
                        paddingVertical: 4,
                        paddingHorizontal: 8,
                        marginTop: 4,
                        width: "100%",
                        alignItems: "center",
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginBottom: 2 }}>
                        <Ionicons name="storefront-outline" size={12} color={COLORS.primary} style={{ marginRight: 4 }} />
                        <Text
                          style={{
                            color: COLORS.primary,
                            fontSize: 10.5,
                            fontWeight: "700",
                            textTransform: "uppercase",
                            letterSpacing: 0.4,
                          }}
                        >
                          Artigos Concorrentes ({allCompAlts.length})
                          {hasDistinctMetadata ? "  •  Toque para escolher" : ""}
                        </Text>
                      </View>
                      {allCompAlts.map((alt, idx) => {
                        const isSelected = selectedAltIndex === idx;
                        return (
                          <TouchableOpacity
                            key={`${alt.ean || idx}-${alt.descricao}`}
                            delayPressIn={0}
                            activeOpacity={hasDistinctMetadata ? 0.7 : 1}
                            disabled={!hasDistinctMetadata}
                            onPress={() => {
                              setSelectedAltIndex(idx);
                              if (alt.ean) {
                                form.setcodigoEan(alt.ean);
                              }
                              if (alt.quantidadeLiquida) {
                                form.setConteudoLiquido(alt.quantidadeLiquida);
                              }
                            }}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "center",
                              width: "100%",
                              paddingVertical: 2.5,
                              paddingHorizontal: 6,
                              marginTop: idx === 0 ? 0 : 2,
                              borderRadius: 6,
                              backgroundColor: isSelected ? "rgba(107, 148, 53, 0.14)" : "transparent",
                            }}
                          >
                            {hasDistinctMetadata ? (
                              <Ionicons
                                name={isSelected ? "checkmark-circle" : "ellipse-outline"}
                                size={14}
                                color={isSelected ? COLORS.primary : "#64748B"}
                                style={{ marginRight: 5 }}
                              />
                            ) : null}
                            <Text
                              style={{
                                flexShrink: 1,
                                color: "#1E293B",
                                fontSize: 14.5,
                                lineHeight: 18,
                                fontWeight: isSelected ? "800" : "700",
                                textAlign: "center",
                              }}
                              numberOfLines={allCompAlts.length > 2 ? 1 : 2}
                            >
                              {alt.descricao}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  );
                }

                // Case C: Single competitor description (centered)
                const singleCompDesc = allCompAlts[0]?.descricao || product.descricaoArtigoConcorrente;
                return (
                  <View
                    style={{
                      backgroundColor: "#F3F8FD",
                      borderColor: "#CCE0F5",
                      borderWidth: 1,
                      borderRadius: 8,
                      paddingVertical: 3.5,
                      paddingHorizontal: 8,
                      marginTop: 4,
                      width: "100%",
                      alignItems: "center",
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginBottom: 1 }}>
                      <Ionicons name="storefront-outline" size={12} color={COLORS.primary} style={{ marginRight: 4 }} />
                      <Text
                        style={{
                          color: COLORS.primary,
                          fontSize: 10.5,
                          fontWeight: "700",
                          textTransform: "uppercase",
                          letterSpacing: 0.4,
                        }}
                      >
                        Artigo Concorrente
                      </Text>
                    </View>
                    <Text
                      style={{
                        width: "100%",
                        color: "#1E293B",
                        fontSize:
                          singleCompDesc.length > 55
                            ? 14.5
                            : singleCompDesc.length > 40
                            ? 15.5
                            : 16,
                        fontWeight: "700",
                        textAlign: "center",
                        lineHeight:
                          singleCompDesc.length > 55
                            ? 18
                            : singleCompDesc.length > 40
                            ? 19.5
                            : 20.5,
                      }}
                    >
                      {singleCompDesc}
                    </Text>
                  </View>
                );
              })()}
            </>
          ) : (
            <Text style={{ width: "100%", textAlign: "center", fontSize: 16, fontWeight: "600", color: "#111827" }}>
              {form.nomeProduto || "Nenhum produto selecionado"}
            </Text>
          )}
        </View>

        {/* Observações - Compact trigger / input */}
        <View style={{ marginTop: 3, width: "100%" }}>
          {!showObsInput && !form.observacoes ? (
            <TouchableOpacity
              delayPressIn={0}
              onPress={() => setShowObsInput(true)}
              style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 2 }}
              activeOpacity={0.7}
            >
              <Ionicons name="create-outline" size={14} color={COLORS.primary} />
              <Text style={{ color: COLORS.primary, fontSize: 13, fontWeight: "600", marginLeft: 4 }}>
                + Adicionar Observação
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={{ width: "100%", backgroundColor: COLORS.white, borderRadius: 9, padding: 8, borderWidth: 1, borderColor: "#E2E8DF" }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                <Text style={{ fontSize: 11, fontWeight: "700", color: COLORS.gray, letterSpacing: 0.5 }}>OBSERVAÇÕES</Text>
                <TouchableOpacity onPress={() => { form.setObservacoes(""); setShowObsInput(false); Keyboard.dismiss(); }}>
                  <Text style={{ fontSize: 12, color: "#DC2626", fontWeight: "600" }}>Limpar</Text>
                </TouchableOpacity>
              </View>
              <View style={[GLOBAL_STYLES.backgroundFormTextInput, { height: 38, paddingHorizontal: 8, borderColor: "#DCE4D5", borderRadius: 8 }]}>
                <TextInput
                  ref={form.observacoesRef}
                  onChangeText={form.setObservacoes}
                  editable={true}
                  value={form.observacoes}
                  placeholder="Insira observações..."
                  placeholderTextColor="#94A3B8"
                  style={[GLOBAL_STYLES.textInputForm, { fontSize: 14.5 }]}
                  returnKeyType="done"
                  blurOnSubmit={true}
                  onSubmitEditing={() => {
                    Keyboard.dismiss();
                    form.observacoesRef.current?.blur();
                  }}
                />
              </View>
            </View>
          )}
        </View>

        {/* Tactile 2x2 Option Pills: NÃO DISP | SEM ETIQ / PESO VAR | PROMOÇÃO */}
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "space-between",
            rowGap: 5,
            marginTop: 5,
          }}
        >
          {/* 1. Não Disponível */}
          <TouchableOpacity
            delayPressIn={0}
            activeOpacity={0.75}
            onPress={() => {
              const val = !naoEncontrado;
              setNaoEncontrado(val);
              if (val) {
                setSemEtiqueta(false);
                Alert.alert(
                  "Atenção",
                  "O artigo será marcado como não encontrado e removido da lista de levantamentos, sem enviar preços.",
                );
              }
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              width: "48.6%",
              height: 33,
              paddingHorizontal: 8,
              borderRadius: 8,
              borderWidth: 1,
              backgroundColor: naoEncontrado ? "#FEF2F2" : COLORS.white,
              borderColor: naoEncontrado ? "#F87171" : "#E2E8E0",
            }}
          >
            <Checkbox
              value={naoEncontrado}
              onValueChange={(val) => {
                setNaoEncontrado(val);
                if (val) {
                  setSemEtiqueta(false);
                  Alert.alert(
                    "Atenção",
                    "O artigo será marcado como não encontrado e removido da lista de levantamentos, sem enviar preços.",
                  );
                }
              }}
              color={naoEncontrado ? "#DC2626" : undefined}
              style={{ width: 17, height: 17, borderRadius: 4 }}
            />
            <Text style={{ marginLeft: 6, fontSize: 12.5, fontWeight: "700", color: naoEncontrado ? "#DC2626" : "#1F2937" }}>
              NÃO DISP.
            </Text>
          </TouchableOpacity>

          {/* 2. Sem Etiqueta */}
          <TouchableOpacity
            delayPressIn={0}
            activeOpacity={0.75}
            onPress={() => {
              const val = !semEtiqueta;
              setSemEtiqueta(val);
              if (val) {
                setNaoEncontrado(false);
                form.setPrecoPrateleira("");
                form.setPrecoPromocao("");
                setIsChecked(false);
                form.setActivePriceField(null);
              }
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              width: "48.6%",
              height: 33,
              paddingHorizontal: 8,
              borderRadius: 8,
              borderWidth: 1,
              backgroundColor: semEtiqueta ? "#FFFBEB" : COLORS.white,
              borderColor: semEtiqueta ? "#FBBF24" : "#E2E8E0",
            }}
          >
            <Checkbox
              value={semEtiqueta}
              onValueChange={(val) => {
                setSemEtiqueta(val);
                if (val) {
                  setNaoEncontrado(false);
                  form.setPrecoPrateleira("");
                  form.setPrecoPromocao("");
                  setIsChecked(false);
                  form.setActivePriceField(null);
                }
              }}
              color={semEtiqueta ? "#D97706" : undefined}
              style={{ width: 17, height: 17, borderRadius: 4 }}
            />
            <Text style={{ marginLeft: 6, fontSize: 12.5, fontWeight: "700", color: semEtiqueta ? "#B45309" : "#1F2937" }}>
              SEM ETIQ.
            </Text>
          </TouchableOpacity>

          {/* 3. Peso Variável */}
          <TouchableOpacity
            delayPressIn={0}
            activeOpacity={0.75}
            onPress={() => {
              Keyboard.dismiss();
              const val = !pesoVariavel;
              setPesoVariavel(val);
              if (val) {
                if (!form.conteudoLiquido && (product?.quantidadeLiquida || product?.conteudoLiquido)) {
                  form.setConteudoLiquido(String(product?.conteudoLiquido || product?.quantidadeLiquida));
                }
                form.setActivePriceField("conteudoLiquido");
              } else {
                form.setActivePriceField(null);
              }
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              width: "48.6%",
              height: 33,
              paddingHorizontal: 8,
              borderRadius: 8,
              borderWidth: 1,
              backgroundColor: pesoVariavel ? "#F2F9E8" : COLORS.white,
              borderColor: pesoVariavel ? COLORS.secondary : "#E2E8E0",
            }}
          >
            <Checkbox
              value={pesoVariavel}
              onValueChange={(val) => {
                Keyboard.dismiss();
                setPesoVariavel(val);
                if (val) {
                  if (!form.conteudoLiquido && (product?.quantidadeLiquida || product?.conteudoLiquido)) {
                    form.setConteudoLiquido(String(product?.conteudoLiquido || product?.quantidadeLiquida));
                  }
                  form.setActivePriceField("conteudoLiquido");
                } else {
                  form.setActivePriceField(null);
                }
              }}
              color={pesoVariavel ? COLORS.primary : undefined}
              style={{ width: 17, height: 17, borderRadius: 4 }}
            />
            <Text
              style={{
                flex: 1,
                marginLeft: 6,
                fontSize: 12.5,
                fontWeight: "700",
                color: pesoVariavel ? COLORS.darkPrimary : "#1F2937",
              }}
              numberOfLines={1}
            >
              {`PESO VAR.${form.umv ? " (" + form.umv + ")" : ""}`}
            </Text>
          </TouchableOpacity>

          {/* 4. Em Promoção */}
          <TouchableOpacity
            delayPressIn={0}
            activeOpacity={0.75}
            disabled={semEtiqueta}
            onPress={() => !semEtiqueta && handleCheckboxChange(!isChecked)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              width: "48.6%",
              height: 33,
              paddingHorizontal: 8,
              borderRadius: 8,
              borderWidth: 1,
              backgroundColor: isChecked && !semEtiqueta ? "#F2F9E8" : COLORS.white,
              borderColor: isChecked && !semEtiqueta ? COLORS.secondary : "#E2E8E0",
              opacity: semEtiqueta ? 0.55 : 1,
            }}
          >
            <Checkbox
              disabled={semEtiqueta}
              value={isChecked}
              onValueChange={(val) => !semEtiqueta && handleCheckboxChange(val)}
              color={isChecked ? COLORS.primary : undefined}
              style={{ width: 17, height: 17, borderRadius: 4 }}
            />
            <Text style={{ marginLeft: 6, fontSize: 12.5, fontWeight: "700", color: semEtiqueta ? COLORS.gray : isChecked ? COLORS.darkPrimary : "#1F2937" }}>
              PROMOÇÃO
            </Text>
          </TouchableOpacity>
        </View>

        {/* Prices Row: PREÇO NORMAL | PREÇO PROMOÇÃO */}
        {!naoEncontrado && !semEtiqueta && (
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 7 }}>
            <View style={{ width: showPromoField ? "48.6%" : "100%" }}>
              <Text
                style={{
                  color: form.activePriceField === "prateleira" ? COLORS.primary : "#374151",
                  fontSize: 12,
                  fontWeight: "700",
                  letterSpacing: 0.3,
                  marginBottom: 3,
                }}
              >
                PREÇO NORMAL
              </Text>
              <TouchableOpacity
                delayPressIn={0}
                activeOpacity={0.75}
                onPress={() => {
                  form.setActivePriceField("prateleira");
                }}
              >
                <View
                  style={[
                    GLOBAL_STYLES.backgroundFormTextInput,
                    {
                      height: 43,
                      borderRadius: 9,
                      backgroundColor: form.activePriceField === "prateleira" ? "#F3FAEA" : COLORS.white,
                      borderColor: form.activePriceField === "prateleira" ? COLORS.primary : "#DCE4D5",
                      borderWidth: form.activePriceField === "prateleira" ? 1.8 : 1,
                    },
                  ]}
                >
                  <TextInput
                    value={form.precoPrateleira}
                    placeholder="0.00"
                    placeholderTextColor="#94A3B8"
                    editable={false}
                    pointerEvents="none"
                    style={[GLOBAL_STYLES.textInputForm, { fontSize: 16.5, fontWeight: "700", color: "#111827" }]}
                  />
                  <Text style={{ fontSize: 14, fontWeight: "700", color: form.activePriceField === "prateleira" ? COLORS.primary : "#94A3B8" }}>
                    €
                  </Text>
                </View>
              </TouchableOpacity>
            </View>

            {showPromoField && (
              <View style={{ width: "48.6%" }}>
                <Text
                  style={{
                    color: form.activePriceField === "promocao" ? COLORS.primary : "#374151",
                    fontSize: 12,
                    fontWeight: "700",
                    letterSpacing: 0.3,
                    marginBottom: 3,
                  }}
                >
                  PREÇO PROMOÇÃO
                </Text>
                <TouchableOpacity
                  delayPressIn={0}
                  activeOpacity={0.75}
                  onPress={() => {
                    form.setActivePriceField("promocao");
                  }}
                >
                  <View
                    style={[
                      GLOBAL_STYLES.backgroundFormTextInput,
                      {
                        height: 43,
                        borderRadius: 9,
                        backgroundColor: form.activePriceField === "promocao" ? "#F3FAEA" : COLORS.white,
                        borderColor: form.activePriceField === "promocao" ? COLORS.primary : "#DCE4D5",
                        borderWidth: form.activePriceField === "promocao" ? 1.8 : 1,
                      },
                    ]}
                  >
                    <TextInput
                      value={form.precoPromocao}
                      placeholder="0.00"
                      placeholderTextColor="#94A3B8"
                      editable={false}
                      pointerEvents="none"
                      style={[GLOBAL_STYLES.textInputForm, { fontSize: 16.5, fontWeight: "700", color: "#111827" }]}
                    />
                    <Text style={{ fontSize: 14, fontWeight: "700", color: form.activePriceField === "promocao" ? COLORS.primary : "#94A3B8" }}>
                      €
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}

        {/* Brand details: TIPO MARCA | UMV */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 11, zIndex: 12 }}>
          {/* Tipo de Marca */}
          <View style={{ width: "48.6%" }}>
            <Text style={{ color: "#374151", fontSize: 12, fontWeight: "700", letterSpacing: 0.3, marginBottom: 3 }}>
              TIPO DE MARCA
            </Text>
            <TouchableOpacity
              delayPressIn={0}
              onPress={() => {
                Keyboard.dismiss();
                setUmvDropdownOpen(false);
                setPackDropdownOpen(false);
                setTipoMarcaDropdownOpen(!tipoMarcaDropdownOpen);
              }}
              activeOpacity={0.7}
            >
              <View
                style={[
                  GLOBAL_STYLES.backgroundFormTextInput,
                  {
                    justifyContent: "space-between",
                    height: 43,
                    paddingHorizontal: 10,
                    borderRadius: 9,
                    borderColor: tipoMarcaDropdownOpen ? COLORS.primary : "#DCE4D5",
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 14.5,
                    fontWeight: "600",
                    color: form.tipoMarca ? "#111827" : "#94A3B8",
                  }}
                  numberOfLines={1}
                >
                  {form.tipoMarca || "Selecione..."}
                </Text>
                <Ionicons
                  name={tipoMarcaDropdownOpen ? "chevron-up" : "chevron-down"}
                  size={17}
                  color={COLORS.primary}
                />
              </View>
            </TouchableOpacity>

            {tipoMarcaDropdownOpen && (
              <View
                style={{
                  backgroundColor: COLORS.white,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: "#CCC",
                  marginTop: 4,
                  padding: 2,
                  elevation: 6,
                  shadowColor: "#000",
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.15,
                  shadowRadius: 4,
                }}
              >
                {["Primeiro Preço", "Perecível", "Própria", "Fornecedor"].map((option) => (
                  <TouchableOpacity
                    key={option}
                    style={{
                      paddingVertical: 10,
                      paddingHorizontal: 12,
                      borderBottomWidth: option !== "Fornecedor" ? 1 : 0,
                      borderBottomColor: "#EEE",
                    }}
                    onPress={() => {
                      form.setTipoMarca(option);
                      setTipoMarcaDropdownOpen(false);
                    }}
                  >
                    <Text style={{ fontSize: 15, color: COLORS.black, fontWeight: form.tipoMarca === option ? "700" : "400" }}>
                      {option}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>

          {/* UMV */}
          <View style={{ width: "48.6%" }}>
            <Text style={{ color: "#374151", fontSize: 12, fontWeight: "700", letterSpacing: 0.3, marginBottom: 3 }}>
              UMV
            </Text>
            <TouchableOpacity
              delayPressIn={0}
              onPress={() => {
                Keyboard.dismiss();
                setTipoMarcaDropdownOpen(false);
                setPackDropdownOpen(false);
                setUmvDropdownOpen(!umvDropdownOpen);
              }}
              activeOpacity={0.7}
            >
              <View
                style={[
                  GLOBAL_STYLES.backgroundFormTextInput,
                  {
                    justifyContent: "space-between",
                    height: 43,
                    paddingHorizontal: 10,
                    borderRadius: 9,
                    borderColor: umvDropdownOpen ? COLORS.primary : "#DCE4D5",
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 14.5,
                    fontWeight: "600",
                    color: form.umv ? "#111827" : "#94A3B8",
                  }}
                  numberOfLines={1}
                >
                  {form.umv || "Selecione..."}
                </Text>
                <Ionicons
                  name={umvDropdownOpen ? "chevron-up" : "chevron-down"}
                  size={17}
                  color={COLORS.primary}
                />
              </View>
            </TouchableOpacity>

            {umvDropdownOpen && (
              <View
                style={{
                  backgroundColor: COLORS.white,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: "#CCC",
                  marginTop: 4,
                  padding: 2,
                  elevation: 6,
                  shadowColor: "#000",
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.15,
                  shadowRadius: 4,
                }}
              >
                {["UN", "KG", "R01", "R02", "R03"].map((option) => (
                  <TouchableOpacity
                    key={option}
                    style={{
                      paddingVertical: 10,
                      paddingHorizontal: 12,
                      borderBottomWidth: option !== "R03" ? 1 : 0,
                      borderBottomColor: "#EEE",
                    }}
                    onPress={() => {
                      form.setUmv(option);
                      setUmvDropdownOpen(false);
                    }}
                  >
                    <Text style={{ fontSize: 15, color: COLORS.black, fontWeight: form.umv === option ? "700" : "400" }}>
                      {option}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        </View>

        {/* Row 2: PACK | CONTEÚDO LÍQUIDO */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 11, zIndex: 11 }}>
          {/* PACK */}
          <View style={{ width: "48.6%" }}>
            <Text style={{ color: "#374151", fontSize: 12, fontWeight: "700", letterSpacing: 0.3, marginBottom: 3 }}>
              PACK
            </Text>
            <TouchableOpacity
              delayPressIn={0}
              onPress={() => {
                Keyboard.dismiss();
                setTipoMarcaDropdownOpen(false);
                setUmvDropdownOpen(false);
                setPackDropdownOpen(!packDropdownOpen);
              }}
              activeOpacity={0.7}
            >
              <View
                style={[
                  GLOBAL_STYLES.backgroundFormTextInput,
                  {
                    justifyContent: "space-between",
                    height: 43,
                    paddingHorizontal: 10,
                    borderRadius: 9,
                    borderColor: packDropdownOpen ? COLORS.primary : "#DCE4D5",
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 14.5,
                    color: form.pack ? "#111827" : "#94A3B8",
                    fontWeight: "600",
                  }}
                  numberOfLines={1}
                >
                  {form.pack || "UN"}
                </Text>
                <Ionicons
                  name={packDropdownOpen ? "chevron-up" : "chevron-down"}
                  size={17}
                  color={COLORS.primary}
                />
              </View>
            </TouchableOpacity>

            {packDropdownOpen && (
              <View
                style={{
                  backgroundColor: COLORS.white,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: "#CCC",
                  marginTop: 4,
                  padding: 2,
                  maxHeight: 220,
                  elevation: 6,
                  shadowColor: "#000",
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.15,
                  shadowRadius: 4,
                }}
              >
                <ScrollView nestedScrollEnabled={true} showsVerticalScrollIndicator={true}>
                  {ALLOWED_PACKS.map((option, idx) => (
                    <TouchableOpacity
                      key={option}
                      style={{
                        paddingVertical: 10,
                        paddingHorizontal: 12,
                        borderBottomWidth: idx !== ALLOWED_PACKS.length - 1 ? 1 : 0,
                        borderBottomColor: "#EEE",
                      }}
                      onPress={() => {
                        form.setPack(option);
                        setPackDropdownOpen(false);
                      }}
                    >
                      <Text style={{ fontSize: 15, color: COLORS.black, fontWeight: form.pack === option ? "700" : "400" }}>
                        {option}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>

          {/* Custom Weight / Conteúdo Líquido */}
          <View style={{ width: "48.6%" }}>
            <Text
              style={{
                color: form.activePriceField === "conteudoLiquido" ? COLORS.primary : "#374151",
                fontSize: 12,
                fontWeight: "700",
                letterSpacing: 0.3,
                marginBottom: 3,
              }}
              numberOfLines={1}
            >
              {pesoVariavel ? "PESO LÍQ. (VAR)" : "CONT. LÍQUIDO"}
            </Text>
            <TouchableOpacity
              delayPressIn={0}
              onPress={() => {
                Keyboard.dismiss();
                setTipoMarcaDropdownOpen(false);
                setUmvDropdownOpen(false);
                setPackDropdownOpen(false);
                if (!form.conteudoLiquido && (product?.quantidadeLiquida || product?.conteudoLiquido)) {
                  form.setConteudoLiquido(String(product?.conteudoLiquido || product?.quantidadeLiquida));
                }
                form.setActivePriceField("conteudoLiquido");
              }}
              activeOpacity={0.75}
            >
              <View
                style={[
                  GLOBAL_STYLES.backgroundFormTextInput,
                  {
                    height: 43,
                    justifyContent: "center",
                    borderRadius: 9,
                    backgroundColor: form.activePriceField === "conteudoLiquido" ? "#F3FAEA" : COLORS.white,
                    borderColor: form.activePriceField === "conteudoLiquido" ? COLORS.primary : "#DCE4D5",
                    borderWidth: form.activePriceField === "conteudoLiquido" ? 1.8 : 1,
                  },
                ]}
              >
                <TextInput
                  value={form.conteudoLiquido || (product?.conteudoLiquido ? String(product.conteudoLiquido) : (product?.quantidadeLiquida ? String(product.quantidadeLiquida) : ""))}
                  placeholder="Insira o peso"
                  placeholderTextColor="#94A3B8"
                  editable={false}
                  pointerEvents="none"
                  showSoftInputOnFocus={false}
                  style={[GLOBAL_STYLES.textInputForm, { fontSize: 15.5, fontWeight: "700", color: "#111827" }]}
                />
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* Warning messages */}
        {naoEncontrado && (
          <View
            style={{
              backgroundColor: "#FDF2F2",
              padding: 10,
              borderRadius: 8,
              marginTop: 15,
              borderWidth: 1,
              borderColor: "#F5C6CB",
            }}
          >
            <Text style={{ color: "#D9534F", fontSize: 13, fontWeight: "600" }}>
              ⚠️ Este artigo será marcado como não disponível/encontrado e não enviará preços.
            </Text>
          </View>
        )}

        {semEtiqueta && (
          <View
            style={{
              backgroundColor: "#FFF8E1",
              padding: 10,
              borderRadius: 8,
              marginTop: 15,
              borderWidth: 1,
              borderColor: "#FFE082",
            }}
          >
            <Text style={{ color: "#B78103", fontSize: 13, fontWeight: "600" }}>
              🏷️ Este artigo será marcado como SEM ETIQUETA (sem preço na prateleira).
            </Text>
          </View>
        )}

        {/* Submit Button */}
        <TouchableOpacity
          delayPressIn={0}
          activeOpacity={0.8}
          style={[
            GLOBAL_STYLES.button,
            {
              marginTop: 18,
              width: "100%",
              height: 48,
              borderRadius: 10,
              backgroundColor: COLORS.primary,
              justifyContent: "center",
              marginBottom: Platform.OS === "android" ? 28 : 10,
              shadowColor: "#1F2937",
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.12,
              shadowRadius: 3,
              elevation: 2,
            },
          ]}
          onPress={() => handleSubmit()}
        >
          <Text style={[GLOBAL_STYLES.buttonText, { letterSpacing: 0.5 }]}>GUARDAR</Text>
        </TouchableOpacity>
        {keyboardVisible && form.activePriceField === null && (
          <View style={{ height: Platform.OS === "android" ? 120 : 70 }} />
        )}
      </ScrollView>
      {/* Background hardware scanner trap when PriceKeyboardModal is closed so accidental scans still alert */}
      {shouldCaptureBackgroundScan ? (
        <TextInput
          ref={bgScannerRef}
          style={{ position: "absolute", top: 0, left: 0, width: 1, height: 1, opacity: 0, padding: 0 }}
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
            if (shouldCaptureBackgroundScan) {
              requestAnimationFrame(() => bgScannerRef.current?.focus());
            }
          }}
          onChangeText={(text) => {
            const now = Date.now();
            const elapsed = now - bgLastCharTimeRef.current;
            bgLastCharTimeRef.current = now;

            if (bgScanTimerRef.current) {
              clearTimeout(bgScanTimerRef.current);
              bgScanTimerRef.current = null;
            }

            let incoming = text;
            if (
              elapsed > 300 &&
              bgHardwareBufferRef.current.length > 0 &&
              text.startsWith(bgHardwareBufferRef.current)
            ) {
              incoming = text.slice(bgHardwareBufferRef.current.length);
            }
            bgHardwareBufferRef.current = incoming;

            if (!incoming) {
              bgScannerRef.current?.clear();
              bgHardwareBufferRef.current = "";
              return;
            }

            const submitBgScan = (raw: string) => {
              if (bgScanTimerRef.current) {
                clearTimeout(bgScanTimerRef.current);
                bgScanTimerRef.current = null;
              }
              bgHardwareBufferRef.current = "";
              bgScannerRef.current?.clear();
              const valid = cleanAndValidateBarcode(raw);
              if (valid) {
                handleContinuousScan(valid);
              }
              requestAnimationFrame(() => bgScannerRef.current?.focus());
            };

            if (incoming.includes("\n") || incoming.includes("\r") || incoming.includes("\t")) {
              submitBgScan(incoming);
              return;
            }

            if (isQrOr2DCode(undefined, incoming) || incoming.length > 14) {
              bgHardwareBufferRef.current = "";
              bgScannerRef.current?.clear();
              return;
            }

            const cleanDigits = incoming.replace(/\D/g, "");
            if (cleanDigits.length >= 13) {
              const valid = cleanAndValidateBarcode(incoming);
              if (valid) {
                submitBgScan(valid);
                return;
              }
            }

            const valid = cleanAndValidateBarcode(incoming);
            if (valid) {
              bgScanTimerRef.current = setTimeout(() => {
                submitBgScan(valid);
              }, 120);
            } else {
              bgScanTimerRef.current = setTimeout(() => {
                bgHardwareBufferRef.current = "";
                bgScannerRef.current?.clear();
              }, 300);
            }
          }}
          onSubmitEditing={(e) => {
            const text = e.nativeEvent.text || "";
            bgHardwareBufferRef.current = "";
            bgScannerRef.current?.clear();
            if (isQrOr2DCode(undefined, text) || text.length > 14) {
              return;
            }
            const valid = cleanAndValidateBarcode(text);
            if (valid) {
              handleContinuousScan(valid);
            }
          }}
        />
      ) : null}

      <PriceKeyboardModal
        visible={form.activePriceField !== null}
        onClose={() => form.setActivePriceField(null)}
        onHardwareScan={handleContinuousScan}
        scanWarning={blockedScanWarning}
        onDismissScanWarning={() => setBlockedScanWarning(null)}
        onKeyPress={(key) => {
          if (key === "enter") {
            const shelf = parseFloat(form.precoPrateleira.replace(",", "."));
            const promo = parseFloat(form.precoPromocao.replace(",", "."));

            if (form.activePriceField === "prateleira") {
              // Open promo keyboard modal (does not set isChecked = true yet)
              form.setActivePriceField("promocao");
              return;
            }

            if (form.activePriceField === "promocao") {
              if (!isNaN(promo) && promo > 0.01) {
                if (!isNaN(shelf) && shelf > 0.01 && promo >= shelf) {
                  if (Platform.OS === "web") {
                    alert("O preço promocional deve ser inferior ao preço normal.");
                  } else {
                    Alert.alert("Erro", "O preço promocional deve ser inferior ao preço normal.");
                  }
                  return;
                }
                setIsChecked(true);
              } else {
                setIsChecked(false);
              }

              // Se peso variável estiver ativo e ainda não tiver conteúdo líquido preenchido, direciona para o conteúdo líquido
              if (pesoVariavel && (!form.conteudoLiquido || form.conteudoLiquido.trim() === "")) {
                form.setActivePriceField("conteudoLiquido");
                return;
              }

              form.setActivePriceField(null);
              handleSubmit();
              return;
            }

            if (form.activePriceField === "conteudoLiquido") {
              form.setActivePriceField(null);
              const shelfPrice = parseFloat(form.precoPrateleira.replace(",", "."));
              const promoPrice = parseFloat(form.precoPromocao.replace(",", "."));
              if ((isNaN(shelfPrice) || shelfPrice <= 0) && (isNaN(promoPrice) || promoPrice <= 0)) {
                setTimeout(() => {
                  form.setActivePriceField("prateleira");
                }, 150);
                return;
              }
              handleSubmit();
              return;
            }

            if (form.activePriceField === "ean") {
              form.setActivePriceField(null);
              return;
            }
          } else {
            // Auto-check the Promotion checkbox if typing a value in promo price input
            if (form.activePriceField === "promocao") {
              if (key !== "LIMPAR" && key !== "clear" && key !== "⌫") {
                setIsChecked(true);
              }
              if (key === "LIMPAR" || key === "clear") {
                setIsChecked(false);
              }
              if (key === "⌫") {
                if (form.precoPromocao.length <= 1) {
                  setIsChecked(false);
                }
              }
            }
          }
          form.handlePriceKeyPress(key, isChecked);
        }}
        title={
          form.activePriceField === "prateleira"
            ? "PREÇO NORMAL"
            : form.activePriceField === "promocao"
            ? "PREÇO PROMOÇÃO"
            : form.activePriceField === "conteudoLiquido"
            ? (pesoVariavel ? "PESO LÍQUIDO (PESO VARIÁVEL)" : "CONTEÚDO LÍQUIDO / PESO")
            : form.activePriceField === "ean"
            ? "CÓDIGO EAN"
            : ""
        }
        value={
          form.activePriceField === "prateleira"
            ? form.precoPrateleira
            : form.activePriceField === "promocao"
            ? form.precoPromocao
            : form.activePriceField === "conteudoLiquido"
            ? form.conteudoLiquido
            : form.activePriceField === "ean"
            ? form.codigoEan
            : ""
        }
      />
    
      {blockedScanWarning && form.activePriceField === null && (
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.68)",
            justifyContent: "center",
            alignItems: "center",
            paddingHorizontal: 18,
            zIndex: 1100,
          }}
        >
          <View
            style={{
              width: "100%",
              maxWidth: 400,
              backgroundColor: COLORS.white,
              borderRadius: 16,
              overflow: "hidden",
              borderWidth: 2,
              borderColor: "#DC2626",
              elevation: 16,
            }}
          >
            <View
              style={{
                backgroundColor: "#DC2626",
                paddingVertical: 12,
                paddingHorizontal: 14,
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <Ionicons name="warning" size={26} color={COLORS.white} style={{ marginRight: 8 }} />
              <Text style={{ flex: 1, color: COLORS.white, fontSize: 16, fontWeight: "800" }}>
                {blockedScanWarning.title}
              </Text>
            </View>
            <View style={{ padding: 16 }}>
              <Text style={{ color: "#111827", fontSize: 14.5, lineHeight: 20, fontWeight: "600" }}>
                {blockedScanWarning.message}
              </Text>
              {blockedScanWarning.productName ? (
                <View
                  style={{
                    marginTop: 12,
                    backgroundColor: "#FEF2F2",
                    borderWidth: 1.5,
                    borderColor: "#FCA5A5",
                    borderRadius: 10,
                    padding: 12,
                  }}
                >
                  <Text style={{ color: "#991B1B", fontSize: 11.5, fontWeight: "800", marginBottom: 4 }}>
                    ARTIGO AINDA EM EDIÇÃO:
                  </Text>
                  <Text style={{ color: "#111827", fontSize: 16.5, lineHeight: 21, fontWeight: "800" }} numberOfLines={3}>
                    {blockedScanWarning.productName}
                  </Text>
                  {blockedScanWarning.activeFieldLabel ? (
                    <View
                      style={{
                        marginTop: 8,
                        alignSelf: "flex-start",
                        backgroundColor: "#DC2626",
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 6,
                      }}
                    >
                      <Text style={{ color: COLORS.white, fontSize: 13, fontWeight: "800" }}>
                        Estado: {blockedScanWarning.activeFieldLabel}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
              <Text style={{ marginTop: 12, color: "#374151", fontSize: 13.5, lineHeight: 19, fontWeight: "600" }}>
                Conclua primeiro este artigo (prima GUARDAR) antes de picar o próximo produto.
              </Text>
              <TouchableOpacity
                style={{
                  marginTop: 16,
                  backgroundColor: COLORS.darkPrimary,
                  paddingVertical: 13,
                  borderRadius: 10,
                  alignItems: "center",
                }}
                activeOpacity={0.8}
                onPress={() => setBlockedScanWarning(null)}
              >
                <Text style={{ color: COLORS.white, fontSize: 16, fontWeight: "800", letterSpacing: 0.6 }}>
                  ENTENDIDO
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {showNotFoundModal && (
        <View style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center',
          zIndex: 1000
        }}>
          <View style={{
            backgroundColor: 'white', padding: 20, borderRadius: 10, width: '80%',
            alignItems: 'center'
          }}>
            <Text style={{ fontSize: 18, fontWeight: 'bold', marginBottom: 10, textAlign: 'center' }}>Artigo Não Encontrado</Text>
            <Text style={{ fontSize: 14, textAlign: 'center', marginBottom: 20 }}>
              O artigo com EAN {notFoundEan}{notFoundProductName ? `\n\n"${notFoundProductName}"\n` : " "}não existe neste cabaz. Deseja criar o artigo?
            </Text>
            
            {/* Hidden input to capture continuous hardware scans */}
            <TextInput
              ref={notFoundInputRef}
              style={{ width: 1, height: 1, opacity: 0 }}
              autoFocus={false}
              showSoftInputOnFocus={false}
              value={modalScannerInput}
              onChangeText={(text) => {
                if (isQrOr2DCode(undefined, text) || text.length > 14) {
                  setModalScannerInput("");
                  return;
                }
                setModalScannerInput(text);
              }}
              onSubmitEditing={(e) => {
                const text = e.nativeEvent.text || "";
                if (isQrOr2DCode(undefined, text) || text.length > 14) {
                  setModalScannerInput("");
                  return;
                }
                const val = cleanAndValidateBarcode(e.nativeEvent.text);
                  if (val) {
                      if (val === notFoundEan || val === ean || val === form.codigoEan) {
                          setModalScannerInput("");
                          return;
                      }
                      setShowNotFoundModal(false);
                      router.replace({
                        pathname: "/formScan",
                        params: { ean: val, fromScan: "true", scanMethod: "hardware", returnTo: returnTo }
                      });
                      setModalScannerInput("");
                  } else {
                      setModalScannerInput("");
                  }
              }}
            />

            <View style={{ flexDirection: 'row', justifyContent: 'space-around', width: '100%' }}>
              <TouchableOpacity
                style={{ padding: 10, backgroundColor: '#eee', borderRadius: 5, width: '45%', alignItems: 'center' }}
                onPress={() => {
                  setShowNotFoundModal(false);
                  router.replace({
                    pathname: "/scanProduct",
                    params: { scanMethod: scanMethod || "camera", returnTo: returnTo }
                  });
                }}
              >
                <Text style={{ fontWeight: 'bold' }}>Não (Voltar)</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ padding: 10, backgroundColor: COLORS.primary, borderRadius: 5, width: '45%', alignItems: 'center' }}
                onPress={() => {
                  setShowNotFoundModal(false);
                  router.push(`/newProduct?ean=${notFoundEan}&returnTo=${returnTo || ""}`);
                }}
              >
                <Text style={{ color: 'white', fontWeight: 'bold' }}>Sim (Criar)</Text>
              </TouchableOpacity>
            </View>

            <Text style={{ fontSize: 12, color: COLORS.gray, textAlign: 'center', marginTop: 15 }}>
              Ou dispare o leitor laser para ler outro artigo.
            </Text>
          </View>
        </View>
      )}

    </SafeAreaView>
  );
}
