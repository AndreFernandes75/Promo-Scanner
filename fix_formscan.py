import os

file_path = 'PromoScanner/app/(drawer)/formScan.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    text = f.read()

# 1. Update signature
text = text.replace('const handleSubmit = async (bypassHeuristic = false) => {', 'const handleSubmit = async (bypassHeuristic = false, forcedReg = null, forcedPromo = null) => {')

# 2. Update logic
old_block = """    } else {
      const rawReg = form.precoPrateleira || "";
      const rawPromo = form.precoPromocao || "";

      if (!bypassHeuristic) {
        const checkHeuristic = (rawVal: string, valName: string) => {
          if (!rawVal.includes(",") && !rawVal.includes(".")) {
             const num = parseFloat(rawVal);
             if (num >= 20) {
                return { hasError: true, num, rawVal, name: valName };
             }
          }
          return { hasError: false, num: 0, rawVal: "", name: "" };
        };

        const heurReg = checkHeuristic(rawReg, "prateleira");
        const heurPromo = checkHeuristic(rawPromo, "promoção");
        const heur = heurReg.hasError ? heurReg : (heurPromo.hasError ? heurPromo : null);

        if (heur) {
          const correctVal = (heur.num / 100).toFixed(2).replace(".", ",");
          if (Platform.OS !== "web") {
            Alert.alert(
              "Atenção - Preço Elevado!", 
              `Inseriu ${heur.num}€ no preço de ${heur.name}.\\n\\nEsqueceu-se da vírgula e queria dizer ${correctVal}€?`,
              [
                {
                  text: `Corrigir para ${correctVal}€`,
                  onPress: () => {
                     if (heur.name === "prateleira") form.setPrecoPrateleira(correctVal);
                     else form.setPrecoPromocao(correctVal);
                  }
                },
                { 
                  text: `Manter ${heur.num}€`, 
                  style: "cancel",
                  onPress: () => handleSubmit(true) 
                }
              ]
            );
          } else {
            if (window.confirm(`Inseriu ${heur.num}€. Corrigir para ${correctVal}€?`)) {
               if (heur.name === "prateleira") form.setPrecoPrateleira(correctVal);
               else form.setPrecoPromocao(correctVal);
            } else {
               handleSubmit(true);
            }
          }
          return;
        }
      }

      const regPrice = form.precoPrateleira
        ? parseFloat(form.precoPrateleira.replace(",", "."))
        : 0;
      const parsedPromoPrice = form.precoPromocao
        ? parseFloat(form.precoPromocao.replace(",", "."))
        : 0;"""

new_block = """    } else {
      const rawReg = forcedReg !== null ? forcedReg : (form.precoPrateleira || "");
      const rawPromo = forcedPromo !== null ? forcedPromo : (form.precoPromocao || "");

      if (!bypassHeuristic) {
        const checkHeuristic = (rawVal: string, valName: string) => {
          if (!rawVal.includes(",") && !rawVal.includes(".")) {
             const num = parseFloat(rawVal);
             if (num >= 20) {
                return { hasError: true, num, rawVal, name: valName };
             }
          }
          return { hasError: false, num: 0, rawVal: "", name: "" };
        };

        const heurReg = checkHeuristic(rawReg, "prateleira");
        const heurPromo = checkHeuristic(rawPromo, "promoção");
        const heur = heurReg.hasError ? heurReg : (heurPromo.hasError ? heurPromo : null);

        if (heur) {
          const correctVal = (heur.num / 100).toFixed(2).replace(".", ",");
          if (Platform.OS !== "web") {
            Alert.alert(
              "Atenção - Preço Elevado!", 
              `Inseriu ${heur.num}€ no preço de ${heur.name}.\\n\\nEsqueceu-se da vírgula e queria dizer ${correctVal}€?`,
              [
                {
                  text: `Corrigir para ${correctVal}€`,
                  onPress: () => {
                     if (heur.name === "prateleira") {
                         form.setPrecoPrateleira(correctVal);
                         handleSubmit(false, correctVal, forcedPromo);
                     } else {
                         form.setPrecoPromocao(correctVal);
                         handleSubmit(false, forcedReg, correctVal);
                     }
                  }
                },
                { 
                  text: `Manter ${heur.num}€`, 
                  style: "cancel",
                  onPress: () => handleSubmit(true, forcedReg, forcedPromo) 
                }
              ]
            );
          } else {
            if (window.confirm(`Inseriu ${heur.num}€. Corrigir para ${correctVal}€?`)) {
               if (heur.name === "prateleira") {
                   form.setPrecoPrateleira(correctVal);
                   handleSubmit(false, correctVal, forcedPromo);
               } else {
                   form.setPrecoPromocao(correctVal);
                   handleSubmit(false, forcedReg, correctVal);
               }
            } else {
               handleSubmit(true, forcedReg, forcedPromo);
            }
          }
          return;
        }
      }

      const regPrice = rawReg
        ? parseFloat(rawReg.replace(",", "."))
        : 0;
      const parsedPromoPrice = rawPromo
        ? parseFloat(rawPromo.replace(",", "."))
        : 0;"""

text = text.replace(old_block, new_block)

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(text)

print("Injected formScan.tsx fix")
