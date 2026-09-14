import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import Checkbox from "expo-checkbox";
import { Keyboard } from "react-native";
import PriceKeyboardModal from "../components/PriceKeyboardModal";
import {
  TouchableOpacity,
  View,
  Image,
  Text,
  TextInput,
  ScrollView,
} from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";
import { useLocalSearchParams } from "expo-router/build/hooks";
import { useFormScan } from "../hooks/useFormScan";

export default function newProduct() {
  const navigation = useNavigation();
  const { ean, name } = useLocalSearchParams<{ ean?: string; name?: string }>();

  const form = useFormScan();

  const [isChecked, setIsChecked] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const products = [
    { name: "Frango", concorrencia: "Frango 200g Continente" },
    { name: "Morangos", concorrencia: "Morango 230g Continente" },
    { name: "Cogumelos", concorrencia: "Cogumelos 200g Enlatado Continente" },
  ];

  const product = products.find((p) => p.name === name);

  useEffect(() => {
    if (ean) form.setcodigoEan(String(ean));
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

  const handleSubmit = () => {
    router.replace({
      pathname: "/listOfProducts",
      params: { completed: name },
    });
  };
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
            onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
          >
            <Ionicons
              name="menu"
              size={FONT_SIZE.xxlarge}
              color={COLORS.white}
            />
          </TouchableOpacity>

          <View style={GLOBAL_STYLES.logoNavbarContainer}>
            <Image
              source={require("@/assets/images/promo_scanner.jpg")}
              style={GLOBAL_STYLES.logoNavbar}
            />
          </View>

          <View style={GLOBAL_STYLES.rightPlaceholderNavbar} />
        </View>
      </SafeAreaView>
      <View style={GLOBAL_STYLES.viewTitleListOfProducts}>
        <Text style={GLOBAL_STYLES.textTitleListOfProducts}>
          ADICIONAR PRODUTO
        </Text>
      </View>
      <ScrollView
        ref={form.scrollRef}
        keyboardShouldPersistTaps="handled"
        style={{ padding: 20, width: "95%", marginLeft: 10 }}
        contentContainerStyle={{
          paddingBottom: keyboardVisible ? 250 : 40,
        }}
      >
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
              value={form.nomeProduto}
              onChangeText={form.setNomeProduto}
              placeholder="Insira o nome do Produto"
              style={GLOBAL_STYLES.textInputForm}
            />
          </View>
        </TouchableOpacity>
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
            />
          </View>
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
          onPress={() => form.setActivePriceField("prateleira")}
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
          <Checkbox
            value={isChecked}
            onValueChange={setIsChecked}
            color={isChecked ? COLORS.secondary : undefined}
            style={{
              width: 22,
              height: 22,
              marginTop: 10,
              marginLeft: 10,
            }}
          />
        </View>

        {isChecked && (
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
        <TouchableOpacity>
          <View style={GLOBAL_STYLES.backgroundFormTextInput}>
            <TextInput
              ref={form.tipoMarcaRef}
              value={form.tipoMarca}
              onChangeText={form.setTipoMarca}
              placeholder="Insira Tipo de Marca"
              style={GLOBAL_STYLES.textInputForm}
              onFocus={() => form.focusAndScroll(form.tipoMarcaRef)}
              returnKeyType="next"
              onSubmitEditing={() => form.conteudoLiquidoRef.current?.focus()}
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
          CONTEÚDO LÍQUIDO
        </Text>
        <TouchableOpacity>
          <View style={GLOBAL_STYLES.backgroundFormTextInput}>
            <TextInput
              ref={form.conteudoLiquidoRef}
              value={form.conteudoLiquido}
              onChangeText={form.setConteudoLiquido}
              placeholder="Insira Conteudo Liquido"
              style={GLOBAL_STYLES.textInputForm}
              onFocus={() => form.focusAndScroll(form.conteudoLiquidoRef)}
              returnKeyType="next"
              onSubmitEditing={() => form.umvRef.current?.focus()}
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
        <TouchableOpacity>
          <View style={GLOBAL_STYLES.backgroundFormTextInput}>
            <TextInput
              ref={form.umvRef}
              value={form.umv}
              onChangeText={form.setUmv}
              placeholder="Insira UMV"
              style={GLOBAL_STYLES.textInputForm}
              onFocus={() => form.focusAndScroll(form.umvRef)}
              returnKeyType="next"
              onSubmitEditing={() => form.observacoesRef.current?.focus()}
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
          OBSERVAÇÔES
        </Text>
        <View style={GLOBAL_STYLES.backgroundFormTextInput}>
          <TextInput
            ref={form.observacoesRef}
            onChangeText={form.setObservacoes}
            value={form.observacoes}
            placeholder="Insira uma observação..."
            multiline={true}
            numberOfLines={4}
            textAlignVertical="top"
            placeholderTextColor={COLORS.gray}
            style={[
              GLOBAL_STYLES.textInputForm,
              { height: 100, paddingTop: 10 },
            ]}
            onFocus={() => form.focusAndScroll(form.observacoesRef)}
            returnKeyType="done"
            onSubmitEditing={handleSubmit}
            onKeyPress={({ nativeEvent }) => {
              if (nativeEvent.key === "Enter") {
                handleSubmit();
              }
            }}
          />
        </View>
        <TouchableOpacity
          style={[GLOBAL_STYLES.button, { marginTop: 30, width: "100%" }]}
          onPress={handleSubmit}
        >
          <Text style={GLOBAL_STYLES.buttonText}>GUARDAR</Text>
        </TouchableOpacity>
      </ScrollView>
      <PriceKeyboardModal
        visible={form.activePriceField !== null}
        onClose={() => form.setActivePriceField(null)}
        onKeyPress={form.handlePriceKeyPress}
      />
    </View>
  );
}
