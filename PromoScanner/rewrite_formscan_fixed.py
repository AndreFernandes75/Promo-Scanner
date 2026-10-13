import sys

filepath = r"C:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx"

with open(filepath, "r", encoding="utf-8") as f:
    lines = f.readlines()

start_idx = -1
end_idx = -1
for i, line in enumerate(lines):
    if "if (!bypassHeuristic && product.precoMedioHistorico && !naoEncontrado) {" in line:
        start_idx = i
    if start_idx != -1 and i > start_idx:
        # We need to find where the block ends. It's before `if (!bypassHeuristic) {` which is the next block
        if "if (!bypassHeuristic) {" in line:
            # step back until we find the closing brace
            for j in range(i-1, start_idx, -1):
                if "}" in lines[j]:
                    end_idx = j
                    break
            break

if start_idx != -1 and end_idx != -1:
    print(f"Found block from {start_idx} to {end_idx}")
    new_block = """      if (!bypassHeuristic && !naoEncontrado) {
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
      }
"""
    del lines[start_idx:end_idx+1]
    lines.insert(start_idx, new_block)
    
    with open(filepath, "w", encoding="utf-8") as f:
        f.writelines(lines)
else:
    print("Could not find block boundaries.")
