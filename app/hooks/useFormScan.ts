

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
    let currentValue;

    if (activePriceField === "prateleira") {
      setValue = setPrecoPrateleira;
      currentValue = precoPrateleira;
    } else if (activePriceField === "promocao") {
      setValue = setPrecoPromocao;
      currentValue = precoPromocao;
    } else {
      setValue = setConteudoLiquido;
      currentValue = conteudoLiquido;
    }

    if (key === "enter") {
      // Check if field is empty
      if (!precoPrateleira || !precoPrateleira.trim()) {
        showPriceError("Por favor, insira o preço normal.");
        return;
      }

      const shelf = parseFloat(precoPrateleira.replace(",", "."));

      if (activePriceField === "prateleira") {
        if (isNaN(shelf) || shelf < 0.01) {
          showPriceError("O preço normal deve ser no mínimo 0,01 €.");
          return;
        }

        // Format the price value
        setPrecoPrateleira(formatPriceValue(precoPrateleira));

        if (hasPromotion) {
          setActivePriceField("promocao");
          scrollToPromocao();
        } else {
          focusObservacoesAfterKeyboard();
        }
        return;
      }

      if (activePriceField === "promocao") {
        // Check if field is empty
        if (!precoPromocao || !precoPromocao.trim()) {
          showPriceError("Por favor, insira o preço de promoção.");
          return;
        }

        const promo = parseFloat(precoPromocao.replace(",", "."));

        if (isNaN(promo) || promo < 0.01) {
          showPriceError("O preço de promoção deve ser no mínimo 0,01 €.");
          return;
        }

        // Format the price value
        setPrecoPromocao(formatPriceValue(precoPromocao));

        const shelf = parseFloat(precoPrateleira.replace(",", "."));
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
      setValue((v) => v.slice(0, -1));
      return;
    }

    // For price fields, handle digits and decimal point specially
    if (isPriceField) {
      if (/^\d$/.test(key)) {
        // Append the digit directly
        setValue((v) => v + key);
        return;
      }

      if (key === ".") {
        // Add decimal point only if it doesn't exist
        setValue((v) => {
          if (v.includes(".")) return v;
          return v + key;
        });
        return;
      }
    }

    // For other keys (non-price fields)
    if (key === ".") {
      if (currentValue.includes(".")) return;
      setValue((v) => v + key);
      return;
    }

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
