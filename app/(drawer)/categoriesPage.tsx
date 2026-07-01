import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useState, useCallback } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  TouchableOpacity,
  View,
  Image,
  Text,
  FlatList,
  ActivityIndicator,
} from "react-native";
import {
  DrawerActions,
  useNavigation,
  useFocusEffect,
} from "@react-navigation/native";
import { router } from "expo-router";
import { apiFetch } from "../services/api";
import {
  getSelectedWeek,
  getSelectedInsignia,
  getSelectedLoja,
  saveSelectedCategory,
} from "../storage/selectionService";
import { cacheProducts, getCachedProducts } from "../storage/offlineService";

export default function CategoriesPage() {
  const navigation = useNavigation();
  const [categories, setCategories] = useState<string[]>([]);
  const [articles, setArticles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const getCategoryImage = (divisionName: string) => {
    const name = (divisionName || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .trim();

    if (name.includes("BASICOS") || name.includes("ALIMENTAR") || name.includes("MERCEARIA") || name.includes("CERELAC")) {
      return require("@/assets/images/categories/basicos_alimentares.png");
    }
    if (name.includes("TAKE-AWAY")) {
      return require("@/assets/images/categories/take-away.png");
    }
    if (name.includes("SNACK") || name.includes("DOCE") || name.includes("SOBREMESA")) {
      return require("@/assets/images/categories/snacks_doces.png");
    }
    if (name.includes("PRODUTOS LACTEOS") || name.includes("LACTEOS") || name.includes("DERIVADOS DE LEITE")) {
      return require("@/assets/images/categories/produtos_lacteos.png");
    }
    if (name.includes("CONGELADOS") || name.includes("GELADOS")) {
      return require("@/assets/images/categories/congelados.png");
    }
    if (name.includes("MENAGE") || name.includes("MENAJE") || name.includes("UTENSILIOS")) {
      return require("@/assets/images/categories/menage.png");
    }
    if (name.includes("BACALHAU") || name.includes("CODFISH")) {
      return require("@/assets/images/categories/bacalhau.png");
    }
    if (name.includes("LEITE") || name.includes("LEITES") || name.includes("LACTOSE") || name.includes("DERIVADOS DE LEITE")) {
      return require("@/assets/images/categories/leites.png");
    }
    if (name.includes("PRONTO A COMER") || name.includes("COMIDA PRONTA")) {
      return require("@/assets/images/categories/pronto_a_comer.png");
    }
    if (name.includes("CHARCUTARIA") || name.includes("ENCHIDOS") || name.includes("FIAMBRES") || name.includes("FIAMBRE")) {
      return require("@/assets/images/categories/charcutaria.png");
    }
    if (name.includes("ALIMENTACAO CORRENTE") || name.includes("ENLATADOS") || name.includes("COMIDA EM LATA")) {
      return require("@/assets/images/categories/alimentacao_corrente.png");
    }
    if (name.includes("CERVEJA") || name.includes("CERVEJAS") || name.includes("CERVEJAS ARTESANAIS") || name.includes("CERVEJAS ESPECIAIS")) {
      return require("@/assets/images/categories/cervejas.png");
    }
    if (name.includes("CASA E JARDIM") || name.includes("JARDIM") || name.includes("DECORACAO")) {
      return require("@/assets/images/categories/casa_e_jardim.png");
    }
    if (name.includes("COMIDA PARA ANIMAIS") || name.includes("COMIDA DE GATO") || name.includes("COMIDA DE CACHORRO") || name.includes("RACAO")) {
      return require("@/assets/images/categories/comida_para_animais.png");
    }
     if (name.includes("QUEIJOS") || name.includes("QUEIJO") || name.includes("QUEIJO TIPO") || name.includes("QUEIJO TIPO FRESCO") || name.includes("QUEIJO TIPO CURADO")) {
      return require("@/assets/images/categories/queijos.png");
    }
    if (name.includes("PROD. CONFEITARIA") || name.includes("PRODUTOS DE CONFEITARIA") || name.includes("PRODUTOS PARA CONFEITARIA")) {
      return require("@/assets/images/categories/produtos_confeitaria.png");
    }
    if (name.includes("PERFUMARIA") || name.includes("PERFUMES") || name.includes("PERFUMARIA E COSMETICOS") || name.includes("COSMETICOS")) {
      return require("@/assets/images/categories/perfumaria.png");
    }
    if (name.includes("FRUTA") || name.includes("VEGETAL") || name.includes("LEGUME")) {
      return require("@/assets/images/categories/frutas_vegetais.png");
    }
    if (name.includes("PARAFARMACIA") || name.includes("FARMACIA") || name.includes("POMADAS") || name.includes("MEDICAMENTOS") || name.includes("MEDICINA")) {
      return require("@/assets/images/categories/parafarmacia.png");
    }
    if (name.includes("TALHO") || name.includes("CARNE") || name.includes("CARNES")) {
      return require("@/assets/images/categories/talho.png");
    }
    if (name.includes("PEIXE") || name.includes("PEIXARIA")) {
      return require("@/assets/images/categories/peixaria.png");
    }
    if (name.includes("REFRIGERANTE") || name.includes("REFRIGERANTES")) {
      return require("@/assets/images/categories/refrigerantes.png");
    }
    if (name.includes("PADARIA") || name.includes("PASTELARIA") || name.includes("PADARIA/PASTELARIA")) {
      return require("@/assets/images/categories/padaria_pastelaria.png");
    }
    if (name.includes("QUINQUILHARIA") || name.includes("PRODUTOS PARA CARROS") || name.includes("CARROS") || name.includes("AUTOMOVEL") || name.includes("AUTOMOVELISMO")) {
      return require("@/assets/images/categories/quinquilharia.png");
    }
    if (name.includes("ESSENCIAIS") || name.includes("BENS") || name.includes("BENS ESSENCIAIS")) {
      return require("@/assets/images/categories/bens_essenciais.png");
    }
    if (name.includes("AGUA") || name.includes("AGUAS")) {
      return require("@/assets/images/categories/aguas.png");
    }
    if (name.includes("VINHO") || name.includes("VINHOS")) {
      return require("@/assets/images/categories/vinhos.png");
    }
    if (name.includes("DESTILADOS") || name.includes("DESTILADO") || name.includes("LICORES") || name.includes("LICOR")) {
      return require("@/assets/images/categories/destilados.png");
    }
    if (name.includes("PAPELARIA") || name.includes("PAPEIS") || name.includes("PAPEL") || name.includes("ESCRITORIO")) {
      return require("@/assets/images/categories/papelaria.png");
    }
    if (name.includes("LAR") || name.includes("LIMPEZA") || name.includes("HIGIENE LAR") || name.includes("AJAX")) {
      return require("@/assets/images/categories/higiene_e_lar.png");
    }
    if (name.includes("DETERGENTES") || name.includes("DETERGENTE") || name.includes("LAVA-ROUPAS") || name.includes("LAVA LOIÇA")) {
      return require("@/assets/images/categories/detergentes.png");
    }
    if (name.includes("CUIDADO") || name.includes("PESSOAL") || name.includes("HIGIENE PESSOAL")) {
      return require("@/assets/images/categories/higiene_pessoal.png");
    }
    if (name.includes("OVO") || name.includes("OVOS")) {
      return require("@/assets/images/categories/ovos.png");
    }
    return require("@/assets/images/categories/default.png");
  };

  useFocusEffect(
    useCallback(() => {
      const fetchCategories = async () => {
        try {
          const week = await getSelectedWeek();
          const insignia = await getSelectedInsignia();
          const loja = await getSelectedLoja();

          if (!week || !insignia || !loja) {
            setLoading(false);
            return;
          }

          // 1. Try to load from local cache first
          let cached = await getCachedProducts(week, insignia, loja);
          if (cached) {
            setArticles(cached);
            const uniqueCats = Array.from(
              new Set(
                cached
                  .map((item: any) => item.descricaoDivisao)
                  .filter(Boolean),
              ),
            ) as string[];
            setCategories(uniqueCats);
            setLoading(false);
          }

          // 2. Fetch fresh list from server in background/fallback
          try {
            const res = await apiFetch(
              `/api/cabaz/search?semana=${encodeURIComponent(week)}&insignia=${encodeURIComponent(insignia)}&loja=${encodeURIComponent(loja)}&size=2000`,
            );
            if (res.ok) {
              const data = await res.json();
              const freshArticles = data.content || [];
              await cacheProducts(week, insignia, loja, freshArticles);
              setArticles(freshArticles);
              const uniqueCats = Array.from(
                new Set(
                  freshArticles
                    .map((item: any) => item.descricaoDivisao)
                    .filter(Boolean),
                ),
              ) as string[];
              setCategories(uniqueCats);
            }
          } catch (apiErr) {
            console.log(
              "Background categories sync error (possibly offline):",
              apiErr,
            );
          }
        } catch (e) {
          console.error("Error loading categories:", e);
        } finally {
          setLoading(false);
        }
      };

      fetchCategories();
    }, []),
  );

  const handleCategorySelect = async (category: string) => {
    await saveSelectedCategory(category);
    router.replace("/(drawer)/listOfProducts");
  };

  const isCategoryCompleted = (categoryName: string) => {
    const catProducts = articles.filter(
      (p) => p.descricaoDivisao === categoryName,
    );
    if (catProducts.length === 0) return false;
    return catProducts.every((p) => p.recolhido);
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
            onPress={() => router.replace("/(drawer)/scanOptions")}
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

      <View style={GLOBAL_STYLES.viewTitleListOfProducts}>
        <Text style={GLOBAL_STYLES.textTitleListOfProducts}>
          SELECIONE UMA DIVISÃO
        </Text>
      </View>

      {loading ? (
        <View
          style={{ flex: 1, justifyContent: "center", alignItems: "center" }}
        >
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={categories}
          keyExtractor={(item, index) => index.toString()}
          contentContainerStyle={{ padding: 16 }}
          renderItem={({ item }) => {
            const completed = isCategoryCompleted(item);
            return (
              <TouchableOpacity
                style={[GLOBAL_STYLES.card, completed && { opacity: 0.85 }]}
                onPress={() => handleCategorySelect(item)}
                disabled={completed}
              >
                <Image
                  source={getCategoryImage(item)}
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
                    paddingBottom: 10,
                  }}
                >
                  {item}
                </Text>

                {completed && (
                  <View
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      backgroundColor: "rgba(255, 255, 255, 0.85)",
                      borderRadius: 16,
                      justifyContent: "center",
                      alignItems: "center",
                    }}
                  >
                    <View
                      style={{
                        backgroundColor: "rgba(139, 196, 63, 0.15)",
                        borderRadius: 50,
                        padding: 10,
                        marginBottom: 5,
                      }}
                    >
                      <Ionicons
                        name="checkmark-circle"
                        size={50}
                        color={COLORS.primary}
                      />
                    </View>
                    <Text
                      style={{
                        color: COLORS.primary,
                        fontSize: FONT_SIZE.medium,
                        fontWeight: "bold",
                        letterSpacing: 1.2,
                      }}
                    >
                      CONCLUÍDO
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );
}
