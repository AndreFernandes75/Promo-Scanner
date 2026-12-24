import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState, useRef, useCallback } from "react";
import { useSafeAreaInsets, SafeAreaView } from "react-native-safe-area-context";
// @ts-ignore
import Checkbox from "expo-checkbox";
import { Keyboard, Alert, Platform, ActivityIndicator, BackHandler, Vibration } from "react-native";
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
  getSelectedCategory,
  getSelectedCategoryFilter,
  getSelectedCabazType,
  getSelectedBasketId,
  getSelectedBasketName,
} from "@/lib/storage/selectionService";
import {
  saveCollectionLocally,
  getPendingCollections,
  cacheProducts,
  getCachedProducts,
  saveShoppingLivreLocally,
  getShoppingLivreLocally,
  updateWeeklyStatsCacheForNew,
  savePendingCollections,
  removePendingCollection,
  getOfflineArtigoByEan,
  deduplicateArticles,
} from "@/lib/storage/offlineService";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { recordArticleCollectionGps } from "@/lib/services/gpsService";
import { ALLOWED_PACKS, detectPackFromDescription } from "@/lib/packUtils";

export default function NewProduct() {
  const navigation = useNavigation();
  const { id, ean, returnTo } = useLocalSearchParams<{ id?: string; ean?: string; returnTo?: string }>();

  const form = useFormScan();
  const isReadOnly = false;
  const insets = useSafeAreaInsets();
  const eanInputRef = useRef<any>(null);
  const nomeProdutoRef = useRef<any>(null);

  const dismissAndFocusPrice = (
    field: "prateleira" | "promocao" | "conteudoLiquido",
    scrollFn: () => void
  ) => {
    Keyboard.dismiss();
    nomeProdutoRef.current?.blur();
    eanInputRef.current?.blur();
    form.setActivePriceField(field);
    scrollFn();
  };

  const [isChecked, setIsChecked] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [isFoundInDb, setIsFoundInDb] = useState(false);
  const [isAutoLookupLoading, setIsAutoLookupLoading] = useState(false);
  const [tipoMarcaDropdownOpen, setTipoMarcaDropdownOpen] = useState(false);
  const [umvDropdownOpen, setUmvDropdownOpen] = useState(false);
  const [packDropdownOpen, setPackDropdownOpen] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [blockedScanWarning, setBlockedScanWarning] = useState<BlockedScanWarning | null>(null);
  const lastBlockedAlertAtRef = useRef(0);

  const handleBlockedHardwareScan = (newEan: string) => {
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
        : "CONTEÚDO LÍQUIDO";

    setBlockedScanWarning({
      title: "ATENÇÃO — ARTIGO POR CONCLUIR",
      message: `Picou um novo código (EAN ${String(newEan || "").trim()}), mas ainda está a preencher:`,
      productName: form.nomeProduto?.trim() || "Novo artigo em criação",
      activeFieldLabel,
      scannedEan: String(newEan || "").trim(),
    });
  };

  const normalizeScannedCode = (value?: string) => {
    if (!value) return "";
    return String(value).trim().replace(/[^0-9]/g, "");
  };

  useFocusEffect(
    useCallback(() => {
      setReloadToken((value) => value + 1);
    }, []),
  );

  useEffect(() => {
    if (ean) form.setcodigoEan(String(ean));
  }, [ean]);

  // Check if EAN exists in DB and pre-fill fields (only when not editing an existing item)
  useEffect(() => {
    if (id) return; // Do not overwrite when editing an existing product
    const normalizedEan = normalizeScannedCode(form.codigoEan);

    if (normalizedEan.length < 6) {
      setIsFoundInDb(false);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsAutoLookupLoading(true);
        // 1. Check offline dictionary first (instant O(1))
        const offlineEntry = await getOfflineArtigoByEan(normalizedEan);
        if (offlineEntry) {
          form.setNomeProduto(offlineEntry.nome || "");
          const brandType = String(offlineEntry.tipoMarca || offlineEntry.tipo_marca || "").toUpperCase().includes("PROPRIA") ? "PROPRIA" : "FORNECEDOR";
          form.setTipoMarca(brandType);
          form.setConteudoLiquido(offlineEntry.conteudo || "");
          form.setUmv("UN");
          form.setPack(offlineEntry.pack || detectPackFromDescription(offlineEntry.nome || ""));
          setIsFoundInDb(true);
          setIsAutoLookupLoading(false);
          return;
        }

        // 2. Fallback to API if online
        const res = await apiFetch(`/api/cabaz/ean/${encodeURIComponent(normalizedEan)}`, { timeout: 1000, retries: 1 });
        if (res.ok) {
          const existing = await res.json();
          form.setNomeProduto(existing.descricaoArtigo || "");
          form.setTipoMarca(existing.tipoMarca || "");
          form.setConteudoLiquido(
            existing.conteudoLiquido || existing.quantidadeLiquida || "",
          );
          form.setUmv(existing.umv || "");
          form.setPack(existing.pack || detectPackFromDescription(existing.descricaoArtigo || ""));
          setIsFoundInDb(true);
        } else {
          setIsFoundInDb(false);
        }
      } catch (e) {
        console.log("Error searching product by EAN:", e);
        setIsFoundInDb(false);
      } finally {
        setIsAutoLookupLoading(false);
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [form.codigoEan]);

  // Load product details if editing, otherwise reset form fields
  useEffect(() => {
    const initForm = async () => {
      form.setActivePriceField(null);
      form.setPrecoPrateleira("");
      form.setPrecoPromocao("");
      form.setObservacoes("");
      form.setTipoMarca("");
      form.setConteudoLiquido("");
      form.setUmv("");
      form.setPack("UN");
      setIsChecked(false);

      if (id) {
        // Load details for editing (check Shopping Livre, Cached Products, and Pending Collections)
        try {
          let found: any = null;
          const localList = await getShoppingLivreLocally();
          found = localList.find((p: any) => String(p.id) === String(id));

          if (!found) {
            const [w, ins, l, bId] = await Promise.all([
              getSelectedWeek(),
              getSelectedInsignia(),
              getSelectedLoja(),
              getSelectedBasketId(),
            ]);
            if (w && ins && l) {
              const cached = await getCachedProducts(w, ins, l, bId);
              if (cached && Array.isArray(cached)) {
                found = cached.find((p: any) =>
                  String(p.id) === String(id) ||
                  (ean && (String(p.ean) === String(ean) || String(p.codigoArtigo) === String(ean)))
                );
              }
            }
          }

          if (!found) {
            const pending = await getPendingCollections();
            for (const item of Object.values(pending || {})) {
              if (
                item &&
                (String((item as any).id) === String(id) ||
                  (ean && (String((item as any).ean) === String(ean) || String((item as any).codigoArtigo) === String(ean))))
              ) {
                found = item;
                break;
              }
            }
          }

          if (found) {
            form.setcodigoEan(found.ean || found.codigoArtigo || "");
            form.setNomeProduto(found.descricaoArtigo || "");
            form.setPrecoPrateleira(
              found.precoRegular != null ? String(found.precoRegular).replace(".", ",") : "",
            );
            form.setPrecoPromocao(
              found.precoPromocao != null ? String(found.precoPromocao).replace(".", ",") : "",
            );
            setIsChecked(Boolean(found.temPromocao));
            form.setTipoMarca(found.tipoMarca || "");
            form.setConteudoLiquido(found.conteudoLiquido || found.quantidadeLiquida || "");
            form.setUmv(found.umv || "");
            form.setPack(found.pack || detectPackFromDescription(found.descricaoArtigo || ""));
            form.setObservacoes(found.observacoes || "");
            setIsFoundInDb(true);
          }
        } catch (e) {
          console.error("Error loading product details for editing:", e);
        }
      } else {
        // Reset form to blank
        form.setcodigoEan(ean ? String(ean) : "");
        form.setNomeProduto("");
        form.setPrecoPrateleira("");
        form.setPrecoPromocao("");
        setIsChecked(false);
        form.setTipoMarca("");
        form.setConteudoLiquido("");
        form.setUmv("");
        form.setObservacoes("");
        setIsFoundInDb(false);
      }
    };
    initForm();
  }, [id, ean, reloadToken]);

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

  const handleSubmit = async (bypassHeuristic = false, forcedReg: string | null = null, forcedPromo: string | null = null) => {
    if (!form.nomeProduto.trim()) {
      if (Platform.OS === "web") {
        alert("Nome do produto é obrigatório!");
      } else {
        Alert.alert("Erro", "Nome do produto é obrigatório!");
      }
      return;
    }

    const rawReg = forcedReg !== null ? forcedReg : (form.precoPrateleira || "");
    const rawPromo = forcedPromo !== null ? forcedPromo : (form.precoPromocao || "");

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
    const promoPrice =
      isChecked && rawPromo
        ? parseFloat(rawPromo.replace(",", "."))
        : 0;

    if (regPrice <= 0 && promoPrice <= 0) {
      const errorMsg = "Preço inválido! Insira o preço de prateleira ou o preço de promoção.";
      if (Platform.OS === "web") {
        alert(errorMsg);
      } else {
        Alert.alert("Erro", errorMsg);
      }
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

    if (isChecked && promoPrice <= 0.01) {
      const errorMsg = "Preço inválido! O preço de promoção deve ser maior que 0.01 €.";
      if (Platform.OS === "web") {
        alert(errorMsg);
      } else {
        Alert.alert("Erro", errorMsg);
      }
      return;
    }

    if (regPrice > 0 && isChecked && promoPrice >= regPrice) {
      const errorMsg = "Erro: O preço de promoção deve ser inferior ao preço normal.";
      if (Platform.OS === "web") {
        alert(errorMsg);
      } else {
        Alert.alert("Erro", errorMsg);
      }
      return;
    }

    // Validation for new products
    if (!isFoundInDb) {
      if (
        !form.tipoMarca.trim() ||
        !form.conteudoLiquido.trim() ||
        !form.umv.trim()
      ) {
        if (Platform.OS === "web") {
          alert("Para novos produtos, tipo de marca, conteúdo líquido e UMV são obrigatórios!");
        } else {
          Alert.alert(
            "Erro",
            "Para novos produtos, tipo de marca, conteúdo líquido e UMV são obrigatórios!",
          );
        }
        return;
      }
    }

    try {
      const week = await getSelectedWeek();
      const insignia = await getSelectedInsignia();
      const loja = await getSelectedLoja();
      const category = await getSelectedCategory();
      const catFilter = await getSelectedCategoryFilter();
      const basketId = await getSelectedBasketId();
      const basketName = await getSelectedBasketName();

      if (!week || !insignia || !loja) {
        if (Platform.OS === "web") {
          alert("Seleção de semana, insígnia ou loja em falta!");
        } else {
          Alert.alert("Erro", "Seleção de semana, insígnia ou loja em falta!");
        }
        return;
      }

      const newProductData = {
        id: id ? Number(id) : undefined,
        semana: week,
        insignia: insignia,
        loja: loja,
        descricaoArtigo: form.nomeProduto,
        codigoArtigo: form.codigoEan,
        ean: form.codigoEan,
        precoRegular: regPrice > 0 ? regPrice : null,
        precoPromocao: isChecked && promoPrice > 0 ? promoPrice : null,
        temPromocao: isChecked,
        tipoMarca: form.tipoMarca,
        conteudoLiquido: form.conteudoLiquido,
        quantidadeLiquida: form.conteudoLiquido,
        umv: form.umv,
        pack: form.pack || "UN",
        observacoes: form.observacoes?.trim() || null,
        recolhido: true,
        dataRecolha: new Date().toISOString(),
        descricaoArea: "Outros",
        descricaoDivisao: "Outros",
        descricaoFamilia: "Outros",
        descricaoCategoria: "Outros",
        descricaoSubCategoria: "Artigos Criados",
        isCreatedArticle: true,
        numeroCabaz: basketId || "230",
        descricaoCabaz: (basketName && basketName !== "CABAZ SEMANAL") ? basketName : "CENTRAL TOTAL",
      };

      const priceMsg = isChecked
        ? `${regPrice > 0 ? `Prateleira: ${regPrice.toFixed(2)}€ | ` : ""}Promoção: ${promoPrice.toFixed(2)}€`
        : `Prateleira: ${regPrice.toFixed(2)}€`;

      const cabazType = await getSelectedCabazType();

      const saveAction = async () => {
        // Generate a temporary ID for offline tracking if not editing
        const tempId = id ? Number(id) : -Date.now();
        const newProductWithId = { ...newProductData, id: tempId };

        if (cabazType === "livre") {
          // 1. Save locally offline for Shopping Livre
          await saveShoppingLivreLocally(newProductWithId);

          // 2. Attempt immediately to post to backend
          try {
            const res = await apiFetch("/api/shopping-livre", {
              method: "POST",
              body: JSON.stringify(newProductData),
            });

            if (res.ok) {
              // Successfully sent to backend. Filter it out of pending_sync_shopping_livre
              const pendingStr = await AsyncStorage.getItem(
                "pending_sync_shopping_livre",
              );
              if (pendingStr) {
                const pending = JSON.parse(pendingStr);
                const updatedPending = pending.filter(
                  (item: any) => item.id !== tempId,
                );
                await AsyncStorage.setItem(
                  "pending_sync_shopping_livre",
                  JSON.stringify(updatedPending),
                );
              }
            }
          } catch (e) {
            console.log(
              "New Shopping Livre product saved offline, sync later:",
              e,
            );
          }
        } else {
          // 1. Save locally offline
          await saveCollectionLocally(newProductWithId);

          // Update home page stats cache for new product
          if (!id) {
            await updateWeeklyStatsCacheForNew(week);
          }

          // Update in local cache list and deduplicate (preventing duplicate articles)
          const cached = (await getCachedProducts(week, insignia, loja, basketId)) || [];
          const cleanTargetEan = String(newProductWithId.ean || newProductWithId.codigoArtigo || "").trim().replace(/^0+/, "");
          const existingIdx = cached.findIndex((item: any) => {
            if (id && String(item.id) === String(id)) return true;
            if (item.id === newProductWithId.id) return true;
            const itemEan = String(item.ean || item.codigoArtigo || "").trim().replace(/^0+/, "");
            return cleanTargetEan && itemEan === cleanTargetEan;
          });

          let updatedCached: any[];
          if (existingIdx >= 0) {
            updatedCached = [...cached];
            updatedCached[existingIdx] = { ...updatedCached[existingIdx], ...newProductWithId };
          } else {
            updatedCached = [...cached, newProductWithId];
          }
          updatedCached = deduplicateArticles(updatedCached);
          await cacheProducts(week, insignia, loja, updatedCached, basketId);
        }

        recordArticleCollectionGps();

        const successMsg = id ? "Produto atualizado com sucesso!" : "Produto adicionado com sucesso!";
        if (Platform.OS === "web") {
          alert(successMsg);
        } else {
          Alert.alert("Sucesso", successMsg);
        }
        router.replace({ pathname: "/listOfProducts", params: { returnTo } });
      };

      if (Platform.OS === "web") {
        const confirmSave = window.confirm(
          `Deseja gravar este artigo?\nPreço levantado: ${priceMsg}`,
        );
        if (confirmSave) {
          await saveAction();
        }
      } else {
        Alert.alert(
          "Confirmar Gravação",
          `Deseja gravar este artigo?\nPreço levantado: ${priceMsg}`,
          [
            { text: "Cancelar", style: "cancel" },
            {
              text: "Gravar",
              onPress: saveAction,
            },
          ],
        );
      }
    } catch (e) {
      console.error(e);
      if (Platform.OS === "web") {
        alert("Não foi possível guardar o produto.");
      } else {
        Alert.alert("Erro", "Não foi possível guardar o produto.");
      }
    }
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
    const cabazType = await getSelectedCabazType();
    if (cabazType === "livre") {
      router.replace("/(drawer)/listOfProducts");
      return;
    }
    const catFilter = await getSelectedCategoryFilter();
    const cat = await getSelectedCategory();
    if (catFilter || cat) {
      router.replace("/(drawer)/listOfProducts");
      return;
    }
    router.replace("/(drawer)/scanOptions");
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
    }, [returnTo])
  );

  return (
    <SafeAreaView edges={["bottom"]} style={{ flex: 1, backgroundColor: COLORS.white }}>
      <View
        style={{
          backgroundColor: COLORS.primary,
          paddingTop: 10,
        }}
      >
        <View style={GLOBAL_STYLES.navbar}>
          <TouchableOpacity
            style={GLOBAL_STYLES.menuIcon}
            onPress={handleBackNavigation}
          >
            <Ionicons
              name="arrow-back"
              size={FONT_SIZE.xxlarge}
              color={COLORS.white}
            />
          </TouchableOpacity>

          <View style={GLOBAL_STYLES.logoNavbarContainer}>
            <Image
              source={require("@/assets/images/promo_scanner.png")}
              style={GLOBAL_STYLES.logoNavbar}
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
              size={FONT_SIZE.xxlarge}
              color={COLORS.white}
            />
          </TouchableOpacity>
        </View>
      </View>
      <ScrollView
        ref={form.scrollRef}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        style={{ padding: 20, width: "95%", marginLeft: 10, flex: 1 }}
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
        <View style={[GLOBAL_STYLES.viewTitleListOfProducts, { width: "100%" }]}>
          <Text style={GLOBAL_STYLES.textTitleListOfProducts}>
            {id ? "EDITAR PRODUTO" : "ADICIONAR PRODUTO"}
          </Text>
        </View>
        <Text
          style={{
            color: COLORS.black,
            fontSize: FONT_SIZE.large,
            marginTop: 20,
            marginBottom: 10,
          }}
        >
          NOME DO PRODUTO
        </Text>
        <TouchableOpacity>
          <View style={GLOBAL_STYLES.backgroundFormTextInput}>
            <TextInput
              ref={nomeProdutoRef}
              value={form.nomeProduto}
              editable={!isReadOnly}
              onChangeText={(text) => {
                form.setNomeProduto(text);
                const detected = detectPackFromDescription(text);
                if (detected !== "UN" || form.pack === "UN") {
                  form.setPack(detected);
                }
              }}
              placeholder="Insira o nome do Produto"
              style={GLOBAL_STYLES.textInputForm}
              returnKeyType="next"
              onSubmitEditing={() => eanInputRef.current?.focus()}
            />
          </View>
        </TouchableOpacity>
        <View style={{ flexDirection: "row", width: "100%", marginTop: 20 }}>
          <View
            style={[GLOBAL_STYLES.backgroundFormTextInput, { width: "80%" }]}
          >
            <TextInput
              ref={eanInputRef}
              value={form.codigoEan}
              editable={!isReadOnly}
              onChangeText={form.setcodigoEan}
              placeholder="Digite o código EAN"
              placeholderTextColor={COLORS.gray}
              style={[GLOBAL_STYLES.textInputForm, { width: "100%" }]}
              returnKeyType="next"
              onSubmitEditing={() => {
                dismissAndFocusPrice("prateleira", form.scrollToPrecoPrateleira);
              }}
            />
          </View>
          {isAutoLookupLoading && (
            <View
              style={{
                justifyContent: "center",
                alignItems: "center",
                marginLeft: 8,
              }}
            >
              <ActivityIndicator size="small" color={COLORS.primary} />
            </View>
          )}
          <TouchableOpacity
            style={[
              GLOBAL_STYLES.button,
              { width: "15%", height: 50, alignSelf: "center", marginLeft: 20 },
            ]}
            onPress={() => {
              router.push(`/scanProduct`);
            }}
          >
            <Ionicons name="barcode-sharp" size={30} color={COLORS.white} />
          </TouchableOpacity>
        </View>

        <Text
          style={{
            color: COLORS.black,
            fontSize: FONT_SIZE.large,
            marginTop: 20,
            marginBottom: 10,
          }}
        >
          PREÇO PRATELEIRA
        </Text>
        <TouchableOpacity
          onPress={() => {
            dismissAndFocusPrice("prateleira", form.scrollToPrecoPrateleira);
          }}
        >
          <View style={GLOBAL_STYLES.backgroundFormTextInput}>
            <TextInput
              value={form.precoPrateleira}
              placeholder="Insira o preço"
              editable={false}
              pointerEvents="none"
              style={GLOBAL_STYLES.textInputForm}
              returnKeyType="next"
            />
          </View>
        </TouchableOpacity>

        <View
          style={{ flexDirection: "row", alignItems: "center", marginTop: 10 }}
        >
          <Text
            style={{
              color: COLORS.black,
              fontSize: FONT_SIZE.large,
              marginTop: 10,
            }}
          >
            EM PROMOÇÃO?
          </Text>
          <Checkbox disabled={isReadOnly} value={isChecked}
            onValueChange={(val) => {
              Keyboard.dismiss();
              nomeProdutoRef.current?.blur();
              eanInputRef.current?.blur();
              handleCheckboxChange(val);
            }}
            color={isChecked ? COLORS.secondary : undefined}
            style={{
              width: 22,
              height: 22,
              marginTop: 10,
              marginLeft: 10,
            }}
          />
        </View>

        <View>
          <Text
            style={{
              color: COLORS.black,
              fontSize: FONT_SIZE.large,
              marginTop: 20,
              marginBottom: 10,
            }}
          >
            PREÇO PROMOÇÃO
          </Text>
          <TouchableOpacity disabled={isReadOnly} onPress={() => { dismissAndFocusPrice("promocao", form.scrollToPromocao); }}
          >
            <View style={GLOBAL_STYLES.backgroundFormTextInput}>
              <TextInput
                value={form.precoPromocao}
                ref={form.promocaoRef}
                placeholder="Insira o preço"
                onFocus={() => form.focusAndScroll(form.promocaoRef)}
                editable={false}
                pointerEvents="none"
                style={GLOBAL_STYLES.textInputForm}
              />
            </View>
          </TouchableOpacity>
        </View>

        <Text
          style={{
            color: COLORS.black,
            fontSize: FONT_SIZE.large,
            marginTop: 20,
            marginBottom: 10,
          }}
        >
          TIPO DE MARCA
        </Text>
        <TouchableOpacity
          onPress={() => {
            Keyboard.dismiss();
            nomeProdutoRef.current?.blur();
            eanInputRef.current?.blur();
            setUmvDropdownOpen(false);
            setPackDropdownOpen(false);
            setTipoMarcaDropdownOpen(!tipoMarcaDropdownOpen);
          }}
        >
          <View
            style={[
              GLOBAL_STYLES.backgroundFormTextInput,
              {
                justifyContent: "space-between",
                height: 50,
                paddingHorizontal: 15,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 16,
                color: form.tipoMarca ? COLORS.black : COLORS.gray,
              }}
            >
              {form.tipoMarca || "Selecione o Tipo de Marca"}
            </Text>
            <Ionicons
              name={tipoMarcaDropdownOpen ? "chevron-up" : "chevron-down"}
              size={20}
              color={COLORS.primary}
            />
          </View>
        </TouchableOpacity>
        {tipoMarcaDropdownOpen && (
          <View
            style={{
              backgroundColor: "#F9F9F9",
              borderRadius: 8,
              borderWidth: 1,
              borderColor: "#CCC",
              marginTop: 5,
              padding: 5,
            }}
          >
            {["Primeiro Preço", "Perecível", "Própria", "Fornecedor"].map(
              (option) => (
                <TouchableOpacity
                  key={option}
                  style={{
                    paddingVertical: 12,
                    paddingHorizontal: 15,
                    borderBottomWidth: option !== "Fornecedor" ? 1 : 0,
                    borderBottomColor: "#EEE",
                  }}
                  onPress={() => {
                    form.setTipoMarca(option);
                    setTipoMarcaDropdownOpen(false);
                  }}
                >
                  <Text style={{ fontSize: 16, color: COLORS.black }}>
                    {option}
                  </Text>
                </TouchableOpacity>
              ),
            )}
          </View>
        )}

        <Text
          style={{
            color: COLORS.black,
            fontSize: FONT_SIZE.large,
            marginTop: 20,
            marginBottom: 10,
          }}
        >
          CONTEÚDO LÍQUIDO
        </Text>
        <TouchableOpacity
          onPress={() => {
            dismissAndFocusPrice("conteudoLiquido", form.scrollToConteudoLiquido);
          }}
        >
          <View style={GLOBAL_STYLES.backgroundFormTextInput}>
            <TextInput
              value={form.conteudoLiquido}
              placeholder="Insira Conteúdo Líquido"
              editable={false}
              pointerEvents="none"
              style={GLOBAL_STYLES.textInputForm}
            />
          </View>
        </TouchableOpacity>

        <Text
          style={{
            color: COLORS.black,
            fontSize: FONT_SIZE.large,
            marginTop: 20,
            marginBottom: 10,
          }}
        >
          UMV
        </Text>
        <TouchableOpacity disabled={isReadOnly} onPress={() => {
          Keyboard.dismiss();
          nomeProdutoRef.current?.blur();
          eanInputRef.current?.blur();
          setTipoMarcaDropdownOpen(false);
          setPackDropdownOpen(false);
          setUmvDropdownOpen(!umvDropdownOpen);
        }}>
          <View
            style={[
              GLOBAL_STYLES.backgroundFormTextInput,
              {
                justifyContent: "space-between",
                height: 50,
                paddingHorizontal: 15,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 16,
                color: form.umv ? COLORS.black : COLORS.gray,
              }}
            >
              {form.umv || "Selecione o UMV"}
            </Text>
            <Ionicons
              name={umvDropdownOpen ? "chevron-up" : "chevron-down"}
              size={20}
              color={COLORS.primary}
            />
          </View>
        </TouchableOpacity>
        {umvDropdownOpen && (
          <View
            style={{
              backgroundColor: "#F9F9F9",
              borderRadius: 8,
              borderWidth: 1,
              borderColor: "#CCC",
              marginTop: 5,
              padding: 5,
            }}
          >
            {["UN", "KG", "R01", "R02", "R03"].map((option) => (
              <TouchableOpacity
                key={option}
                style={{
                  paddingVertical: 12,
                  paddingHorizontal: 15,
                  borderBottomWidth: option !== "R03" ? 1 : 0,
                  borderBottomColor: "#EEE",
                }}
                onPress={() => {
                  form.setUmv(option);
                  setUmvDropdownOpen(false);
                }}
              >
                <Text style={{ fontSize: 16, color: COLORS.black }}>
                  {option}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <Text
          style={{
            color: COLORS.black,
            fontSize: FONT_SIZE.large,
            marginTop: 20,
            marginBottom: 10,
          }}
        >
          PACK
        </Text>
        <TouchableOpacity
          disabled={isReadOnly}
          onPress={() => {
            Keyboard.dismiss();
            nomeProdutoRef.current?.blur();
            eanInputRef.current?.blur();
            setTipoMarcaDropdownOpen(false);
            setUmvDropdownOpen(false);
            setPackDropdownOpen(!packDropdownOpen);
          }}
        >
          <View
            style={[
              GLOBAL_STYLES.backgroundFormTextInput,
              {
                justifyContent: "space-between",
                height: 50,
                paddingHorizontal: 15,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 16,
                color: form.pack ? COLORS.black : COLORS.gray,
              }}
            >
              {form.pack || "UN"}
            </Text>
            <Ionicons
              name={packDropdownOpen ? "chevron-up" : "chevron-down"}
              size={20}
              color={COLORS.primary}
            />
          </View>
        </TouchableOpacity>
        {packDropdownOpen && (
          <View
            style={{
              backgroundColor: "#F9F9F9",
              borderRadius: 8,
              borderWidth: 1,
              borderColor: "#CCC",
              marginTop: 5,
              padding: 5,
              maxHeight: 220,
            }}
          >
            <ScrollView nestedScrollEnabled={true} style={{ maxHeight: 210 }}>
              {ALLOWED_PACKS.map((option, idx) => (
                <TouchableOpacity
                  key={option}
                  style={{
                    paddingVertical: 12,
                    paddingHorizontal: 15,
                    borderBottomWidth: idx !== ALLOWED_PACKS.length - 1 ? 1 : 0,
                    borderBottomColor: "#EEE",
                    backgroundColor:
                      form.pack === option ? "#E8F5E9" : "transparent",
                  }}
                  onPress={() => {
                    form.setPack(option);
                    setPackDropdownOpen(false);
                  }}
                >
                  <Text
                    style={{
                      fontSize: 16,
                      color:
                        form.pack === option ? COLORS.primary : COLORS.black,
                      fontWeight: form.pack === option ? "bold" : "normal",
                    }}
                  >
                    {option}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        <Text
          style={{
            color: COLORS.black,
            fontSize: FONT_SIZE.large,
            marginTop: 20,
            marginBottom: 10,
          }}
        >
          OBSERVAÇÕES (OPCIONAL)
        </Text>
        <View style={GLOBAL_STYLES.backgroundFormTextInput}>
          <TextInput
            ref={form.observacoesRef}
            onChangeText={form.setObservacoes}
            value={form.observacoes}
            placeholder="Insira uma observação (opcional)..."
            placeholderTextColor={COLORS.gray}
            style={GLOBAL_STYLES.textInputForm}
            onFocus={() => form.focusAndScroll(form.observacoesRef)}
            returnKeyType="done"
            blurOnSubmit={true}
            onSubmitEditing={() => {
              Keyboard.dismiss();
              form.observacoesRef.current?.blur();
              handleSubmit(false);
            }}
          />
        </View>
        {!isReadOnly && (
        <TouchableOpacity
          style={[
            GLOBAL_STYLES.button,
            {
              marginTop: 46,
              width: "100%",
              marginBottom: Platform.OS === "android" ? 36 : 10, // Avoid overlapping system navbar
            },
          ]}
          onPress={() => handleSubmit(false)}
        >
          <Text style={GLOBAL_STYLES.buttonText}>GUARDAR</Text>
        </TouchableOpacity>
        )}
        {keyboardVisible && form.activePriceField === null && (
          <View style={{ height: Platform.OS === "android" ? 120 : 70 }} />
        )}
      </ScrollView>
      <PriceKeyboardModal
        visible={form.activePriceField !== null}
        onClose={() => form.setActivePriceField(null)}
        onHardwareScan={handleBlockedHardwareScan}
        scanWarning={blockedScanWarning}
        onDismissScanWarning={() => setBlockedScanWarning(null)}
        onKeyPress={(key) => {
          if (key === "enter") {
            if (form.activePriceField === "prateleira") {
              form.setActivePriceField("promocao");
              return;
            }
            if (form.activePriceField === "promocao") {
              form.setActivePriceField(null);
              return;
            }
            if (form.activePriceField === "conteudoLiquido") {
              form.setActivePriceField(null);
              return;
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
            ? "CONTEÚDO LÍQUIDO"
            : ""
        }
        value={
          form.activePriceField === "prateleira"
            ? form.precoPrateleira
            : form.activePriceField === "promocao"
            ? form.precoPromocao
            : form.activePriceField === "conteudoLiquido"
            ? form.conteudoLiquido
            : ""
        }
      />
    </SafeAreaView>
  );
}
