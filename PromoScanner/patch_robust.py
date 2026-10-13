with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "r", encoding="utf-8") as f:
    text = f.read()

import re

# We will replace the block with a more robust parsing mechanism.
old_block = """        if (!isNaN(precoRegNum) && product.historicoReg) {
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
        }"""

new_block = """        if (!isNaN(precoRegNum) && product.historicoReg) {
            try {
                let hStr = product.historicoReg;
                const histReg = typeof hStr === "string" ? JSON.parse(hStr) : hStr;
                if (Array.isArray(histReg) && histReg.length > 0 && !histReg.includes(precoRegNum)) {
                    blockReg = true;
                }
            } catch(e) {}
        }
        
        const precoPromoNum = parseFloat(rawPromo.replace(",", "."));
        if (form.temPromocao && !isNaN(precoPromoNum) && product.historicoPromo) {
            try {
                let hStr = product.historicoPromo;
                const histPromo = typeof hStr === "string" ? JSON.parse(hStr) : hStr;
                if (Array.isArray(histPromo) && histPromo.length > 0 && !histPromo.includes(precoPromoNum)) {
                    blockPromo = true;
                }
            } catch(e) {}
        }"""

if old_block in text:
    text = text.replace(old_block, new_block)
    with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "w", encoding="utf-8") as f:
        f.write(text)
    print("Replaced robustly.")
else:
    print("Block not found!")
