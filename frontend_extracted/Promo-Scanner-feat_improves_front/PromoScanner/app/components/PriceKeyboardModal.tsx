import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  Pressable,
  StyleSheet,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

type Props = {
  visible: boolean;
  onClose: () => void;
  onKeyPress: (key: string) => void;
};

export default function PriceKeyboardModal({
  visible,
  onClose,
  onKeyPress,
}: Props) {
  const rows = [
    [
      { key: "1" },
      { key: "2", letters: "ABC" },
      { key: "3", letters: "DEF" },
      { key: "-" },
    ],
    [
      { key: "4", letters: "GHI" },
      { key: "5", letters: "JKL" },
      { key: "6", letters: "MNO" },
      { key: "␣" },
    ],
    [
      { key: "7", letters: "PQRS" },
      { key: "8", letters: "TUV" },
      { key: "9", letters: "WXYZ" },
      { key: "⌫" },
    ],
    [{ key: "*#" }, { key: "0", letters: "+" }, { key: "." }, { key: "enter" }],
  ];

  const renderKey = (item: any) => {
    if (item.key === "enter") {
      return <Ionicons name="enter-outline" size={28} color="white" />;
    }

    return (
      <View style={styles.keyContent}>
        <Text style={styles.keyText}>{item.key}</Text>

        {!!item.letters && (
          <Text style={styles.lettersText}>{item.letters}</Text>
        )}
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
    >
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.container}>
          {rows.map((row, i) => (
            <View key={i} style={styles.row}>
              {row.map((item) => (
                <TouchableOpacity
                  key={item.key}
                  onPress={() => onKeyPress(item.key)}
                  style={styles.key}
                  activeOpacity={0.7}
                >
                  {renderKey(item)}
                </TouchableOpacity>
              ))}
            </View>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },

  container: {
    backgroundColor: "#1f1f1f",
    padding: 10,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },

  row: {
    flexDirection: "row",
    width: "100%",
    justifyContent: "space-between",
    marginBottom: 12,
  },

  key: {
    flex: 1,
    marginHorizontal: 4,
    height: 70,
    borderRadius: 18,
    backgroundColor: "#343434",
    justifyContent: "center",
    alignItems: "center",
  },

  keyText: {
    color: "white",
    fontSize: 22,
    fontWeight: "600",
  },

  subText: {
    color: "#aaa",
    fontSize: 12,
    marginTop: 2,
  },
  keyContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },

  lettersText: {
    color: "#aaa",
    fontSize: 14,
    fontWeight: "500",
  },
});
