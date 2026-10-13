with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "r", encoding="utf-8") as f:
    text = f.read()

import re

# 1. Change `const isReadOnly = !!id && fromScan !== "true";` to state
old_decl = 'const isReadOnly = !!id && fromScan !== "true";'
new_decl = 'const [isReadOnly, setIsReadOnly] = useState(!!id && fromScan !== "true");'
text = text.replace(old_decl, new_decl)

# 2. Add an effect to unlock if product is fresco
old_effect = """  useEffect(() => {
    if (product) {
      if (form.codigoEan === "" && product.ean) {
        form.setcodigoEan(String(product.ean));
      }"""

new_effect = """  useEffect(() => {
    if (product) {
      // If product has no EAN (fresco), unlock the form so user can edit from list
      if (!product.ean || product.ean === product.codigoArtigo) {
        setIsReadOnly(false);
      }
      
      if (form.codigoEan === "" && product.ean) {
        form.setcodigoEan(String(product.ean));
      }"""

text = text.replace(old_effect, new_effect)

with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "w", encoding="utf-8") as f:
    f.write(text)

print("Patch applied.")
