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

      """

text = text[:start] + new_block + text[end:]

with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "w", encoding="utf-8") as f:
    f.write(text)
