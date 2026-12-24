

import { useState, useRef, useEffect } from "react";
import {
  TextInput,
  ScrollView,
  Alert,
  Platform,
  Keyboard,
  findNodeHandle,
} from "react-native";
export type ActivePriceField = "prateleira" | "promocao" | "conteudoLiquido" | "ean" | null;

export function useFormScan() {
  const scrollRef = useRef<ScrollView>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const observacoesFocusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRetryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [codigoEan, setcodigoEan] = useState("");

  const [precoPrateleira, setPrecoPrateleira] = useState("");
  const [precoPromocao, setPrecoPromocao] = useState("");

  const [nomeProduto, setNomeProduto] = useState("");
  const [tipoMarca, setTipoMarca] = useState("");
  const [conteudoLiquido, setConteudoLiquido] = useState("");
  const [umv, setUmv] = useState("");
  const [pack, setPack] = useState("UN");
  const [observacoes, setObservacoes] = useState("");
  const [pesoVariavel, setPesoVariavel] = useState(false);

  const [activePriceField, _setActivePriceField] =
    useState<ActivePriceField>(null);

  const setActivePriceField = (field: ActivePriceField) => {
    if (field !== null) {
      Keyboard.dismiss();
    }
    _setActivePriceField(field);
  };

  const promocaoRef = useRef<TextInput>(null);
  const tipoMarcaRef = useRef<TextInput>(null);
  const conteudoLiquidoRef = useRef<TextInput>(null);
  const umvRef = useRef<TextInput>(null);
  const observacoesRef = useRef<TextInput>(null);

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

    const showSub = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(event.endCoordinates?.height ?? 0);
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
      if (observacoesFocusTimeoutRef.current) {
        clearTimeout(observacoesFocusTimeoutRef.current);
      }
      if (scrollRetryTimeoutRef.current) {
        clearTimeout(scrollRetryTimeoutRef.current);
      }
    };
  }, []);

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
  };

  const handlePriceKeyPress = (
    key: string,
    hasPromotion: boolean = false,
  ) => {
    if (!activePriceField) return;

    let setValue: React.Dispatch<React.SetStateAction<string>>;
    let current = "";

    if (activePriceField === "prateleira") {
      setValue = setPrecoPrateleira;
      current = precoPrateleira;
    } else if (activePriceField === "promocao") {
      setValue = setPrecoPromocao;
      current = precoPromocao;
    } else if (activePriceField === "conteudoLiquido") {
      setValue = setConteudoLiquido;
      current = conteudoLiquido;
    } else if (activePriceField === "ean") {
      setValue = setcodigoEan;
      current = codigoEan;
    } else {
      return;
    }

    if (key === "enter") {
      const shelf = parseFloat(precoPrateleira.replace(",", "."));
      const promo = parseFloat(precoPromocao.replace(",", "."));

      if (activePriceField === "prateleira") {
        setActivePriceField("promocao");
        scrollToPromocao();
        return;
      }

      if (activePriceField === "promocao") {
        if (!isNaN(promo) && promo > 0.01) {
          if (!isNaN(shelf) && shelf > 0.01 && promo >= shelf) {
            showPriceError("O preço promocional deve ser inferior ao preço normal.");
            return;
          }
        }
        setActivePriceField(null);
        return;
      }

      if (activePriceField === "conteudoLiquido") {
        setActivePriceField(null);
        return;
      }

      if (activePriceField === "ean") {
        setActivePriceField(null);
        return;
      }

      setActivePriceField(null);
      return;
    }

    if (key === "LIMPAR" || key === "clear") {
      setValue("");
      return;
    }

    if (key === "⌫") {
      setValue((v) => v.slice(0, -1));
      return;
    }

    if (activePriceField === "ean") {
      if (/^\d$/.test(key)) {
        setValue((v) => v + key);
      }
      return;
    }

    const isPriceField =
      activePriceField === "prateleira" || activePriceField === "promocao";

    if (isPriceField) {
      if (/^\d$/.test(key)) {
        setValue((v) => {
          const sepIndex = Math.max(v.indexOf("."), v.indexOf(","));
          if (sepIndex !== -1 && v.slice(sepIndex + 1).length >= 2) {
            return v;
          }
          return v + key;
        });
      }

      if (key === "." || key === ",") {
        setValue((v) => {
          if (v.includes(".") || v.includes(",")) return v;
          return v + ".";
        });
      }

      return;
    }

    if (activePriceField === "conteudoLiquido") {
      if (/^\d$/.test(key)) {
        setValue((v) => v + key);
      }

      if (key === "." || key === ",") {
        setValue((v) => {
          if (v.includes(".") || v.includes(",")) return v;
          return v + ".";
        });
      }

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
    if (scrollRetryTimeoutRef.current) {
      clearTimeout(scrollRetryTimeoutRef.current);
    }

    const scrollTargetToKeyboard = () => {
      if (!ref?.current || !scrollRef.current) return;

      const nodeHandle = findNodeHandle(ref.current);
      if (!nodeHandle) return;

      const baseOffset = Platform.OS === "ios" ? 220 : 190;
      const keyboardAwareExtra = keyboardHeight > 0
        ? Math.min(140, Math.round(keyboardHeight * 0.35))
        : 0;

      (scrollRef.current as any).scrollResponderScrollNativeHandleToKeyboard(
        nodeHandle,
        baseOffset + keyboardAwareExtra,
        true,
      );
    };

    requestAnimationFrame(scrollTargetToKeyboard);

    // Optional single retry only while keyboard height is still settling.
    if (keyboardHeight === 0) {
      scrollRetryTimeoutRef.current = setTimeout(
        scrollTargetToKeyboard,
        Platform.OS === "ios" ? 260 : 200,
      );
    }
  };

  const scrollToPromocao = () => {
    const primaryY = Platform.OS === "ios" ? 340 : 440;
    const settleY = Platform.OS === "ios" ? 370 : 370;

    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({
        y: Math.max(0, primaryY),
        animated: true,
      });
    });

    // Extra correction pass after transition from shelf -> promo on Enter.
    setTimeout(() => {
      scrollRef.current?.scrollTo({
        y: Math.max(0, settleY),
        animated: true,
      });
    }, Platform.OS === "ios" ? 170 : 140);
  };

  const scrollToPrecoPrateleira = () => {
    const primaryY = Platform.OS === "ios" ? 260 : 270;
    const settleY = Platform.OS === "ios" ? 290 : 290;

    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({
        y: Math.max(0, primaryY),
        animated: true,
      });
    });

    // A second pass helps after the bottom modal keyboard finishes opening.
    setTimeout(() => {
      scrollRef.current?.scrollTo({
        y: Math.max(0, settleY),
        animated: true,
      });
    }, Platform.OS === "ios" ? 170 : 140);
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
    keyboardHeight,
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

    pack,
    setPack,

    observacoes,
    setObservacoes,
    pesoVariavel,
    setPesoVariavel,
    activePriceField,
    setActivePriceField,
    handlePriceKeyPress,
    formatPriceValue,
    focusAndScroll,
    scrollToPrecoPrateleira,
    scrollToPromocao,
    scrollToConteudoLiquido,
  };
}
