import os
with open('PromoScanner/app/(drawer)/formScan.tsx', 'r', encoding='utf-8') as f:
    text = f.read()

# Replace block A
old_block_A = """                const cleanTargetEan = targetEan.replace(/^0+/, "");
                const prodEan = String(p.ean || "").trim();
                const prodCod = String(p.codigoArtigo || "").trim();
                const cleanProdCod = prodCod.replace(/^0+/, "");
                
                const matches = (prodEan && (prodEan === targetEan || prodEan === cleanTargetEan)) ||
                                (prodCod && (prodCod === targetEan || cleanProdCod === cleanTargetEan));"""

new_block_A = """                const cleanTargetEan = targetEan.replace(/^0+/, "");
                const prodEan = String(p.ean || "").trim();
                const cleanProdEan = prodEan.replace(/^0+/, "");
                const prodCod = String(p.codigoArtigo || "").trim();
                const cleanProdCod = prodCod.replace(/^0+/, "");
                
                const matches = (prodEan && (prodEan === targetEan || cleanProdEan === cleanTargetEan)) ||
                                (prodCod && (prodCod === targetEan || cleanProdCod === cleanTargetEan));"""

text = text.replace(old_block_A, new_block_A)

# Replace block B
old_block_B = """                  const cleanTargetEan = targetEan.replace(/^0+/, "");
                  const prodEan = String(p.ean || "").trim();
                  const prodCod = String(p.codigoArtigo || "").trim();
                  const cleanProdCod = prodCod.replace(/^0+/, "");
                  
                  return (prodEan && (prodEan === targetEan || prodEan === cleanTargetEan)) ||
                         (prodCod && (prodCod === targetEan || cleanProdCod === cleanTargetEan));"""

new_block_B = """                  const cleanTargetEan = targetEan.replace(/^0+/, "");
                  const prodEan = String(p.ean || "").trim();
                  const cleanProdEan = prodEan.replace(/^0+/, "");
                  const prodCod = String(p.codigoArtigo || "").trim();
                  const cleanProdCod = prodCod.replace(/^0+/, "");
                  
                  return (prodEan && (prodEan === targetEan || cleanProdEan === cleanTargetEan)) ||
                         (prodCod && (prodCod === targetEan || cleanProdCod === cleanTargetEan));"""

text = text.replace(old_block_B, new_block_B)

# Replace AutoLookup block
old_block_C = """              const cleanTarget = target.replace(/^0+/, "");
              const prodEan = String(p.ean || "").trim();
              const prodCod = String(p.codigoArtigo || "").trim();
              const cleanProdCod = prodCod.replace(/^0+/, "");
              return (prodEan && (prodEan === target || prodEan === cleanTarget)) ||
                     (prodCod && (prodCod === target || cleanProdCod === cleanTarget));"""

new_block_C = """              const cleanTarget = target.replace(/^0+/, "");
              const prodEan = String(p.ean || "").trim();
              const cleanProdEan = prodEan.replace(/^0+/, "");
              const prodCod = String(p.codigoArtigo || "").trim();
              const cleanProdCod = prodCod.replace(/^0+/, "");
              return (prodEan && (prodEan === target || cleanProdEan === cleanTarget)) ||
                     (prodCod && (prodCod === target || cleanProdCod === cleanTarget));"""
text = text.replace(old_block_C, new_block_C)

with open('PromoScanner/app/(drawer)/formScan.tsx', 'w', encoding='utf-8') as f:
    f.write(text)
print("done")
