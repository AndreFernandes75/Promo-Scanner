import { API_BASE_URL_LOCAL } from "@/lib/config/config";
import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  FlatList,
  ImageBackground,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BG = require('../assets/images/login_bg.png');
const API_BASE = API_BASE_URL_LOCAL;

export default function InsigniaSelectScreen() {
  const router = useRouter();
  const [insignias, setInsignias] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [semana, setSemana] = useState('');

  useEffect(() => {
    loadWeekAndFetchInsignias();
  }, []);

  const loadWeekAndFetchInsignias = async () => {
    try {
      const selectedWeek = await AsyncStorage.getItem('selected_semana');
      if (selectedWeek) {
        setSemana(selectedWeek);
        fetchInsignias(selectedWeek);
      } else {
        router.replace('/week-select' as any);
      }
    } catch (err) {
      console.log('Error loading week:', err);
      setLoading(false);
    }
  };

  const fetchInsignias = async (week: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/cabaz/lojas-insignias?semana=${week}`);
      if (res.ok) {
        const data = await res.json();
        // Extract unique insignias (case-insensitive deduplication)
        const map = new Map<string, string>();
        data.forEach((item: any) => {
          if (item.insignia && item.insignia.trim()) {
            const trimmed = item.insignia.trim();
            const key = trimmed.toLowerCase();
            if (!map.has(key)) {
              map.set(key, trimmed);
            }
          }
        });
        const unique = Array.from(map.values()).sort((a, b) => a.localeCompare(b, "pt", { sensitivity: "base" }));
        setInsignias(unique);
      } else {
        setInsignias(['Pingo Doce', 'Continente', 'Lidl', 'ITM']);
      }
    } catch {
      setInsignias(['Pingo Doce', 'Continente', 'Lidl', 'ITM']);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectInsignia = async (insignia: string) => {
    try {
      await AsyncStorage.setItem('selected_insignia', insignia);
      router.push('/store-select' as any);
    } catch (err) {
      console.log('Error saving insignia:', err);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <ImageBackground source={BG} style={styles.bg} resizeMode="cover">
        <View style={styles.overlay}>
          {/* Header Branding */}
          <View style={styles.brandingBlock}>
            <Text style={styles.brandPingo}>pingo doce</Text>
            <Text style={styles.brandPromo}>Promo Scanner</Text>
          </View>

          {/* Info Card indicating chosen week */}
          <View style={styles.infoBadge}>
            <Text style={styles.infoBadgeText}>Semana: {semana}</Text>
          </View>

          {/* Title Bar */}
          <View style={styles.titleBar}>
            <Text style={styles.titleBarText}>SELECIONE A INSÍGNIA</Text>
          </View>

          {loading ? (
            <ActivityIndicator size="large" color="#FFFFFF" style={styles.loader} />
          ) : (
            <FlatList
              data={insignias}
              keyExtractor={(item) => item}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.card}
                  onPress={() => handleSelectInsignia(item)}
                  activeOpacity={0.7}
                >
                  <MaterialIcons name="store" size={24} color="#4A7C2F" style={styles.cardIcon} />
                  <Text style={styles.cardText}>{item}</Text>
                  <MaterialIcons name="chevron-right" size={24} color="#4A7C2F" />
                </TouchableOpacity>
              )}
              contentContainerStyle={styles.listContent}
            />
          )}

          {/* Back button */}
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
          >
            <MaterialIcons name="arrow-back" size={20} color="#FFFFFF" />
            <Text style={styles.backBtnText}>Voltar</Text>
          </TouchableOpacity>
        </View>
      </ImageBackground>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  bg: { flex: 1, width: '100%', height: '100%' },
  overlay: {
    flex: 1,
    paddingHorizontal: 28,
    paddingTop: 60,
    paddingBottom: 30,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  brandingBlock: {
    alignItems: 'center',
    marginBottom: 16,
  },
  brandPingo: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 38,
    fontStyle: 'italic',
    color: '#FFFFFF',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 1, height: 2 },
    textShadowRadius: 4,
  },
  brandPromo: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 22,
    fontStyle: 'italic',
    color: '#FFFFFF',
    marginTop: -6,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 3,
    borderBottomWidth: 2,
    borderBottomColor: '#FFFFFF',
    paddingBottom: 4,
  },
  infoBadge: {
    alignSelf: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 6,
    marginBottom: 20,
  },
  infoBadgeText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  titleBar: {
    backgroundColor: '#2D5A1B',
    borderRadius: 8,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  titleBarText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: 2,
  },
  loader: {
    marginTop: 40,
  },
  listContent: {
    paddingBottom: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 18,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  cardIcon: {
    marginRight: 14,
  },
  cardText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: '#4A4A4A',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    gap: 8,
    alignSelf: 'center',
  },
  backBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
});
