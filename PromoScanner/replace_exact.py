with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "r", encoding="utf-8") as f:
    text = f.read()

import re
# Just force rewrite the whole block!
block_start = text.find('if (blockReg || blockPromo) {')
block_end = text.find('          const regPrice = rawReg')

if block_start != -1 and block_end != -1:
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
"""
    text = text[:block_start] + new_block + "  " + text[block_end:]
    with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "w", encoding="utf-8") as f:
        f.write(text)
    print("Replaced!")
else:
    print("Block not found!")
