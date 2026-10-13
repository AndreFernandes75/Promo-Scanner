with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "r", encoding="utf-8") as f:
    text = f.read()

import re

# Find the block inside `else {` starting with `const rawReg`
# We want to replace the heuristic block.
pattern = re.compile(r'const rawReg = forcedReg !== null \? forcedReg : \(form\.precoPrateleira \|\| ""\);\s*const rawPromo = forcedPromo !== null \? forcedPromo : \(form\.precoPromocao \|\| ""\);\s*if \(!bypassHeuristic && product\.precoMedioHistorico && !naoEncontrado\) \{.*?\n\s*\}\n\s*\}\n\s*\}', re.DOTALL)

replacement = """const rawReg = forcedReg !== null ? forcedReg : (form.precoPrateleira || "");
      const rawPromo = forcedPromo !== null ? forcedPromo : (form.precoPromocao || "");
      
      if (!bypassHeuristic && !naoEncontrado) {
        let blockReg = false;
        let blockPromo = false;

        const precoRegNum = parseFloat(rawReg.replace(",", "."));
        if (!isNaN(precoRegNum) && product.historicoReg) {
            try {
                const histReg = JSON.parse(product.historicoReg);
                if (histReg.length > 0 && !histReg.includes(precoRegNum)) {
                    blockReg = true;
                }
            } catch(e) {}
        }
        
        const precoPromoNum = parseFloat(rawPromo.replace(",", "."));
        if (form.temPromocao && !isNaN(precoPromoNum) && product.historicoPromo) {
            try {
                const histPromo = JSON.parse(product.historicoPromo);
                if (histPromo.length > 0 && !histPromo.includes(precoPromoNum)) {
                    blockPromo = true;
                }
            } catch(e) {}
        }

        if (blockReg || blockPromo) {
           let msgParts = [];
           if (blockReg) msgParts.push(precoRegNum + '€ (Normal)');
           if (blockPromo) msgParts.push(precoPromoNum + '€ (Promoção)');
           
           const alertMsg = `Por favor verifique o preço introduzido pois não consta na lista de preços levantados nas ultimas 7 semanas! Confirmas o novo valor de: ${msgParts.join(' e ')}?`;
           if (Platform.OS === "web") {
              if (!window.confirm(alertMsg)) return;
           } else {
              Alert.alert(
                "Atenção - Preço Suspeito!",
                alertMsg,
                [
                  { text: "Corrigir", style: "cancel" },
                  { text: "Confirmar", onPress: () => handleSubmit(true, forcedReg, forcedPromo) }
                ]
              );
              return;
           }
        }
      }"""

new_text = pattern.sub(replacement, text)

with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "w", encoding="utf-8") as f:
    f.write(new_text)
