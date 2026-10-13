with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "r", encoding="utf-8") as f:
    text = f.read()

old_block = """const rawReg = forcedReg !== null ? forcedReg : (form.precoPrateleira || "");
      const rawPromo = forcedPromo !== null ? forcedPromo : (form.precoPromocao || "");
      if (!bypassHeuristic && product.precoMedioHistorico && !naoEncontrado) {
        const precoPrateleiraNum = parseFloat(rawReg.replace(",", "."));
        const baseline = parseFloat(product.precoMedioHistorico);
        if (!isNaN(precoPrateleiraNum) && !isNaN(baseline)) {
          if (precoPrateleiraNum > baseline * 1.2 || precoPrateleiraNum < baseline * 0.8) {
            if (Platform.OS === "web") {
              if (!window.confirm(`O preço inserido (${precoPrateleiraNum}€) foge mais de 20% da média histórica (${baseline.toFixed(2)}€).\n\nConfirmar?`)) {
                 return;
              }
            } else {
              Alert.alert(
                "Atenção - Preço Suspeito!",
                `O preço normal inserido (${precoPrateleiraNum}€) foge mais de 20% da média histórica (${baseline.toFixed(2)}€).\n\nTem a certeza que o valor está correto?`,
                [
                  { text: "Corrigir", style: "cancel" },
                  { text: "Confirmar", onPress: () => handleSubmit(true, forcedReg, forcedPromo) }
                ]
              );
              return;
            }
          }
        }
      }"""

new_block = """const rawReg = forcedReg !== null ? forcedReg : (form.precoPrateleira || "");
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
           
           const alertMsg = `Por favor verifique o preço introduzido pois nao consta na lista de preços levantados nas ultimas 7 semanas! Confirmas o novo valor de: ${msgParts.join(' e ')}?`;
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

if old_block in text:
    print("Found exact block, replacing...")
    text = text.replace(old_block, new_block)
else:
    print("Exact block NOT found! Searching by parts...")

with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "w", encoding="utf-8") as f:
    f.write(text)
