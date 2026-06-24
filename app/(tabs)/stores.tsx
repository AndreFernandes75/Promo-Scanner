import { getResolvedBaseUrl } from "@/app/config/config";
import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

const API_BASE = getResolvedBaseUrl();

// Pingo Doce stores – will be replaced by API data
const FALLBACK_STORES = [
  { id: '1', name: 'COLOMBO' },
  { id: '2', name: 'OVAR' },
  { id: '3', name: 'SANTARÉM' },
  { id: '4', name: 'LOURESSHOPPING' },
];

interface Store {
  id: string;
  name: string;
}

export default function StoresScreen() {
  const router = useRouter();
  const [stores, setStores] = useState<Store[]>([]);
  const [filtered, setFiltered] = useState<Store[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadStores();
  }, []);

  const loadStores = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/cabaz/lojas`, {
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const data: string[] = await res.json();
        const mapped: Store[] = data.map((name, i) => ({ id: String(i + 1), name: name.toUpperCase() }));
        setStores(mapped);
        setFiltered(mapped);
      } else {
        setStores(FALLBACK_STORES);
        setFiltered(FALLBACK_STORES);
      }
    } catch {
      setStores(FALLBACK_STORES);
      setFiltered(FALLBACK_STORES);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (text: string) => {
    setSearch(text);
    const q = text.toLowerCase();
    setFiltered(stores.filter(s => s.name.toLowerCase().includes(q)));
  };

  const handleSelectStore = (store: Store) => {
    // Navigate to home tab passing store as param
    router.replace({
      pathname: '/(tabs)',
      params: { selectedStore: store.name },
    } as any);
  };

  const renderStore = ({ item }: { item: Store }) => (
    <TouchableOpacity
      id={`store-${item.id}`}
      style={styles.storeCard}
      onPress={() => handleSelectStore(item)}
      activeOpacity={0.7}>
      <MaterialIcons name="location-on" size={22} color="#4A7C2F" style={styles.storeIcon} />
      <Text style={styles.storeName}>{item.name}</Text>
      <MaterialIcons name="chevron-right" size={22} color="#4A7C2F" />
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Green Header */}
      <View style={styles.header}>
        <TouchableOpacity id="stores-menu-btn" onPress={() => {}} style={styles.menuBtn}>
          <MaterialIcons name="menu" size={28} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Promo Scanner</Text>
      </View>

      {/* Title bar */}
      <View style={styles.titleBar}>
        <Text style={styles.titleBarText}>SELECIONE A LOJA</Text>
      </View>

      {/* Search */}
      <View style={styles.searchContainer}>
        <View style={styles.searchBar}>
          <MaterialIcons name="search" size={20} color="#4A7C2F" style={styles.searchIcon} />
          <TextInput
            id="store-search"
            style={styles.searchInput}
            placeholder="Procure o local"
            placeholderTextColor="#999"
            value={search}
            onChangeText={handleSearch}
          />
        </View>
        <TouchableOpacity id="store-filter-btn" style={styles.filterBtn} onPress={() => {}}>
          <MaterialIcons name="tune" size={22} color="#4A7C2F" />
        </TouchableOpacity>
      </View>

      {/* Store list */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4A7C2F" />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={item => item.id}
          renderItem={renderStore}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>Nenhuma loja encontrada</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    backgroundColor: '#4A7C2F',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  menuBtn: { padding: 2 },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
    fontWeight: '600',
  },
  titleBar: {
    backgroundColor: '#2D5A1B',
    paddingVertical: 18,
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 8,
  },
  titleBarText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
    letterSpacing: 2,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginTop: 16,
    gap: 10,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#4A7C2F',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
  },
  searchIcon: { marginRight: 8 },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: '#333',
  },
  filterBtn: {
    borderWidth: 1.5,
    borderColor: '#4A7C2F',
    borderRadius: 8,
    padding: 10,
  },
  listContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 30 },
  storeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 18,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  storeIcon: { marginRight: 14 },
  storeName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: '#555',
    letterSpacing: 0.5,
  },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', marginTop: 40 },
  emptyText: { color: '#999', fontSize: 15 },
});
