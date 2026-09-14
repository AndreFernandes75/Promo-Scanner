import { useState, useRef, useEffect } from "react";
import { TextInput, ScrollView } from "react-native";

export type ActivePriceField = "prateleira" | "promocao" | null;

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

  const [focusTipoMarcaAfterClose, setFocusTipoMarcaAfterClose] =
    useState(false);

  const promocaoRef = useRef<TextInput>(null);
  const tipoMarcaRef = useRef<TextInput>(null);
  const conteudoLiquidoRef = useRef<TextInput>(null);
  const umvRef = useRef<TextInput>(null);
  const observacoesRef = useRef<TextInput>(null);

  const handlePriceKeyPress = (key: string) => {
    if (!activePriceField) return;

    const setValue =
      activePriceField === "prateleira" ? setPrecoPrateleira : setPrecoPromocao;

    const current =
      activePriceField === "prateleira" ? precoPrateleira : precoPromocao;

    if (key === "enter") {
      setActivePriceField(null);
      setFocusTipoMarcaAfterClose(true);
      return;
    }

    if (key === "⌫") {
      setValue((v) => v.slice(0, -1));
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
      const node = promocaoRef.current;

      if (!node) return;

      node.measureInWindow((_x: number, y: number) => {
        scrollRef.current?.scrollTo({
          y: Math.max(0, 200),
          animated: true,
        });
      });
    });
  };

  useEffect(() => {
    if (!activePriceField && focusTipoMarcaAfterClose) {
      const t = setTimeout(() => {
        tipoMarcaRef.current?.focus();
        setFocusTipoMarcaAfterClose(false);
      }, 100);

      return () => clearTimeout(t);
    }
  }, [activePriceField, focusTipoMarcaAfterClose]);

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
    precoPromocao,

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
    focusAndScroll,
    scrollToPromocao,
  };
}
