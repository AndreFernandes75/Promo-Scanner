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
  numeroCabaz?: string;
  descricaoCabaz?: string;
};

type Props = {
  progress: StoreProgress;
  enabled: boolean;
  onPress: () => void;
  onSubmit?: () => void;
  onDelete?: () => void;
};

export default function StoreProgressCard({ progress, enabled, onPress, onSubmit, onDelete }: Props) {
  const percentage = progress.total > 0
    ? Math.min(100, Math.round((progress.recolhidos / progress.total) * 100))
    : 0;
  const isAllCollected = progress.total > 0 && progress.recolhidos >= progress.total;
  const status = isAllCollected
    ? "Pronto a submeter (100%)"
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
            {progress.descricaoCabaz ? (
              <Text style={styles.basket}>{progress.descricaoCabaz}</Text>
            ) : null}
          </View>
          {enabled && <Ionicons name="chevron-forward" size={24} color={COLORS.primary} />}
        </View>
        <Text style={styles.count}>{progress.recolhidos} de {progress.total} recolhidos</Text>
        <View style={styles.track}><View style={[styles.fill, { width: `${percentage}%` }]} /></View>
        <Text style={[styles.status, isAllCollected && styles.completed]}>
          {status}{isAllCollected ? " ✓" : ""}
        </Text>

        {enabled && (
          <View style={styles.actionsContainer}>
            <TouchableOpacity
              style={styles.deleteButton}
              onPress={(e) => {
                e.stopPropagation();
                onDelete?.();
              }}
            >
              <Ionicons name="trash-outline" size={16} color="#D32F2F" style={{ marginRight: 6 }} />
              <Text style={styles.deleteButtonText}>Eliminar</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.submitButton, isAllCollected && styles.submitButtonReady]}
              onPress={(e) => {
                e.stopPropagation();
                onSubmit?.();
              }}
            >
              <Ionicons name="cloud-upload-outline" size={16} color={COLORS.white} style={{ marginRight: 6 }} />
              <Text style={styles.submitButtonText}>Submeter</Text>
            </TouchableOpacity>
          </View>
        )}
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
  basket: { color: COLORS.secondary, fontSize: 13, fontWeight: "600", marginTop: 2 },
  count: { color: COLORS.gray, marginTop: 10, marginBottom: 7 },
  track: { height: 8, borderRadius: 4, backgroundColor: "#E4E4E4", overflow: "hidden" },
  fill: { height: "100%", borderRadius: 4, backgroundColor: COLORS.secondary },
  status: { marginTop: 7, color: COLORS.primary, fontWeight: "600" },
  completed: { color: "#2E7D32", fontWeight: "bold" },
  actionsContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 14,
  },
  deleteButton: {
    flexDirection: "row",
    alignItems: "center",
    borderColor: "#D32F2F",
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: "transparent",
  },
  deleteButtonText: {
    color: "#D32F2F",
    fontWeight: "600",
    fontSize: 14,
  },
  submitButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.secondary,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  submitButtonReady: {
    backgroundColor: "#2E7D32",
  },
  submitButtonText: {
    color: COLORS.white,
    fontWeight: "600",
    fontSize: 14,
  },
});
