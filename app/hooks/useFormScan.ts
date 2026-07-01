

import { useState, useRef } from "react";
import { TextInput, ScrollView, Alert, Platform } from "react-native";
export type ActivePriceField = "prateleira" | "promocao" | "conteudoLiquido" | null;

export function useFormScan() {
  const scrollRef = useRef<ScrollView>(null);

  const [codigoEan, setcodigoEan] = useState("");

  const [precoPrateleira, setPrecoPrateleira] = useState("");
  const [precoPromocao, setPrecoPromocao] = useState("");

  const [nomeProduto, setNomeProduto] = useState("");
  const [tipoMarca, setTipoMarca] = useState("");
  const [conteudoLiquido, setConteudoLiquido] = useState("");
  const [umv, setUmv] = useState("");
  const [observacoes, setObservacoes] = useState("");

  const [activePriceField, setActivePriceField] =
    useState<ActivePriceField>(null);

  const promocaoRef = useRef<TextInput>(null);
  const tipoMarcaRef = useRef<TextInput>(null);
  const conteudoLiquidoRef = useRef<TextInput>(null);
  const umvRef = useRef<TextInput>(null);
  const observacoesRef = useRef<TextInput>(null);

  const showPriceError = (message: string) => {
    if (Platform.OS === "web") {
      window.alert(message);
    } else {
      Alert.alert("Erro", message);
    }
  };

  const formatPriceValue = (value: string) => {
    if (!value) return "";
    const amount = Number(value.replace(",", "."));
    if (!Number.isFinite(amount)) return "";

    const [integer, decimals] = amount.toFixed(2).split(".");
    const groupedInteger = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return `${groupedInteger},${decimals}`;
  };

  const focusObservacoesAfterKeyboard = () => {
    setActivePriceField(null);
    setTimeout(() => {
      observacoesRef.current?.focus();
      focusAndScroll(observacoesRef);
    }, 150);
  };

  const handlePriceKeyPress = (
    key: string,
    hasPromotion: boolean = false,
  ) => {
    if (!activePriceField) return;

    let setValue;
    let current;

    if (activePriceField === "prateleira") {
      setValue = setPrecoPrateleira;
      current = precoPrateleira;
    } else if (activePriceField === "promocao") {
      setValue = setPrecoPromocao;
      current = precoPromocao;
    } else {
      setValue = setConteudoLiquido;
      current = conteudoLiquido;
    }

    if (key === "enter") {
      const shelf = parseFloat(precoPrateleira.replace(",", "."));
      const promo = parseFloat(precoPromocao.replace(",", "."));

      if (activePriceField === "prateleira") {
        if (isNaN(shelf) || shelf <= 0.01) {
          showPriceError("O preço normal deve ser maior que 0,01 €.");
          return;
        }

        if (hasPromotion) {
          setActivePriceField("promocao");
          scrollToPromocao();
        } else {
          focusObservacoesAfterKeyboard();
        }
        return;
      }

      if (activePriceField === "promocao") {
        if (isNaN(promo) || promo <= 0.01) {
          showPriceError("O preço promocional deve ser maior que 0,01 €.");
          return;
        }

        if (promo >= shelf) {
          showPriceError(
            "O preço promocional deve ser inferior ao preço normal.",
          );
          return;
        }

        focusObservacoesAfterKeyboard();
        return;
      }

      setActivePriceField(null);
      return;
    }

    if (key === "LIMPAR" || key === "clear") {
      setValue("");
      return;
    }

    const isPriceField =
      activePriceField === "prateleira" || activePriceField === "promocao";

    if (key === "⌫") {
      if (isPriceField) {
        const amount = Number(current.replace(",", "."));
        const cents = Number.isFinite(amount)
          ? String(Math.round(amount * 100))
          : "";
        const remaining = cents.slice(0, -1);
        setValue(remaining ? (Number(remaining) / 100).toFixed(2) : "");
      } else {
        setValue((v) => v.slice(0, -1));
      }
      return;
    }

    if (isPriceField && /^\d$/.test(key)) {
      const amount = Number(current.replace(",", "."));
      const currentCents = current && Number.isFinite(amount)
        ? String(Math.round(amount * 100))
        : "";
      const nextCents = `${currentCents}${key}`.replace(/^0+(?=\d)/, "");
      setValue((Number(nextCents || "0") / 100).toFixed(2));
      return;
    }

    if (key === "." && current.includes(".")) return;

    if (key === "space") {
      setValue((v) => v + " ");
      return;
    }

    setValue((v) => v + key);
  };

  const focusAndScroll = (ref: any) => {
    requestAnimationFrame(() => {
      ref?.current?.measureLayout(
        scrollRef.current as any,
        (_x: number, y: number) => {
          scrollRef.current?.scrollTo({
            y: y - 120,
            animated: true,
          });
        },
      );
    });
  };

  const scrollToPromocao = () => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({
        y: Math.max(0, 200),
        animated: true,
      });
    });
  };

  const scrollToConteudoLiquido = () => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({
        y: Math.max(0, 300),
        animated: true,
      });
    });
  };

  return {
    scrollRef,
    tipoMarcaRef,
    conteudoLiquidoRef,
    umvRef,
    observacoesRef,
    promocaoRef,

    codigoEan,
    setcodigoEan,
    nomeProduto,
    setNomeProduto,

    precoPrateleira,
    setPrecoPrateleira,
    precoPromocao,
    setPrecoPromocao,

    tipoMarca,
    setTipoMarca,

    conteudoLiquido,
    setConteudoLiquido,

    umv,
    setUmv,

    observacoes,
    setObservacoes,
    activePriceField,
    setActivePriceField,
    handlePriceKeyPress,
    formatPriceValue,
    focusAndScroll,
    scrollToPromocao,
    scrollToConteudoLiquido,
  };
}
