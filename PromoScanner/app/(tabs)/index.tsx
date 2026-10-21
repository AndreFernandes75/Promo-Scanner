import { API_BASE_URL_LOCAL } from "@/lib/config/config";
import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  Modal,
  ScrollView,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
  Platform,
  Alert,
  KeyboardAvoidingView,
} from 'react-native';
import { useRouter } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { cleanAndValidateBarcode } from '@/lib/barcodeValidation';

interface Article {
  id: number;
  semana: string;
  loja: string;
  insignia: string;
  nomeDirector: string;
  nomeCategoryManager: string;
  codigoArea: number;
  descricaoArea: string;
  codigoDivisao: number;
  descricaoDivisao: string;
  codigoFamilia: number;
  descricaoFamilia: string;
  codigoCategoria: number;
  descricaoCategoria: string;
  codigoSubCategoria: number;
  descricaoSubCategoria: string;
  precoRegular: number | null;
  precoPromocao: number | null;
  temPromocao: boolean;
  tipoPromocao: string | null;
  recolhido: boolean;
  dataRecolha: string | null;
  // New fields
  ean: string | null;
  tipoMarca: string | null;
  conteudoLiquido: string | null;
  umv: string | null;
  observacoes: string | null;
}

type CollectionMode = 'OPTIONS' | 'CATEGORY_LIST' | 'CATEGORY_PRODUCTS' | 'PRODUCT_LIST' | 'FREE_SCAN' | 'SCAN_FORM';

const PROMO_TYPES = ['Desconto Direto', 'Poupe Metade', 'Folheto', 'Leve 3 Pague 2', 'Outro'];
const BRAND_TYPES = ['Marca Própria', 'Marca Nacional', 'Outro'];

export default function HomeScreen() {
  const router = useRouter();

  // App settings
  const [semana, setSemana] = useState('');
  const [insignia, setInsignia] = useState('');
  const [store, setStore] = useState('');
  const [setupConfigured, setSetupConfigured] = useState(false);

  // App mode & data
  const [collectionMode, setCollectionMode] = useState<CollectionMode>('OPTIONS');
  const [previousMode, setPreviousMode] = useState<CollectionMode>('OPTIONS');
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(false);

  // Category navigation state
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [filteredArticles, setFilteredArticles] = useState<Article[]>([]);

  // Search state for product list
  const [searchText, setSearchText] = useState('');

  // Active form article state
  const [activeArticle, setActiveArticle] = useState<Article | null>(null);
  const [ean, setEan] = useState('');
  const [precoRegular, setPrecoRegular] = useState('');
  const [precoPromocao, setPrecoPromocao] = useState('');
  const [temPromocao, setTemPromocao] = useState(false);
  const [tipoPromocao, setTipoPromocao] = useState('');
  const [tipoMarca, setTipoMarca] = useState('');
  const [conteudoLiquido, setConteudoLiquido] = useState('');
  const [umv, setUmv] = useState('');
  const [observacoes, setObservacoes] = useState('');

  // Camera permissions & scanner state
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraActive, setCameraActive] = useState(false);
  const [scannedForField, setScannedForField] = useState(false); // scanning for EAN field in form
  const [scannerActiveForFreeMode, setScannerActiveForFreeMode] = useState(false); // free mode scanner active

  // Dropdown selector modal states
  const [promoTypeModalVisible, setPromoTypeModalVisible] = useState(false);
  const [brandTypeModalVisible, setBrandTypeModalVisible] = useState(false);

  // Load session setup on focus
  useEffect(() => {
    checkSetup();
  }, []);

  const checkSetup = async () => {
    try {
      const selectedWeek = await AsyncStorage.getItem('selected_semana');
      const selectedInsignia = await AsyncStorage.getItem('selected_insignia');
      const selectedStore = await AsyncStorage.getItem('selected_store');

      if (selectedWeek && selectedInsignia && selectedStore) {
        setSemana(selectedWeek);
        setInsignia(selectedInsignia);
        setStore(selectedStore);
        setSetupConfigured(true);
        loadArticles(selectedWeek, selectedInsignia, selectedStore);
      } else {
        setSetupConfigured(false);
      }
    } catch (err) {
      console.log('Error checking setup:', err);
    }
  };

  const loadArticles = async (week: string, chosenInsignia: string, chosenStore: string) => {
    setLoading(true);
    const apiBaseUrl = API_BASE_URL_LOCAL;
    try {
      const url = `${apiBaseUrl}/api/cabaz/search?semana=${week}&insignia=${encodeURIComponent(
        chosenInsignia
      )}&loja=${encodeURIComponent(chosenStore)}&page=0&size=2000`;
      
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const content = data.content as Article[];
        setArticles(content);

        // Extract unique divisions
        const cats = Array.from(new Set(content.map((a) => a.descricaoDivisao).filter(Boolean))) as string[];
        setCategories(cats);
      }
    } catch (err) {
      console.log('Error loading articles:', err);
    } finally {
      setLoading(false);
    }
  };

  const triggerHaptic = (type: 'light' | 'success' | 'warning' = 'light') => {
    if (Platform.OS === 'web') return;
    try {
      if (type === 'success') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else if (type === 'warning') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    } catch {}
  };

  // Navigate to configuration flow
  const handleConfigure = () => {
    triggerHaptic();
    router.replace('/week-select' as any);
  };

  // Open the verification form for a specific article
  const openForm = (article: Article, prevMode: CollectionMode) => {
    triggerHaptic();
    setActiveArticle(article);
    setPreviousMode(prevMode);
    
    // Prefill form
    setEan(article.ean || '');
    setPrecoRegular(article.precoRegular ? String(article.precoRegular) : '');
    setPrecoPromocao(article.precoPromocao ? String(article.precoPromocao) : '');
    setTemPromocao(article.temPromocao);
    setTipoPromocao(article.tipoPromocao || '');
    setTipoMarca(article.tipoMarca || '');
    setConteudoLiquido(article.conteudoLiquido || '');
    setUmv(article.umv || '');
    setObservacoes(article.observacoes || '');

    setCollectionMode('SCAN_FORM');
  };

  // Save the verification form
  const saveForm = async () => {
    if (!activeArticle) return;

    const parsedRegular = parseFloat(precoRegular.replace(',', '.'));
    const parsedPromo = parseFloat(precoPromocao.replace(',', '.'));

    if (isNaN(parsedRegular) || parsedRegular <= 0) {
      Alert.alert('Preço Inválido', 'Por favor introduza um preço regular válido.');
      return;
    }

    if (temPromocao && (isNaN(parsedPromo) || parsedPromo <= 0)) {
      Alert.alert('Preço Inválido', 'Por favor introduza um preço de promoção válido.');
      return;
    }

    triggerHaptic('success');
    const apiBaseUrl = API_BASE_URL_LOCAL;

    const updatedArticle: Article = {
      ...activeArticle,
      ean: ean.trim() || null,
      precoRegular: parsedRegular,
      precoPromocao: temPromocao ? parsedPromo : null,
      temPromocao,
      tipoPromocao: temPromocao ? (tipoPromocao || 'Outro') : null,
      tipoMarca: tipoMarca.trim() || null,
      conteudoLiquido: conteudoLiquido.trim() || null,
      umv: umv.trim() || null,
      observacoes: observacoes.trim() || null,
      recolhido: true,
      dataRecolha: new Date().toISOString(),
    };

    // Update local articles list
    setArticles((prev) => prev.map((a) => (a.id === activeArticle.id ? updatedArticle : a)));

    // Send update to database
    try {
      const res = await fetch(`${apiBaseUrl}/api/cabaz/${activeArticle.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedArticle),
      });
      if (res.ok) {
        console.log('Saved to backend successfully.');
      } else {
        console.log('Offline mode: Saved locally only.');
      }
    } catch {
      console.log('Offline mode: Saved locally only.');
    }

    // Return to previous mode
    setCollectionMode(previousMode);
    setActiveArticle(null);
  };

  // Free mode barcode scanned callback
  const handleFreeModeBarcodeScanned = (result: { data: string; type?: string }) => {
    if (!scannerActiveForFreeMode) return;
    const lowerType = (result.type || '').toLowerCase();
    if (
      lowerType.includes('qr') ||
      lowerType.includes('matrix') ||
      lowerType.includes('aztec') ||
      lowerType.includes('pdf417')
    ) {
      return;
    }

    const cleanEan = cleanAndValidateBarcode(result.data);
    if (!cleanEan) return;

    setScannerActiveForFreeMode(false);
    triggerHaptic('success');

    // Look up by EAN or code
    const found = articles.find(
      (a) => (a.ean && a.ean.trim() === cleanEan) || String(a.codigoSubCategoria) === cleanEan
    );

    if (found) {
      openForm(found, 'FREE_SCAN');
    } else {
      Alert.alert(
        'Artigo Não Encontrado',
        `O código "${cleanEan}" não corresponde a nenhum artigo da lista desta loja.`,
        [{ text: 'Tentar Novamente', onPress: () => setScannerActiveForFreeMode(true) }]
      );
    }
  };

  // Form inline barcode scanned callback
  const handleInlineBarcodeScanned = (result: { data: string; type?: string }) => {
    if (!scannedForField) return;
    const lowerType = (result.type || '').toLowerCase();
    if (
      lowerType.includes('qr') ||
      lowerType.includes('matrix') ||
      lowerType.includes('aztec') ||
      lowerType.includes('pdf417')
    ) {
      return;
    }

    const cleanEan = cleanAndValidateBarcode(result.data);
    if (!cleanEan) return;

    setScannedForField(false);
    setCameraActive(false);
    triggerHaptic('success');
    setEan(cleanEan);
  };

  // Camera permissions view
  const renderCameraPermissionView = (onApprove: () => void) => {
    return (
      <View style={styles.permissionView}>
        <MaterialIcons name="photo-camera" size={60} color="#4A7C2F" style={{ marginBottom: 20 }} />
        <Text style={styles.permissionText}>Precisamos de permissão para aceder à câmara e ler os códigos de barras.</Text>
        <TouchableOpacity style={styles.permissionBtn} onPress={async () => {
          const status = await requestPermission();
          if (status.granted) {
            onApprove();
          }
        }}>
          <Text style={styles.permissionBtnText}>DAR PERMISSÃO</Text>
        </TouchableOpacity>
      </View>
    );
  };

  if (!setupConfigured) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" backgroundColor="#4A7C2F" />
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Promo Scanner</Text>
        </View>
        <View style={styles.setupWarning}>
          <MaterialIcons name="settings-suggest" size={80} color="#CCCCCC" />
          <Text style={styles.setupWarningTitle}>Configuração Necessária</Text>
          <Text style={styles.setupWarningDesc}>Por favor, configure primeiro a semana, insígnia e loja para carregar os artigos.</Text>
          <TouchableOpacity style={styles.setupBtn} onPress={handleConfigure}>
            <Text style={styles.setupBtnText}>CONFIGURAR AGORA</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#4A7C2F" />

      {/* Header Bar */}
      <View style={styles.header}>
        {collectionMode !== 'OPTIONS' ? (
          <TouchableOpacity
            style={styles.menuBtn}
            onPress={() => {
              triggerHaptic();
              if (collectionMode === 'CATEGORY_PRODUCTS') {
                setCollectionMode('CATEGORY_LIST');
              } else if (collectionMode === 'SCAN_FORM') {
                setCollectionMode(previousMode);
              } else {
                setCollectionMode('OPTIONS');
                setScannerActiveForFreeMode(false);
              }
            }}
          >
            <MaterialIcons name="arrow-back" size={26} color="#FFFFFF" />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.menuBtn}>
            <MaterialIcons name="menu" size={26} color="#FFFFFF" />
          </TouchableOpacity>
        )}
        <Text style={styles.headerTitle}>Promo Scanner</Text>
        <TouchableOpacity style={styles.profileIndicatorBtn} onPress={handleConfigure}>
          <MaterialIcons name="tune" size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* Active Selection Info */}
      {collectionMode === 'OPTIONS' && (
        <View style={styles.infoStrip}>
          <Text style={styles.infoStripText} numberOfLines={1}>
            Semana: {semana} | Insígnia: {insignia} | Loja: {store}
          </Text>
        </View>
      )}

      {loading ? (
        <ActivityIndicator size="large" color="#4A7C2F" style={{ marginTop: 40, flex: 1 }} />
      ) : (
        <View style={styles.flex}>
          {/* OPTION SELECTION (Screen 1) */}
          {collectionMode === 'OPTIONS' && (
            <View style={styles.container}>
              {/* Option title card */}
              <View style={styles.titleCard}>
                <Text style={styles.titleCardText}>SELECIONE A OPÇÃO DE SCAN</Text>
              </View>

              {/* Action Buttons */}
              <TouchableOpacity
                style={styles.optionBtn}
                activeOpacity={0.8}
                onPress={() => {
                  triggerHaptic();
                  setCollectionMode('CATEGORY_LIST');
                }}
              >
                <Text style={styles.optionBtnText}>DIVISÕES</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.optionBtn}
                activeOpacity={0.8}
                onPress={() => {
                  triggerHaptic();
                  setCollectionMode('PRODUCT_LIST');
                }}
              >
                <Text style={styles.optionBtnText}>LISTA DE PRODUTOS</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.optionBtn}
                activeOpacity={0.8}
                onPress={async () => {
                  triggerHaptic();
                  if (!permission || !permission.granted) {
                    const status = await requestPermission();
                    if (!status.granted) return;
                  }
                  setCollectionMode('FREE_SCAN');
                  setScannerActiveForFreeMode(true);
                }}
              >
                <Text style={styles.optionBtnText}>SCAN</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* CATEGORIES LIST */}
          {collectionMode === 'CATEGORY_LIST' && (
            <View style={styles.container}>
              <View style={styles.titleCard}>
                <Text style={styles.titleCardText}>DIVISÕES ({categories.length})</Text>
              </View>
              <FlatList
                data={categories}
                keyExtractor={(item) => item}
                renderItem={({ item }) => {
                  const total = articles.filter((a) => a.descricaoDivisao === item).length;
                  const collected = articles.filter((a) => a.descricaoDivisao === item && a.recolhido).length;
                  return (
                    <TouchableOpacity
                      style={styles.categoryCard}
                      onPress={() => {
                        triggerHaptic();
                        setSelectedCategory(item);
                        setFilteredArticles(articles.filter((a) => a.descricaoDivisao === item));
                        setCollectionMode('CATEGORY_PRODUCTS');
                      }}
                      activeOpacity={0.7}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.categoryTitle}>{item.toUpperCase()}</Text>
                        <Text style={styles.categorySub}>
                          Recolhidos: {collected} / {total}
                        </Text>
                      </View>
                      <MaterialIcons name="chevron-right" size={24} color="#4A7C2F" />
                    </TouchableOpacity>
                  );
                }}
                contentContainerStyle={{ paddingBottom: 30 }}
              />
            </View>
          )}

          {/* CATEGORY PRODUCTS LIST */}
          {collectionMode === 'CATEGORY_PRODUCTS' && (
            <View style={styles.container}>
              <View style={styles.titleCard}>
                <Text style={styles.titleCardText} numberOfLines={1}>
                  {selectedCategory.toUpperCase()}
                </Text>
              </View>
              <FlatList
                data={filteredArticles}
                keyExtractor={(item) => String(item.id)}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.productCard}
                    onPress={() => openForm(item, 'CATEGORY_PRODUCTS')}
                    activeOpacity={0.7}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.productTitle}>{item.descricaoSubCategoria}</Text>
                      <Text style={styles.productSub}>EAN: {item.ean || 'Pendente'}</Text>
                    </View>
                    <View style={styles.productAction}>
                      {item.recolhido ? (
                        <MaterialIcons name="check-circle" size={24} color="#4A7C2F" />
                      ) : (
                        <MaterialIcons name="radio-button-unchecked" size={24} color="#AAAAAA" />
                      )}
                    </View>
                  </TouchableOpacity>
                )}
                contentContainerStyle={{ paddingBottom: 30 }}
              />
            </View>
          )}

          {/* FULL PRODUCTS LIST */}
          {collectionMode === 'PRODUCT_LIST' && (
            <View style={styles.container}>
              <View style={styles.titleCard}>
                <Text style={styles.titleCardText}>LISTA COMPLETA</Text>
              </View>

              {/* Inline Search Bar */}
              <View style={styles.searchBar}>
                <MaterialIcons name="search" size={22} color="#4A7C2F" style={{ marginRight: 8 }} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Pesquisar produto"
                  placeholderTextColor="#999"
                  value={searchText}
                  onChangeText={setSearchText}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>

              <FlatList
                data={articles.filter((a) =>
                  a.descricaoSubCategoria.toLowerCase().includes(searchText.toLowerCase())
                )}
                keyExtractor={(item) => String(item.id)}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.productCard}
                    onPress={() => openForm(item, 'PRODUCT_LIST')}
                    activeOpacity={0.7}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.productTitle}>{item.descricaoSubCategoria}</Text>
                      <Text style={styles.productSub}>
                        {item.descricaoDivisao} | EAN: {item.ean || 'Pendente'}
                      </Text>
                    </View>
                    <View style={styles.productAction}>
                      {item.recolhido ? (
                        <MaterialIcons name="check-circle" size={24} color="#4A7C2F" />
                      ) : (
                        <MaterialIcons name="radio-button-unchecked" size={24} color="#AAAAAA" />
                      )}
                    </View>
                  </TouchableOpacity>
                )}
                contentContainerStyle={{ paddingBottom: 30 }}
              />
            </View>
          )}

          {/* FREE SCAN CAMERA MODE */}
          {collectionMode === 'FREE_SCAN' && (
            <View style={styles.cameraContainer}>
              {!permission?.granted ? (
                renderCameraPermissionView(() => {
                  setScannerActiveForFreeMode(true);
                })
              ) : (
                <View style={styles.flex}>
                  {scannerActiveForFreeMode && (
                    <CameraView
                      style={StyleSheet.absoluteFillObject}
                      barcodeScannerSettings={{
                        barcodeTypes: ['ean13', 'ean8', 'code128', 'code39', 'upc_a', 'upc_e'],
                      }}
                      onBarcodeScanned={handleFreeModeBarcodeScanned}
                    />
                  )}
                  {/* Scanner overlay */}
                  <View style={styles.scannerOverlay}>
                    <View style={styles.scannerFrame} />
                    <Text style={styles.scannerHint}>
                      Aponte a câmara para o código de barras (EAN) do produto
                    </Text>
                    <TouchableOpacity
                      style={styles.manualBtn}
                      onPress={() => {
                        triggerHaptic();
                        setCollectionMode('PRODUCT_LIST');
                        setScannerActiveForFreeMode(false);
                      }}
                    >
                      <Text style={styles.manualBtnText}>DIGITAR MANUALMENTE</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          )}

          {/* SCAN/VERIFICATION DETAIL FORM (Screen 3 & 4) */}
          {collectionMode === 'SCAN_FORM' && activeArticle && (
            <KeyboardAvoidingView
              style={styles.flex}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
              <ScrollView contentContainerStyle={styles.formContainer}>
                {/* Product Title Card */}
                <View style={styles.productCardDetail}>
                  <Text style={styles.productCardCategory}>
                    {activeArticle.descricaoDivisao.toUpperCase()}
                  </Text>
                  <Text style={styles.productCardName}>
                    {activeArticle.descricaoSubCategoria}
                  </Text>
                </View>

                {/* Form fields */}
                <View style={styles.formSection}>
                  {/* EAN field */}
                  <Text style={styles.label}>DIGITE O CÓDIGO EAN</Text>
                  <View style={styles.eanRow}>
                    <TextInput
                      style={styles.input}
                      placeholder="Digite o código EAN"
                      placeholderTextColor="#999"
                      value={ean}
                      onChangeText={setEan}
                      keyboardType="numeric"
                    />
                    <TouchableOpacity
                      style={styles.scanFieldBtn}
                      onPress={async () => {
                        triggerHaptic();
                        if (!permission || !permission.granted) {
                          const status = await requestPermission();
                          if (!status.granted) return;
                        }
                        setScannedForField(true);
                        setCameraActive(true);
                      }}
                    >
                      <MaterialIcons name="qr-code-scanner" size={24} color="#FFFFFF" />
                    </TouchableOpacity>
                  </View>

                  {/* PREÇO PRATELEIRA */}
                  <Text style={styles.label}>PREÇO PRATELEIRA</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Insira o preço regular"
                    placeholderTextColor="#999"
                    value={precoRegular}
                    onChangeText={setPrecoRegular}
                    keyboardType="numeric"
                  />

                  {/* EM PROMOÇÃO? */}
                  <TouchableOpacity
                    style={styles.promoCheckboxRow}
                    onPress={() => {
                      triggerHaptic();
                      setTemPromocao(!temPromocao);
                    }}
                    activeOpacity={0.8}
                  >
                    <View style={styles.checkbox}>
                      {temPromocao && <MaterialIcons name="check" size={20} color="#4A7C2F" />}
                    </View>
                    <Text style={styles.checkboxLabel}>EM PROMOÇÃO?</Text>
                  </TouchableOpacity>

                  {/* PROMOTION FIELDS (Conditional) */}
                  {temPromocao && (
                    <View style={styles.promoSubSection}>
                      <Text style={styles.label}>PREÇO PROMOÇÃO</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="Insira o preço promocional"
                        placeholderTextColor="#999"
                        value={precoPromocao}
                        onChangeText={setPrecoPromocao}
                        keyboardType="numeric"
                      />

                      <Text style={styles.label}>TIPO DE PROMOÇÃO</Text>
                      <TouchableOpacity
                        style={styles.dropdownTrigger}
                        onPress={() => setPromoTypeModalVisible(true)}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.dropdownTriggerText, !tipoPromocao && { color: '#999' }]}>
                          {tipoPromocao || 'Selecione o tipo de promoção'}
                        </Text>
                        <MaterialIcons name="arrow-drop-down" size={24} color="#4A7C2F" />
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* TIPO DE MARCA */}
                  <Text style={styles.label}>TIPO DE MARCA</Text>
                  <TouchableOpacity
                    style={styles.dropdownTrigger}
                    onPress={() => setBrandTypeModalVisible(true)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.dropdownTriggerText, !tipoMarca && { color: '#999' }]}>
                      {tipoMarca || 'Insira Tipo de Marca'}
                    </Text>
                    <MaterialIcons name="arrow-drop-down" size={24} color="#4A7C2F" />
                  </TouchableOpacity>

                  {/* CONTEÚDO LÍQUIDO */}
                  <Text style={styles.label}>CONTEÚDO LÍQUIDO</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Insira Conteudo Liquido"
                    placeholderTextColor="#999"
                    value={conteudoLiquido}
                    onChangeText={setConteudoLiquido}
                  />

                  {/* UMV */}
                  <Text style={styles.label}>UMV</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Insira UMV"
                    placeholderTextColor="#999"
                    value={umv}
                    onChangeText={setUmv}
                  />

                  {/* OBSERVAÇÕES */}
                  <Text style={styles.label}>OBSERVAÇÕES</Text>
                  <TextInput
                    style={[styles.input, styles.multilineInput]}
                    placeholder="Observações adicionais"
                    placeholderTextColor="#999"
                    value={observacoes}
                    onChangeText={setObservacoes}
                    multiline
                    numberOfLines={3}
                  />

                  {/* Guardar button */}
                  <TouchableOpacity style={styles.saveBtn} onPress={saveForm} activeOpacity={0.8}>
                    <Text style={styles.saveBtnText}>GUARDAR</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </KeyboardAvoidingView>
          )}
        </View>
      )}

      {/* CAMERA SCANNER MODAL FOR EAN FIELD */}
      <Modal visible={cameraActive} animationType="slide" onRequestClose={() => setCameraActive(false)}>
        <SafeAreaView style={styles.modalCameraContainer}>
          {!permission?.granted ? (
            renderCameraPermissionView(() => {})
          ) : (
            <View style={styles.flex}>
              <View style={styles.modalCameraHeader}>
                <Text style={styles.modalCameraTitle}>Digitalizar EAN</Text>
                <TouchableOpacity onPress={() => setCameraActive(false)} style={styles.modalCameraClose}>
                  <MaterialIcons name="close" size={28} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
              {cameraActive && (
                <CameraView
                  style={styles.modalCameraView}
                  barcodeScannerSettings={{
                    barcodeTypes: ['ean13', 'ean8', 'code128', 'code39', 'upc_a', 'upc_e'],
                  }}
                  onBarcodeScanned={handleInlineBarcodeScanned}
                />
              )}
              <View style={styles.modalCameraFooter}>
                <Text style={styles.modalCameraHint}>
                  Aponte para o código de barras para ler o EAN automaticamente.
                </Text>
              </View>
            </View>
          )}
        </SafeAreaView>
      </Modal>

      {/* PROMO TYPE SELECTOR MODAL */}
      <Modal
        visible={promoTypeModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPromoTypeModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setPromoTypeModalVisible(false)}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalCardTitle}>Tipo de Promoção</Text>
            {PROMO_TYPES.map((type) => (
              <TouchableOpacity
                key={type}
                style={styles.modalItem}
                onPress={() => {
                  triggerHaptic();
                  setTipoPromocao(type);
                  setPromoTypeModalVisible(false);
                }}
              >
                <Text style={styles.modalItemText}>{type}</Text>
                {tipoPromocao === type && <MaterialIcons name="check" size={20} color="#4A7C2F" />}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* BRAND TYPE SELECTOR MODAL */}
      <Modal
        visible={brandTypeModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setBrandTypeModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setBrandTypeModalVisible(false)}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalCardTitle}>Tipo de Marca</Text>
            {BRAND_TYPES.map((type) => (
              <TouchableOpacity
                key={type}
                style={styles.modalItem}
                onPress={() => {
                  triggerHaptic();
                  setTipoMarca(type);
                  setBrandTypeModalVisible(false);
                }}
              >
                <Text style={styles.modalItemText}>{type}</Text>
                {tipoMarca === type && <MaterialIcons name="check" size={20} color="#4A7C2F" />}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FAFAFA' },
  flex: { flex: 1 },
  container: { flex: 1, padding: 16 },
  header: {
    backgroundColor: '#4A7C2F',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  menuBtn: { padding: 4 },
  headerTitle: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 22,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
    fontWeight: '600',
    marginLeft: 12,
  },
  profileIndicatorBtn: { padding: 4 },
  infoStrip: {
    backgroundColor: '#2D5A1B',
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  infoStripText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  titleCard: {
    backgroundColor: '#1C3A0F',
    borderRadius: 8,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 3,
  },
  titleCardText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
    letterSpacing: 1.5,
    textAlign: 'center',
    paddingHorizontal: 10,
  },
  optionBtn: {
    backgroundColor: '#8BC34A',
    borderRadius: 8,
    paddingVertical: 20,
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  optionBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 18,
    letterSpacing: 2,
  },
  categoryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 18,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  categoryTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#4A4A4A',
    marginBottom: 4,
  },
  categorySub: {
    fontSize: 13,
    color: '#888888',
  },
  productCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  productTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333333',
    marginBottom: 4,
  },
  productSub: {
    fontSize: 12,
    color: '#777777',
  },
  productAction: {
    marginLeft: 10,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CCCCCC',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
    marginBottom: 16,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: '#333',
  },
  setupWarning: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  setupWarningTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#4A4A4A',
    marginTop: 20,
    marginBottom: 8,
  },
  setupWarningDesc: {
    fontSize: 15,
    color: '#888888',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 32,
  },
  setupBtn: {
    backgroundColor: '#4A7C2F',
    borderRadius: 8,
    paddingVertical: 16,
    paddingHorizontal: 28,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  setupBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
    letterSpacing: 1,
  },
  cameraContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  permissionView: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    backgroundColor: '#FFFFFF',
  },
  permissionText: {
    fontSize: 16,
    color: '#666666',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 28,
  },
  permissionBtn: {
    backgroundColor: '#4A7C2F',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  permissionBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
  scannerOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  scannerFrame: {
    width: 260,
    height: 260,
    borderWidth: 3,
    borderColor: '#8BC34A',
    backgroundColor: 'transparent',
    borderRadius: 12,
  },
  scannerHint: {
    color: '#FFFFFF',
    marginTop: 24,
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    paddingHorizontal: 30,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
  },
  manualBtn: {
    marginTop: 40,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  manualBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  formContainer: {
    padding: 16,
    paddingBottom: 50,
  },
  productCardDetail: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 20,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  productCardCategory: {
    fontSize: 13,
    fontWeight: '700',
    color: '#888888',
    marginBottom: 4,
    letterSpacing: 0.5,
  },
  productCardName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#333333',
    lineHeight: 26,
  },
  formSection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  label: {
    color: '#4A4A4A',
    fontWeight: '700',
    fontSize: 13,
    letterSpacing: 0.5,
    marginTop: 14,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#CCCCCC',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
    fontSize: 15,
    color: '#333',
  },
  multilineInput: {
    height: 70,
    textAlignVertical: 'top',
  },
  eanRow: {
    flexDirection: 'row',
    gap: 10,
  },
  scanFieldBtn: {
    backgroundColor: '#8BC34A',
    width: 48,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  promoCheckboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 18,
    marginBottom: 10,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderWidth: 1.5,
    borderColor: '#4A7C2F',
    borderRadius: 4,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  checkboxLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#333',
  },
  promoSubSection: {
    backgroundColor: '#F9FAF8',
    borderWidth: 1,
    borderColor: '#E8EBE6',
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CCCCCC',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
  },
  dropdownTriggerText: {
    fontSize: 15,
    color: '#333',
  },
  saveBtn: {
    backgroundColor: '#8BC34A',
    borderRadius: 8,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 28,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: 2,
  },
  modalCameraContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  modalCameraHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: '#111',
  },
  modalCameraTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  modalCameraClose: {
    padding: 4,
  },
  modalCameraView: {
    flex: 1,
  },
  modalCameraFooter: {
    padding: 20,
    backgroundColor: '#111',
    alignItems: 'center',
  },
  modalCameraHint: {
    color: '#AAA',
    textAlign: 'center',
    fontSize: 14,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    width: '80%',
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  modalCardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333',
    marginBottom: 16,
    textAlign: 'center',
  },
  modalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
  },
  modalItemText: {
    fontSize: 15,
    color: '#4A4A4A',
  },
});
