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
  submetido?: boolean;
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
  const isConcluded = Boolean(progress.concluido || (progress.total > 0 && progress.recolhidos >= progress.total));
  const isAllCollected = progress.total > 0 && progress.recolhidos >= progress.total;

  let status = "Em andamento";
  if (isConcluded) {
    status = "Recolha Concluída e Submetida ✓";
  } else if (!enabled) {
    status = "Semana encerrada";
  } else if (isAllCollected) {
    status = "Pronto a submeter (100%) ✓";
  }

  return (
    <TouchableOpacity
      style={[
        styles.card,
        !enabled && styles.disabled,
        isConcluded && styles.cardConcluded,
      ]}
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
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={styles.brand}>{progress.insignia}</Text>
              {isConcluded && (
                <View style={styles.inlineCheckBadge}>
                  <Text style={styles.inlineCheckText}>✓ CONCLUÍDO</Text>
                </View>
              )}
            </View>
            <Text style={styles.store}>{progress.loja}</Text>
            {progress.descricaoCabaz ? (
              <Text style={styles.basket}>{progress.descricaoCabaz}</Text>
            ) : null}
          </View>
          {enabled && <Ionicons name="chevron-forward" size={24} color={isConcluded ? "#2E7D32" : COLORS.primary} />}
        </View>
        <Text style={styles.count}>{progress.recolhidos} de {progress.total} recolhidos</Text>
        <View style={styles.track}>
          <View
            style={[
              styles.fill,
              { width: `${percentage}%` },
              isConcluded && styles.fillCompleted,
            ]}
          />
        </View>
        <Text style={[styles.status, isConcluded && styles.completed]}>
          {status}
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

            {isConcluded ? (
              <View style={styles.completedBadge}>
                <Ionicons name="checkmark-circle" size={16} color="#2E7D32" style={{ marginRight: 6 }} />
                <Text style={styles.completedBadgeText}>Concluído</Text>
              </View>
            ) : (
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
            )}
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
    borderWidth: 1, borderColor: "transparent",
  },
  cardConcluded: {
    borderColor: "#C8E6C9",
    backgroundColor: "#FAFCFA",
  },
  disabled: { opacity: 0.65 },
  logo: { width: 52, height: 52, resizeMode: "contain", marginRight: 14 },
  content: { flex: 1 }, header: { flexDirection: "row", alignItems: "center" },
  titleContainer: { flex: 1 },
  brand: { color: COLORS.primary, fontSize: 17, fontWeight: "bold" },
  inlineCheckBadge: {
    marginLeft: 8,
    backgroundColor: "#E8F5E9",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#A5D6A7",
  },
  inlineCheckText: {
    color: "#2E7D32",
    fontSize: 10,
    fontWeight: "bold",
  },
  store: { color: COLORS.gray, fontSize: 15, fontWeight: "600", marginTop: 2 },
  basket: { color: COLORS.secondary, fontSize: 13, fontWeight: "600", marginTop: 2 },
  count: { color: COLORS.gray, marginTop: 10, marginBottom: 7 },
  track: { height: 8, borderRadius: 4, backgroundColor: "#E4E4E4", overflow: "hidden" },
  fill: { height: "100%", borderRadius: 4, backgroundColor: COLORS.secondary },
  fillCompleted: { backgroundColor: "#2E7D32" },
  status: { marginTop: 7, color: COLORS.primary, fontWeight: "600" },
  completed: { color: "#2E7D32", fontWeight: "bold" },
  actionsContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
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
  completedBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#E8F5E9",
    borderWidth: 1,
    borderColor: "#A5D6A7",
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  completedBadgeText: {
    color: "#2E7D32",
    fontWeight: "bold",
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
