import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import Checkbox from "expo-checkbox";
import { Dropdown } from "react-native-element-dropdown";
import {
  TouchableOpacity,
  View,
  Image,
  Text,
  TextInput,
  ScrollView,
  Modal,
} from "react-native";
import { DrawerActions, useNavigation } from "@react-navigation/native";
import { router } from "expo-router";
import { useLocalSearchParams, useSearchParams } from "expo-router/build/hooks";

export default function FormScan() {
  const [completedItems, setCompletedItems] = useState([]);
  const { ean } = useLocalSearchParams();
  const navigation = useNavigation();
  const params = useSearchParams();
  const name = params.get("name");
  const products = [
    {
      name: "Frango",
      image: require("../../assets/images/products/chicken.jpeg"),
    },
    {
      name: "Morangos",
      image: require("../../assets/images/products/strawberry.jpeg"),
    },
    {
      name: "Cogumelos",
      image: require("../../assets/images/products/mushrooms.jpeg"),
    },
  ];
  const [optionsArray, setOptionsArray] = useState([
    { label: "Em cartão", value: "1" },
    { label: "Leve 3 pague 2", value: "2" },
    { label: "Desconto Direto", value: "3" },
  ]);
  const [optionsArrayProduct, setArrayProduct] = useState([
    { label: "Sim", value: "1" },
    { label: "Não", value: "2" },
  ]);
  const [selectedValue, setSelectedValue] = useState(null);
  const [selectedValueProduct, setSelectedValueProduct] = useState(
    optionsArrayProduct[0].value,
  );
  const [open, setOpen] = useState(false);
  const product = products.find((p) => p.name === name);
  const [isChecked, setIsChecked] = useState(false);
  const [codigoEan, setcodigoEan] = useState("");
  const [preco, setPreco] = useState("");
  const [descricao, setDescricao] = useState("");
  const [modalVisible, setModalVisible] = useState(false);

  const handleChange = (item: any) => {
    setSelectedValueProduct(item.value);

    if (item.value === "2") {
      setModalVisible(true);
    }
  };

  useEffect(() => {
    if (ean) {
      setcodigoEan(ean as string);
    }
  }, [ean]);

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
        <Text style={GLOBAL_STYLES.textTitleListOfProducts}>FORMULÁRIO</Text>
      </View>
      <View style={[GLOBAL_STYLES.card, { width: "85%" }]}>
        {product ? (
          <>
            <Image
              source={product.image}
              style={{
                width: "100%",
                height: 150,
                marginBottom: 10,
                borderTopLeftRadius: 16,
                borderTopRightRadius: 16,
              }}
            />
            <Text
              style={{
                color: COLORS.black,
                textAlign: "center",
                fontSize: FONT_SIZE.xlarge,
              }}
            >
              {product.name}
            </Text>
          </>
        ) : (
          <Text>No product found</Text>
        )}
      </View>
      <ScrollView style={{ padding: 20, width: "95%", marginLeft: 10 }}>
        <View style={{ flexDirection: "row", width: "100%", marginTop: 20 }}>
          <View
            style={[GLOBAL_STYLES.backgroundFormTextInput, { width: "80%" }]}
          >
            <TextInput
              value={codigoEan}
              onChangeText={setcodigoEan}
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
          <Dropdown
            style={{
              marginTop: 10,
              width: "100%",
              borderRadius: 5,
              padding: 10,
              borderWidth: 1,
              borderColor: "#ccc",
              paddingHorizontal: 10,
              backgroundColor: "white",
            }}
            placeholderStyle={{ color: "#999", fontSize: 16 }}
            selectedTextStyle={{ fontSize: 16 }}
            data={optionsArray}
            labelField="label"
            valueField="value"
            placeholder="Selecione uma opção"
            value={selectedValue}
            onChange={(item: any) => {
              setSelectedValue(item.value);
            }}
          />
        )}
        <Text
          style={{
            color: COLORS.black,
            fontSize: FONT_SIZE.large,
            marginTop: 20,
            marginBottom: 10,
          }}
        >
          PREÇO
        </Text>
        <View style={GLOBAL_STYLES.backgroundFormTextInput}>
          <TextInput
            value={preco}
            placeholderTextColor={COLORS.gray}
            style={GLOBAL_STYLES.textInputForm}
            placeholder="Insira o preço"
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
          DESCRIÇÃO
        </Text>
        <View style={GLOBAL_STYLES.backgroundFormTextInput}>
          <TextInput
            placeholder="Insira uma descrição..."
            multiline={true}
            numberOfLines={4}
            placeholderTextColor={COLORS.gray}
            style={[
              GLOBAL_STYLES.textInputForm,
              { height: 100, paddingTop: 10 },
            ]}
          />
        </View>
        <TouchableOpacity
          style={[GLOBAL_STYLES.button, { marginTop: 30, width: "100%" }]}
          onPress={() => {
            router.replace({
              pathname: "/listOfProducts",
              params: { completed: name },
            });
          }}
        >
          <Text style={GLOBAL_STYLES.buttonText}>GUARDAR</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}
