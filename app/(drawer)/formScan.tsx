import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState, useCallback } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
// @ts-ignore
import Checkbox from "expo-checkbox";
import { Keyboard, ActivityIndicator, Alert, Platform } from "react-native";
import PriceKeyboardModal from "../components/PriceKeyboardModal";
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
} from "@/lib/storage/selectionService";
import {
  getCachedProducts,
  saveCollectionLocally,
  getPendingCollections,
  updateWeeklyStatsCache,
  savePendingCollections,
  removePendingCollection,
} from "@/lib/storage/offlineService";
import AsyncStorage from "@react-native-async-storage/async-storage";

export default function FormScan() {
  const navigation = useNavigation();
  const { id, ean } = useLocalSearchParams<{ id?: string; ean?: string }>();

  const form = useFormScan();
  const [product, setProduct] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [isChecked, setIsChecked] = useState(false);
  const [naoEncontrado, setNaoEncontrado] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [tipoMarcaDropdownOpen, setTipoMarcaDropdownOpen] = useState(false);
  const [umvDropdownOpen, setUmvDropdownOpen] = useState(false);
  const [pesoVariavel, setPesoVariavel] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    form.setPesoVariavel(pesoVariavel);
  }, [pesoVariavel]);

  useFocusEffect(
    useCallback(() => {
      setReloadToken((value) => value + 1);
    }, []),
  );

  // Load product details
  useEffect(() => {
    const loadProduct = async () => {
      setProduct(null);
      form.setPrecoPrateleira("");
      form.setPrecoPromocao("");
      form.setTipoMarca("");
      form.setConteudoLiquido("");
      form.setUmv("");
      form.setObservacoes("");
      form.setActivePriceField(null);
      setIsChecked(false);
      setNaoEncontrado(false);
      setPesoVariavel(false);

      if (!id) {
        form.setcodigoEan(ean ? String(ean) : "");
        form.setNomeProduto("");
        setLoading(false);
        return;
      }

      setLoading(true);

      try {
        // 1. Search in local offline cache first
        const week = await getSelectedWeek();
        const insignia = await getSelectedInsignia();
        const loja = await getSelectedLoja();

        let foundProduct = null;
        if (week && insignia && loja) {
          const cached = await getCachedProducts(week, insignia, loja);
          if (cached) {
            foundProduct = cached.find((p: any) => p.id === Number(id));
          }
        }

        // 2. Fallback to API if not in cache
        if (!foundProduct) {
          const res = await apiFetch(`/api/cabaz/${id}`);
          if (res.ok) {
            foundProduct = await res.json();
          }
        }

        if (foundProduct) {
          setProduct(foundProduct);
          const defaultEan =
            foundProduct.ean ||
            (foundProduct.codigoArtigo
              ? String(foundProduct.codigoArtigo)
              : "");
          form.setcodigoEan(defaultEan);
          form.setNomeProduto(foundProduct.descricaoArtigo || "");
          form.setPrecoPrateleira(
            foundProduct.precoRegular ? String(foundProduct.precoRegular) : "",
          );
          form.setPrecoPromocao(
            foundProduct.precoPromocao
              ? String(foundProduct.precoPromocao)
              : "",
          );
          setIsChecked(foundProduct.temPromocao || false);
          setNaoEncontrado(foundProduct.naoEncontrado || false);
          setPesoVariavel(foundProduct.pesoVariavel || false);
          form.setTipoMarca(foundProduct.tipoMarca || "");
          form.setConteudoLiquido(foundProduct.conteudoLiquido || "");
          form.setUmv(foundProduct.umv || "");
          form.setObservacoes(foundProduct.observacoes || "");
        } else {
          form.setcodigoEan(ean ? String(ean) : "");
          form.setNomeProduto("");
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

  const handleSubmit = async () => {
    if (!product) return;

    const week = await getSelectedWeek();
    const insignia = await getSelectedInsignia();
    const loja = await getSelectedLoja();
    const basketId = await getSelectedBasketId();

    let updatedProduct: any;
    let confirmMsg = "";

    if (naoEncontrado) {
      updatedProduct = {
        ...product,
        recolhido: true,
        dataRecolha: new Date().toISOString(),
        naoEncontrado: true,
        precoRegular: null,
        precoPromocao: null,
        temPromocao: false,
        observacoes: form.observacoes,
        semana: week || product.semana,
        insignia: insignia || product.insignia,
        loja: loja || product.loja,
        numeroCabaz: basketId || product.numeroCabaz,
      };
      confirmMsg =
        "O artigo será marcado como NÃO ENCONTRADO e removido da lista.";
    } else {
      const regPrice = form.precoPrateleira
        ? parseFloat(form.precoPrateleira.replace(",", "."))
        : 0;
      const promoPrice =
        isChecked && form.precoPromocao
          ? parseFloat(form.precoPromocao.replace(",", "."))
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

      updatedProduct = {
        ...product,
        ean: form.codigoEan,
        precoRegular: regPrice > 0 ? regPrice : null,
        precoPromocao: isChecked && promoPrice > 0 ? promoPrice : null,
        temPromocao: isChecked,
        tipoMarca: form.tipoMarca,
        conteudoLiquido: form.conteudoLiquido,
        umv: form.umv,
        observacoes: form.observacoes,
        pesoVariavel: pesoVariavel,
        cabazSemanalId: product.id,
        recolhido: true,
        dataRecolha: new Date().toISOString(),
        naoEncontrado: false,
        semana: week || product.semana,
        insignia: insignia || product.insignia,
        loja: loja || product.loja,
        numeroCabaz: basketId || product.numeroCabaz,
      };

      const priceMsg = isChecked
        ? `${regPrice > 0 ? `Prateleira: ${regPrice.toFixed(2)}€ | ` : ""}Promoção: ${promoPrice.toFixed(2)}€`
        : `Prateleira: ${regPrice.toFixed(2)}€`;
      confirmMsg = `Preço levantado: ${priceMsg}`;
    }

    const saveAction = async () => {
      // Calculate changes for weekly progress stats cache
      const wasCollected = !!product.recolhido;
      const isCollected = true; // since it is being saved as collected/naoEncontrado
      await updateWeeklyStatsCache(product.semana, wasCollected, isCollected);

      // Save locally offline
      await saveCollectionLocally(updatedProduct);

      if (Platform.OS === "web") {
        alert("Dados guardados com sucesso!");
      } else {
        Alert.alert("Sucesso", "Dados guardados com sucesso!");
      }
      router.replace("/(drawer)/listOfProducts");
    };

    if (Platform.OS === "web") {
      const confirmSave = window.confirm(
        `Deseja gravar este artigo?\n${confirmMsg}`,
      );
      if (confirmSave) {
        await saveAction();
      }
    } else {
      Alert.alert(
        "Confirmar Gravação",
        `Deseja gravar este artigo?\n${confirmMsg}`,
        [
          { text: "Cancelar", style: "cancel" },
          {
            text: "Gravar",
            onPress: saveAction,
          },
        ],
      );
    }
  };

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.white }}>
      <SafeAreaView
        style={{
          backgroundColor: COLORS.primary,
        }}
        edges={["top"]}
      >
        <View style={GLOBAL_STYLES.navbar}>
          <TouchableOpacity
            style={GLOBAL_STYLES.menuIcon}
            onPress={() => router.replace("/(drawer)/listOfProducts")}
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
      </SafeAreaView>
      <ScrollView
        ref={form.scrollRef}
        keyboardShouldPersistTaps="handled"
        style={{ padding: 20, width: "95%", marginLeft: 10 }}
        contentContainerStyle={{
          paddingBottom: form.activePriceField !== null
            ? 220
            : keyboardVisible
            ? Platform.OS === "ios"
              ? 180
              : 220
            : 40,
        }}
      >
        <View
          style={[
            GLOBAL_STYLES.card2,
            {
              width: "100%",
              height: "auto",
              minHeight: 80,
              paddingVertical: 10,
              paddingHorizontal: 15,
              alignSelf: "center",
            },
          ]}
        >
          {product ? (
            <>
              <Text
                style={{
                  color: COLORS.black,
                  textAlign: "center",
                  fontSize: FONT_SIZE.medium,
                  fontWeight: "bold",
                }}
              >
                {product.descricaoArtigo}
              </Text>
              {product.descricaoArtigoConcorrente && (
                <Text
                  style={{
                    color: COLORS.gray,
                    textAlign: "center",
                    fontSize: FONT_SIZE.small,
                    marginTop: 4,
                  }}
                >
                  {product.descricaoArtigoConcorrente}
                </Text>
              )}
            </>
          ) : (
            <Text>Nenhum produto selecionado</Text>
          )}
        </View>
        <View style={{ flexDirection: "row", width: "100%", marginTop: 20 }}>
          <View
            style={[GLOBAL_STYLES.backgroundFormTextInput, { width: "80%" }]}
          >
            <TextInput
              value={form.codigoEan}
              onChangeText={form.setcodigoEan}
              placeholder="Digite o código EAN"
              placeholderTextColor={COLORS.gray}
              style={[GLOBAL_STYLES.textInputForm, { width: "100%" }]}
              returnKeyType="next"
              onSubmitEditing={() => {
                if (!naoEncontrado) {
                  form.setActivePriceField("prateleira");
                  form.scrollToPrecoPrateleira();
                }
              }}
            />
          </View>
          <TouchableOpacity
            style={[
              GLOBAL_STYLES.button,
              { width: "15%", height: 50, alignSelf: "center", marginLeft: 20 },
            ]}
            onPress={() => {
              router.push(`/scanProduct?id=${product?.id}`);
            }}
          >
            <Ionicons name="barcode-sharp" size={30} color={COLORS.white} />
          </TouchableOpacity>
        </View>

        <View
          style={{ flexDirection: "row", alignItems: "center", marginTop: 20 }}
        >
          <Text
            style={{
              color: COLORS.black,
              fontSize: FONT_SIZE.large,
            }}
          >
            ARTIGO NÃO ENCONTRADO?
          </Text>
          <Checkbox
            value={naoEncontrado}
            onValueChange={(val) => {
              setNaoEncontrado(val);
              if (val) {
                if (Platform.OS === "web") {
                  alert(
                    "Atenção: O artigo será marcado como não encontrado e removido da lista de levantamentos, sem enviar preços para o servidor.",
                  );
                } else {
                  Alert.alert(
                    "Atenção",
                    "Ao selecionar esta opção, o artigo será marcado como não encontrado e removido da lista de levantamentos, sem enviar preços para o servidor.",
                  );
                }
              }
            }}
            color={naoEncontrado ? "#D9534F" : undefined}
            style={{
              width: 22,
              height: 22,
              marginLeft: 15,
            }}
          />
        </View>

        {naoEncontrado && (
          <View
            style={{
              backgroundColor: "#FDF2F2",
              padding: 12,
              borderRadius: 8,
              marginTop: 15,
              borderWidth: 1,
              borderColor: "#F5C6CB",
            }}
          >
            <Text
              style={{
                color: "#D9534F",
                fontSize: FONT_SIZE.small,
                fontWeight: "600",
              }}
            >
              ⚠️ Este artigo será marcado como não disponível/encontrado e será
              removido da lista. Nenhuns dados de preço serão enviados para a
              base de dados.
            </Text>
          </View>
        )}

        {!naoEncontrado && (
          <>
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
                form.setActivePriceField("prateleira");
                form.scrollToPrecoPrateleira();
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
              style={{
                flexDirection: "row",
                alignItems: "center",
                marginTop: 10,
              }}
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
              <Checkbox
                value={isChecked}
                onValueChange={handleCheckboxChange}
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
              <TouchableOpacity
                onPress={() => {
                  form.setActivePriceField("promocao");
                  form.scrollToPromocao();
                }}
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
          </>
        )}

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
          onPress={() => setTipoMarcaDropdownOpen(!tipoMarcaDropdownOpen)}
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

        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 20, marginBottom: 10 }}>
          <Text style={{ color: COLORS.black, fontSize: FONT_SIZE.large, flex: 1 }}>
            PESO VARIÁVEL
          </Text>
          <Checkbox
            value={pesoVariavel}
            onValueChange={(val) => {
              setPesoVariavel(val);
              if (val) {
                form.setConteudoLiquido("");
                form.setActivePriceField("conteudoLiquido");
                form.scrollToConteudoLiquido();
              } else {
                form.setActivePriceField(null);
                form.setConteudoLiquido("");
              }
            }}
            color={pesoVariavel ? COLORS.secondary : undefined}
            style={{ width: 22, height: 22 }}
          />
        </View>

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
        {pesoVariavel ? (
          <TouchableOpacity
            onPress={() => {
              form.setActivePriceField("conteudoLiquido");
              form.scrollToConteudoLiquido();
            }}
          >
            <View style={GLOBAL_STYLES.backgroundFormTextInput}>
              <TextInput
                value={form.conteudoLiquido}
                ref={form.conteudoLiquidoRef}
                placeholder="Insira o peso líquido"
                onFocus={() => form.focusAndScroll(form.conteudoLiquidoRef)}
                editable={false}
                pointerEvents="none"
                style={GLOBAL_STYLES.textInputForm}
              />
            </View>
          </TouchableOpacity>
        ) : (
          <View
            style={[
              GLOBAL_STYLES.backgroundFormTextInput,
              { backgroundColor: "#F0F0F0", height: 50, paddingHorizontal: 15, justifyContent: "center" },
            ]}
          >
            <Text style={{ fontSize: 16, color: COLORS.gray }}>
              {product?.quantidadeLiquida || "Lido da descrição"}
            </Text>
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
          UMV
        </Text>
        <TouchableOpacity onPress={() => setUmvDropdownOpen(!umvDropdownOpen)}>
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
          OBSERVAÇÔES
        </Text>
        <View style={GLOBAL_STYLES.backgroundFormTextInput}>
          <TextInput
            ref={form.observacoesRef}
            onChangeText={form.setObservacoes}
            value={form.observacoes}
            placeholder="Insira uma observação..."
            placeholderTextColor={COLORS.gray}
            style={GLOBAL_STYLES.textInputForm}
            onFocus={() => form.focusAndScroll(form.observacoesRef)}
            returnKeyType="done"
            onSubmitEditing={handleSubmit}
          />
        </View>
        <TouchableOpacity
          style={[
            GLOBAL_STYLES.button,
            {
              marginTop: 46,
              width: "100%",
              marginBottom: Platform.OS === "android" ? 36 : 10, // Avoid overlapping system navbar
            },
          ]}
          onPress={handleSubmit}
        >
          <Text style={GLOBAL_STYLES.buttonText}>GUARDAR</Text>
        </TouchableOpacity>
        {keyboardVisible && form.activePriceField === null && (
          <View style={{ height: Platform.OS === "android" ? 120 : 70 }} />
        )}
      </ScrollView>
      <PriceKeyboardModal
        visible={form.activePriceField !== null}
        onClose={() => form.setActivePriceField(null)}
        onKeyPress={(key) => form.handlePriceKeyPress(key, isChecked)}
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
    </View>
  );
}
