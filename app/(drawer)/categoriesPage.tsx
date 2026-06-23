import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { Ionicons } from "@expo/vector-icons";
import React, { useState, useCallback } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { TouchableOpacity, View, Image, Text, FlatList, ActivityIndicator } from "react-native";
import { DrawerActions, useNavigation, useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";
import { apiFetch } from "../services/api";
import { getSelectedWeek, getSelectedInsignia, getSelectedLoja, saveSelectedCategory } from "../storage/selectionService";
import { cacheProducts, getCachedProducts } from "../storage/offlineService";

export default function CategoriesPage() {
  const navigation = useNavigation();
  const [categories, setCategories] = useState<string[]>([]);
  const [articles, setArticles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const getCategoryImage = (categoryName: string) => {
    const name = categoryName.toUpperCase();
    // Specific fruits first
    if (name.includes("ANANAS")) {
      return { uri: "https://images.unsplash.com/photo-1550258987-190a2d41a8ba?w=500&auto=format&fit=crop&q=80" }; // Pineapple
    }
    if (name.includes("ABOBORA") || name.includes("ABÓBORA")) {
      return { uri: "https://images.unsplash.com/photo-1506976785307-8732e854ad03?w=500&auto=format&fit=crop&q=80" }; // Pumpkin
    }
    if (name.includes("ABACATE")) {
      return { uri: "https://images.unsplash.com/photo-1523049673857-eb18f1d7b578?w=500&auto=format&fit=crop&q=80" }; // Avocado
    }
    if (name.includes("BANANA")) {
      return { uri: "https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?w=500&auto=format&fit=crop&q=80" }; // Banana
    }
    if (name.includes("MACA") || name.includes("MAÇÃ")) {
      return { uri: "https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?w=500&auto=format&fit=crop&q=80" }; // Apple
    }
    if (name.includes("PERA") || name.includes("PÊRA")) {
      return { uri: "https://images.unsplash.com/photo-1615485290382-441e4d049cb5?w=500&auto=format&fit=crop&q=80" }; // Pear
    }
    if (name.includes("MORANGO")) {
      return { uri: "https://images.unsplash.com/photo-1464965911861-746a04b4bca6?w=500&auto=format&fit=crop&q=80" }; // Strawberry
    }
    if (name.includes("MELAO") || name.includes("MELÃO") || name.includes("MELANCIA") || name.includes("MELOA")) {
      return { uri: "https://images.unsplash.com/photo-1589984662646-e7b2e4962f18?w=500&auto=format&fit=crop&q=80" }; // Melons
    }
    if (name.includes("KIWI")) {
      return { uri: "https://images.unsplash.com/photo-1585052201332-b8c0ce30972f?w=500&auto=format&fit=crop&q=80" }; // Kiwi
    }
    if (name.includes("MAMÃO") || name.includes("MAMAO") || name.includes("PAPAIA")) {
      return { uri: "https://images.unsplash.com/photo-1526318896980-cf78c088247c?w=500&auto=format&fit=crop&q=80" }; // Papaya
    }
    if (name.includes("MANGA")) {
      return { uri: "https://images.unsplash.com/photo-1553279768-865429fa0078?w=500&auto=format&fit=crop&q=80" }; // Mango
    }
    if (name.includes("CITRINOS") || name.includes("LARANJA") || name.includes("LIMÃO") || name.includes("LIMAO")) {
      return { uri: "https://images.unsplash.com/photo-1611080626919-7cf5a9dbab5b?w=500&auto=format&fit=crop&q=80" }; // Citrus
    }
    if (name.includes("UVAS") || name.includes("UVA")) {
      return { uri: "https://images.unsplash.com/photo-1537640538966-79f369143f8f?w=500&auto=format&fit=crop&q=80" }; // Grapes
    }

    // Specific vegetables
    if (name.includes("BATATA")) {
      return { uri: "https://images.unsplash.com/photo-1518977676601-b53f82aba655?w=500&auto=format&fit=crop&q=80" }; // Potato
    }
    if (name.includes("CEBOLA")) {
      return { uri: "https://images.unsplash.com/photo-1508747703725-719ae2c13d4b?w=500&auto=format&fit=crop&q=80" }; // Onion
    }
    if (name.includes("CENOURA")) {
      return { uri: "https://images.unsplash.com/photo-1598170845058-32b9d6a5da37?w=500&auto=format&fit=crop&q=80" }; // Carrot
    }
    if (name.includes("TOMATE")) {
      return { uri: "https://images.unsplash.com/photo-1595855759920-86582396756a?w=500&auto=format&fit=crop&q=80" }; // Tomato
    }
    if (name.includes("ALFACE")) {
      return { uri: "https://images.unsplash.com/photo-1622206194165-d27f5379cd74?w=500&auto=format&fit=crop&q=80" }; // Lettuce
    }
    if (name.includes("ALHO")) {
      return { uri: "https://images.unsplash.com/photo-1540148426945-6cf22a6b2383?w=500&auto=format&fit=crop&q=80" }; // Garlic
    }
    if (name.includes("COGUMELO")) {
      return { uri: "https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?w=500&auto=format&fit=crop&q=80" }; // Mushrooms
    }
    if (name.includes("PIMENTO") || name.includes("PIMENTÃO") || name.includes("PIMENTAO")) {
      return { uri: "https://images.unsplash.com/photo-1563565312-82c51e4b3c4f?w=500&auto=format&fit=crop&q=80" }; // Peppers
    }
    if (name.includes("COUVE") || name.includes("REPOLLO")) {
      return { uri: "https://images.unsplash.com/photo-1587570220977-628d54215886?w=500&auto=format&fit=crop&q=80" }; // Cabbage
    }
    if (name.includes("COURGETTE")) {
      return { uri: "https://images.unsplash.com/photo-1572453800999-e8d2d1589b7c?w=500&auto=format&fit=crop&q=80" }; // Zucchini
    }
    if (name.includes("PEPINO")) {
      return { uri: "https://images.unsplash.com/photo-1604948501466-4e9c3e961565?w=500&auto=format&fit=crop&q=80" }; // Cucumber
    }

    // Drinks, Wine, Beer
    if (name.includes("VINHO")) {
      return { uri: "https://images.unsplash.com/photo-1510812431401-41d2bd2722f3?w=500&auto=format&fit=crop&q=80" }; // Wine
    }
    if (name.includes("CERVEJA")) {
      return { uri: "https://images.unsplash.com/photo-1608270586620-248524c67de9?w=500&auto=format&fit=crop&q=80" }; // Beer
    }
    if (name.includes("WHISKY") || name.includes("DESTILADOS") || name.includes("AGUARDENTE") || name.includes("SIDRA")) {
      return { uri: "https://images.unsplash.com/photo-1527061011665-3652c757a4d4?w=500&auto=format&fit=crop&q=80" }; // Spirits/Whisky
    }
    if (name.includes("AGUAS") || name.includes("SUMO") || name.includes("REFRIGERANTE") || name.includes("ICE TEA") || name.includes("COLA") || name.includes("NECTAR") || name.includes("BEBIDA")) {
      return { uri: "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=500&auto=format&fit=crop&q=80" }; // General soft drinks/juice
    }

    // Meat, Fish, Seafood
    if (name.includes("PEIXE") || name.includes("BACALHAU") || name.includes("DOURADA") || name.includes("ROBALO") || name.includes("SALMÃO") || name.includes("SALMAO") || name.includes("SURIMI") || name.includes("ATUM")) {
      return { uri: "https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?w=500&auto=format&fit=crop&q=80" }; // Fish
    }
    if (name.includes("MARISCO") || name.includes("CAMARAO") || name.includes("MOLUSCOS")) {
      return { uri: "https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=500&auto=format&fit=crop&q=80" }; // Seafood
    }
    if (name.includes("CARNE") || name.includes("BOVINO") || name.includes("PORCO") || name.includes("AVES") || name.includes("ALHEIRA") || name.includes("BACON") || name.includes("FIAMBRE") || name.includes("CHOURIÇO") || name.includes("PRESUNTO") || name.includes("SALSICHAS")) {
      return { uri: "https://images.unsplash.com/photo-1603048588665-791ca8aea617?w=500&auto=format&fit=crop&q=80" }; // Meat
    }

    // Bakery, Bread, Pastry
    if (name.includes("PADARIA") || name.includes("PASTELARIA") || name.includes("DOCE") || name.includes("BOLACHA") || name.includes("PAO") || name.includes("PÃO") || name.includes("BAGUETE") || name.includes("CARCACA") || name.includes("BROA") || name.includes("BOLO") || name.includes("BISCOITO")) {
      return { uri: "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=500&auto=format&fit=crop&q=80" }; // Bakery
    }

    // Dairy
    if (name.includes("IOGURTE") || name.includes("LEITE") || name.includes("QUEIJO") || name.includes("QJ") || name.includes("NATAS") || name.includes("MANTEIGA") || name.includes("MARGARINA")) {
      return { uri: "https://images.unsplash.com/photo-1628088062854-d1870b4553cb?w=500&auto=format&fit=crop&q=80" }; // Dairy
    }

    // Cleaning, Laundry
    if (name.includes("LIMPEZA") || name.includes("LAVA") || name.includes("DETERGENTE") || name.includes("AMACIADOR") || name.includes("LIXIVIA") || name.includes("AMBIENTADOR") || name.includes("ESFREG") || name.includes("SACO") || name.includes("ABRASIV") || name.includes("ABSORVENT") || name.includes("ADITIVO") || name.includes("PANO") || name.includes("CERA")) {
      return { uri: "https://images.unsplash.com/photo-1581578731548-c64695cc6952?w=500&auto=format&fit=crop&q=80" }; // Cleaning
    }

    // Hygiene, Cosmetics, Baby
    if (name.includes("HIGIENE") || name.includes("CHAMPO") || name.includes("CONDICIONADOR") || name.includes("GEL BANHO") || name.includes("SABONETE") || name.includes("PERFUMADOR") || name.includes("CREME") || name.includes("LAMINA") || name.includes("DESODORIZANTE") || name.includes("FRALDA") || name.includes("PENSO") || name.includes("TAMPO") || name.includes("INCONTINENTE") || name.includes("DENTIFRICO") || name.includes("PASTA") || name.includes("ESCOVA") || name.includes("ELIXIR") || name.includes("ALGODAO") || name.includes("ROSTO") || name.includes("DEPILACAO") || name.includes("CUIDADO") || name.includes("BARBEAR")) {
      return { uri: "https://images.unsplash.com/photo-1556228720-195a672e8a03?w=500&auto=format&fit=crop&q=80" }; // Hygiene
    }

    // Pets
    if (name.includes("CÃO") || name.includes("CAO") || name.includes("GATO") || name.includes("ANIMAIS") || name.includes("PET")) {
      return { uri: "https://images.unsplash.com/photo-1583511655857-d19b40a7a54e?w=500&auto=format&fit=crop&q=80" }; // Pets
    }

    // Coffee, Tea
    if (name.includes("CAFE") || name.includes("CAFÉ") || name.includes("CHA") || name.includes("CHÁ") || name.includes("INFUS") || name.includes("MISTURA")) {
      return { uri: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=500&auto=format&fit=crop&q=80" }; // Coffee & Tea
    }

    // General Food / Fruits & Veg fallback
    if (name.includes("FRUTA")) {
      return { uri: "https://images.unsplash.com/photo-1619546813926-a78fa6372cd2?w=500&auto=format&fit=crop&q=80" };
    }
    if (name.includes("LEGUME")) {
      return { uri: "https://images.unsplash.com/photo-1566385101042-1a010c129fa6?w=500&auto=format&fit=crop&q=80" };
    }
    // Fallback: general grocery pantry
    return { uri: "https://images.unsplash.com/photo-1542838132-92c53300491e?w=500&auto=format&fit=crop&q=80" };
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
              new Set(cached.map((item: any) => item.descricaoCategoria).filter(Boolean))
            ) as string[];
            setCategories(uniqueCats);
            setLoading(false);
          }

          // 2. Fetch fresh list from server in background/fallback
          try {
            const res = await apiFetch(`/api/cabaz/search?semana=${encodeURIComponent(week)}&insignia=${encodeURIComponent(insignia)}&loja=${encodeURIComponent(loja)}&size=2000`);
            if (res.ok) {
              const data = await res.json();
              const freshArticles = data.content || [];
              await cacheProducts(week, insignia, loja, freshArticles);
              setArticles(freshArticles);
              const uniqueCats = Array.from(
                new Set(freshArticles.map((item: any) => item.descricaoCategoria).filter(Boolean))
              ) as string[];
              setCategories(uniqueCats);
            }
          } catch (apiErr) {
            console.log("Background categories sync error (possibly offline):", apiErr);
          }
        } catch (e) {
          console.error("Error loading categories:", e);
        } finally {
          setLoading(false);
        }
      };

      fetchCategories();
    }, [])
  );

  const handleCategorySelect = async (category: string) => {
    await saveSelectedCategory(category);
    router.replace("/(drawer)/listOfProducts");
  };

  const isCategoryCompleted = (categoryName: string) => {
    const catProducts = articles.filter(p => p.descricaoCategoria === categoryName);
    if (catProducts.length === 0) return false;
    return catProducts.every(p => p.recolhido);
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

          <View style={GLOBAL_STYLES.rightPlaceholderNavbar} />
        </View>
      </SafeAreaView>

      <View style={GLOBAL_STYLES.viewTitleListOfProducts}>
        <Text style={GLOBAL_STYLES.textTitleListOfProducts}>
          SELECIONE UMA CATEGORIA
        </Text>
      </View>

      {loading ? (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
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
                style={[
                  GLOBAL_STYLES.card,
                  completed && { opacity: 0.85 }
                ]}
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
