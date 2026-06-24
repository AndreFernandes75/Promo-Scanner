import { getResolvedBaseUrl } from "@/app/config/config";
import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
  Platform,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Haptics from 'expo-haptics';

export default function ExploreScreen() {
  const [latency, setLatency] = useState<number | null>(null);
  const [checking, setChecking] = useState(false);
  const [dbStatus, setDbStatus] = useState<'connected' | 'disconnected' | 'unknown'>('unknown');
  
  const apiBaseUrl = getResolvedBaseUrl();

  useEffect(() => {
    checkConnection();
  }, []);

  const checkConnection = async () => {
    if (checking) return;
    setChecking(true);
    triggerHaptic();
    
    const startTime = Date.now();
    try {
      // Fetch weeks as a ping check
      const res = await fetch(`${apiBaseUrl}/api/cabaz/semanas`, { signal: AbortSignal.timeout(3000) });
      const endTime = Date.now();
      
      if (res.ok) {
        setLatency(endTime - startTime);
        setDbStatus('connected');
      } else {
        setLatency(null);
        setDbStatus('disconnected');
      }
    } catch (err) {
      setLatency(null);
      setDbStatus('disconnected');
    } finally {
      setChecking(false);
    }
  };

  const triggerHaptic = () => {
    if (Platform.OS === 'web') return;
    try {
      Haptics.selectionAsync();
    } catch (e) {
      // Fallback
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <View style={styles.headerBar}>
        <Text style={styles.headerTitle}>Painel de Diagnóstico</Text>
        <Text style={styles.headerSubtitle}>Desempenho & Status de Rede</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Network Status Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Status de Ligação</Text>
          
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Servidor Backend:</Text>
            <Text style={styles.urlText}>{apiBaseUrl}</Text>
          </View>

          <View style={styles.statusRow}>
            <View style={styles.statusIndicator}>
              <View
                style={[
                  styles.statusDot,
                  dbStatus === 'connected'
                    ? styles.dotGreen
                    : dbStatus === 'disconnected'
                    ? styles.dotRed
                    : styles.dotGray,
                ]}
              />
              <Text style={styles.statusText}>
                {dbStatus === 'connected'
                  ? 'Ligado'
                  : dbStatus === 'disconnected'
                  ? 'Desligado / Erro de Ligação'
                  : 'Desconhecido'}
              </Text>
            </View>

            {latency !== null && (
              <View style={styles.latencyBadge}>
                <Text style={styles.latencyText}>{latency} ms</Text>
              </View>
            )}
          </View>

          <TouchableOpacity
            style={styles.refreshButton}
            onPress={checkConnection}
            disabled={checking}
          >
            {checking ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <>
                <MaterialIcons name="sync" size={18} color="#FFF" />
                <Text style={styles.refreshButtonText}>Testar Latência</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* Database performance details */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Otimização de Base de Dados</Text>
          
          <View style={styles.featureItem}>
            <MaterialIcons name="bolt" size={24} color="#FFB300" style={styles.featureIcon} />
            <View style={styles.featureDetails}>
              <Text style={styles.featureTitle}>Indexação Composta</Text>
              <Text style={styles.featureDescription}>
                A tabela `cabaz_semanal` possui índices combinados sobre `(semana, insignia, loja)`, garantindo leituras em menos de 5ms mesmo com 100,000+ linhas.
              </Text>
            </View>
          </View>

          <View style={styles.featureItem}>
            <MaterialIcons name="find-in-page" size={24} color="#29B6F6" style={styles.featureIcon} />
            <View style={styles.featureDetails}>
              <Text style={styles.featureTitle}>Paginação no Servidor</Text>
              <Text style={styles.featureDescription}>
                Os artigos são descarregados em blocos de 50 de forma incremental, mantendo o consumo de memória do dispositivo móvel sob controle.
              </Text>
            </View>
          </View>

          <View style={styles.featureItem}>
            <MaterialIcons name="cloud-upload" size={24} color="#00E676" style={styles.featureIcon} />
            <View style={styles.featureDetails}>
              <Text style={styles.featureTitle}>Envio em Lote (Bulk Sync)</Text>
              <Text style={styles.featureDescription}>
                Permite a recolha e edição offline dos preços. Os dados são enviados para o servidor em um único POST, reduzindo conexões e poupando bateria.
              </Text>
            </View>
          </View>
        </View>

        {/* Application details */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Sobre a Aplicação</Text>
          <Text style={styles.aboutText}>
            Promo Scanner v1.0.0 foi desenvolvida com React Native (Expo) e Spring Boot + PostgreSQL. 
            Projetada para suportar alta carga de artigos e auditoria rápida em campo.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A', // Slate 900
  },
  headerBar: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: '#1E293B',
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFF',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 2,
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 18,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#334155',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#FFF',
    marginBottom: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
    paddingBottom: 8,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  infoLabel: {
    fontSize: 14,
    color: '#94A3B8',
  },
  urlText: {
    fontSize: 13,
    color: '#38BDF8',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 16,
  },
  statusIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 8,
  },
  dotGreen: {
    backgroundColor: '#00E676',
  },
  dotRed: {
    backgroundColor: '#FF5252',
  },
  dotGray: {
    backgroundColor: '#757575',
  },
  statusText: {
    fontSize: 14,
    color: '#FFF',
    fontWeight: '600',
  },
  latencyBadge: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  latencyText: {
    color: '#00E676',
    fontWeight: 'bold',
    fontSize: 12,
  },
  refreshButton: {
    backgroundColor: '#0284C7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    borderRadius: 10,
    gap: 8,
  },
  refreshButtonText: {
    color: '#FFF',
    fontWeight: 'bold',
    fontSize: 14,
  },
  featureItem: {
    flexDirection: 'row',
    marginBottom: 16,
    alignItems: 'flex-start',
  },
  featureIcon: {
    marginRight: 12,
    marginTop: 2,
  },
  featureDetails: {
    flex: 1,
  },
  featureTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#FFF',
  },
  featureDescription: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 4,
    lineHeight: 16,
  },
  aboutText: {
    fontSize: 13,
    color: '#94A3B8',
    lineHeight: 20,
  },
});
