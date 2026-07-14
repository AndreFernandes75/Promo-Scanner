import { API_BASE_URL_LOCAL } from "@/lib/config/config";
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
import AsyncStorage from '@react-native-async-storage/async-storage';

const API_BASE = API_BASE_URL_LOCAL;

export default function StoreSelectScreen() {
  const router = useRouter();
  const [stores, setStores] = useState<string[]>([]);
  const [filteredStores, setFilteredStores] = useState<string[]>([]);
  const [searchText, setSearchText] = useState('');
  const [loading, setLoading] = useState(true);
  const [semana, setSemana] = useState('');
  const [insignia, setInsignia] = useState('');

  useEffect(() => {
    loadSettingsAndFetchStores();
  }, []);

  const loadSettingsAndFetchStores = async () => {
    try {
      const selectedWeek = await AsyncStorage.getItem('selected_semana');
      const selectedInsignia = await AsyncStorage.getItem('selected_insignia');
      if (selectedWeek && selectedInsignia) {
        setSemana(selectedWeek);
        setInsignia(selectedInsignia);
        fetchStores(selectedWeek, selectedInsignia);
      } else {
        router.replace('/week-select' as any);
      }
    } catch (err) {
      console.log('Error loading settings:', err);
      setLoading(false);
    }
  };

  const fetchStores = async (week: string, chosenInsignia: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/cabaz/lojas-insignias?semana=${week}`);
      if (res.ok) {
        const data = await res.json(); // Array of { insignia: string, loja: string }
        // Filter by the chosen insignia and extract unique store names
        const filtered = data
          .filter((item: any) => item.insignia.toLowerCase() === chosenInsignia.toLowerCase())
          .map((item: any) => item.loja);

        const uniqueStores = (
          Array.from(new Set(filtered)) as string[]
        ).sort((a, b) =>
          a.localeCompare(b, "pt", { sensitivity: "base" })
        );
        setStores(uniqueStores);
        setFilteredStores(uniqueStores);
      } else {
        // Mock fallback
        const mock = ['COLOMBO', 'OVAR', 'SANTARÉM', 'LOURESSHOPPING'];
        setStores(mock);
        setFilteredStores(mock);
      }
    } catch {
      const mock = ['COLOMBO', 'OVAR', 'SANTARÉM', 'LOURESSHOPPING'];
      setStores(mock);
      setFilteredStores(mock);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (text: string) => {
    setSearchText(text);
    if (!text.trim()) {
      setFilteredStores(stores);
    } else {
      const filtered = stores.filter((s) => s.toLowerCase().includes(text.toLowerCase()));
      setFilteredStores(filtered);
    }
  };

  const handleSelectStore = async (store: string) => {
    try {
      await AsyncStorage.setItem('selected_store', store);
      // Navigate to tabs main screen
      router.replace('/(tabs)');
    } catch (err) {
      console.log('Error saving store:', err);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#4A7C2F" />

      {/* Header Bar */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.menuBtn} onPress={() => router.back()}>
          <MaterialIcons name="arrow-back" size={26} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Promo Scanner</Text>
        <View style={styles.headerSpacer} />
      </View>

      {/* Info strip */}
      <View style={styles.infoStrip}>
        <Text style={styles.infoStripText}>
          Semana: <Text style={styles.boldText}>{semana}</Text>  |  Insígnia: <Text style={styles.boldText}>{insignia}</Text>
        </Text>
      </View>

      <View style={styles.content}>
        {/* Title Card (Dark Green) */}
        <View style={styles.titleCard}>
          <Text style={styles.titleCardText}>SELECIONE A LOJA</Text>
        </View>

        {/* Search & Filter Bar */}
        <View style={styles.searchContainer}>
          <View style={styles.searchBar}>
            <MaterialIcons name="search" size={22} color="#4A7C2F" style={styles.searchIcon} />
            <TextInput
              style={styles.searchInput}
              placeholder="Procure o local"
              placeholderTextColor="#999"
              value={searchText}
              onChangeText={handleSearch}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <TouchableOpacity style={styles.filterBtn} activeOpacity={0.7}>
            <MaterialIcons name="filter-list" size={24} color="#4A7C2F" />
          </TouchableOpacity>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color="#4A7C2F" style={styles.loader} />
        ) : (
          <FlatList
            data={filteredStores}
            keyExtractor={(item) => item}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.storeCard}
                onPress={() => handleSelectStore(item)}
                activeOpacity={0.7}
              >
                <View style={styles.pinCircle}>
                  <MaterialIcons name="place" size={22} color="#4A7C2F" />
                </View>
                <Text style={styles.storeText}>{item.toUpperCase()}</Text>
                <MaterialIcons name="chevron-right" size={24} color="#4A7C2F" />
              </TouchableOpacity>
            )}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <View style={styles.emptyView}>
                <Text style={styles.emptyText}>Nenhuma loja encontrada.</Text>
              </View>
            }
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FAFAFA' },
  header: {
    backgroundColor: '#4A7C2F',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  menuBtn: { padding: 4 },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
    fontWeight: '600',
    marginLeft: 12,
  },
  headerSpacer: { width: 30 },
  infoStrip: {
    backgroundColor: '#2D5A1B',
    paddingVertical: 8,
    alignItems: 'center',
  },
  infoStripText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '500',
  },
  boldText: {
    fontWeight: '700',
    color: '#A2E86B',
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  titleCard: {
    backgroundColor: '#1C3A0F',
    borderRadius: 8,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 3,
  },
  titleCardText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: 1.5,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 12,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#4A7C2F',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
  },
  searchIcon: { marginRight: 8 },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: '#333',
  },
  filterBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 8,
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loader: {
    marginTop: 40,
  },
  listContent: {
    paddingBottom: 30,
  },
  storeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 18,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  pinCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EBF4E8',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  storeText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#666666',
  },
  emptyView: {
    alignItems: 'center',
    marginTop: 40,
  },
  emptyText: {
    fontSize: 15,
    color: '#888',
  },
});
