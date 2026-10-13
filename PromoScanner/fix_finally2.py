with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "r", encoding="utf-8") as f:
    text = f.read()

start = text.find("if (blockReg || blockPromo) {")
end = text.find("if (!bypassHeuristic) {", start)

new_block = """if (blockReg || blockPromo) {
           let msgParts = [];
           if (blockReg) msgParts.push(precoRegNum + '\u20AC (Normal)');
           if (blockPromo) msgParts.push(precoPromoNum + '\u20AC (Promo\u00E7\u00E3o)');
           
           const alertMsg = `Por favor verifique o pre\u00E7o introduzido pois n\u00E3o consta na lista de pre\u00E7os levantados nas ultimas 7 semanas! Confirmas o novo valor de: ${msgParts.join(' e ')}?`;
           if (Platform.OS === "web") {
              if (!window.confirm(alertMsg)) return;
           } else {
              Alert.alert(
                "Aten\u00E7\u00E3o - Pre\u00E7o Suspeito!",
                alertMsg,
                [
                  { text: "Corrigir", style: "cancel" },
                  { text: "Confirmar", onPress: () => handleSubmit(true, forcedReg, forcedPromo) }
                ]
              );
              return;
           }
        }
      }

      const regPrice = rawReg ? parseFloat(rawReg.replace(",", ".")) : 0;
      const parsedPromoPrice = rawPromo ? parseFloat(rawPromo.replace(",", ".")) : 0;

      const isPromoActive = isChecked || (!isNaN(parsedPromoPrice) && parsedPromoPrice > 0.01);
      const promoPrice = isPromoActive ? parsedPromoPrice : 0;

      if (regPrice <= 0 && promoPrice <= 0) {
        const errorMsg = "Pre\u00E7o inv\u00E1lido! Insira o pre\u00E7o de prateleira ou o pre\u00E7o de promo\u00E7\u00E3o.";
        if (Platform.OS === "web") {
          alert(errorMsg);
        } else {
          Alert.alert("Erro", errorMsg);
        }
        return;
      }

      if (regPrice > 0 && regPrice <= 0.01) {
        const errorMsg = "Pre\u00E7o inv\u00E1lido! O pre\u00E7o de prateleira deve ser maior que 0.01 \u20AC.";
        if (Platform.OS === "web") {
          alert(errorMsg);
        } else {
          Alert.alert("Erro", errorMsg);
        }
        return;
      }

      """

text = text[:start] + new_block + text[end:]

with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "w", encoding="utf-8") as f:
    f.write(text)
