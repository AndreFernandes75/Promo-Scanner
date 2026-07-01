import React from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "@/styles/styles";
import { getStoreLogo } from "@/utils/storeLogos";

export type StoreProgress = {
  lojaInsigniaId?: number;
  semana: string;
  insignia: string;
  loja: string;
  recolhidos: number;
  total: number;
  concluido: boolean;
  ultimaRecolha?: string | null;
};

type Props = { progress: StoreProgress; enabled: boolean; onPress: () => void };

export default function StoreProgressCard({ progress, enabled, onPress }: Props) {
  const percentage = progress.total > 0
    ? Math.min(100, Math.round((progress.recolhidos / progress.total) * 100))
    : 0;
  const status = progress.concluido
    ? "Concluído"
    : enabled ? "Em andamento" : "Semana encerrada";

  return (
    <TouchableOpacity
      style={[styles.card, !enabled && styles.disabled]}
      disabled={!enabled}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole={enabled ? "button" : undefined}
      accessibilityLabel={`${progress.insignia}, ${progress.loja}, ${progress.recolhidos} de ${progress.total} recolhidos`}
    >
      <Image source={getStoreLogo(progress.insignia)} style={styles.logo} />
      <View style={styles.content}>
        <View style={styles.header}>
          <View style={styles.titleContainer}>
            <Text style={styles.brand}>{progress.insignia}</Text>
            <Text style={styles.store}>{progress.loja}</Text>
          </View>
          {enabled && <Ionicons name="chevron-forward" size={24} color={COLORS.primary} />}
        </View>
        <Text style={styles.count}>{progress.recolhidos} de {progress.total} recolhidos</Text>
        <View style={styles.track}><View style={[styles.fill, { width: `${percentage}%` }]} /></View>
        <Text style={[styles.status, progress.concluido && styles.completed]}>
          {status}{progress.concluido ? " ✓" : ""}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "90%", alignSelf: "center", flexDirection: "row", alignItems: "center",
    marginTop: 14, padding: 16, borderRadius: 16, backgroundColor: COLORS.white,
    elevation: 4, shadowColor: "#000", shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16, shadowRadius: 4,
  },
  disabled: { opacity: 0.65 },
  logo: { width: 52, height: 52, resizeMode: "contain", marginRight: 14 },
  content: { flex: 1 }, header: { flexDirection: "row", alignItems: "center" },
  titleContainer: { flex: 1 },
  brand: { color: COLORS.primary, fontSize: 17, fontWeight: "bold" },
  store: { color: COLORS.gray, fontSize: 15, fontWeight: "600", marginTop: 2 },
  count: { color: COLORS.gray, marginTop: 10, marginBottom: 7 },
  track: { height: 8, borderRadius: 4, backgroundColor: "#E4E4E4", overflow: "hidden" },
  fill: { height: "100%", borderRadius: 4, backgroundColor: COLORS.secondary },
  status: { marginTop: 7, color: COLORS.primary, fontWeight: "600" },
  completed: { color: COLORS.gray },
});
