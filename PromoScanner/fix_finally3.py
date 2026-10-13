with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "r", encoding="utf-8") as f:
    text = f.read()

import re

# Find the block I mistakenly added and remove it.
bad_block = """      const regPrice = rawReg ? parseFloat(rawReg.replace(",", ".")) : 0;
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
      }"""

if bad_block in text:
    text = text.replace(bad_block, "")
    with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "w", encoding="utf-8") as f:
        f.write(text)
    print("Fixed.")
else:
    print("Block not found!")
