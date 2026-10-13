with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\lib\storage\offlineService.js", "r", encoding="utf-8") as f:
    text = f.read()

# We need to add "historicoReg", "historicoPromo" to compactProduct
text = text.replace('"numeroCabaz", "descricaoCabaz"', '"numeroCabaz", "descricaoCabaz", "historicoReg", "historicoPromo"')

with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\lib\storage\offlineService.js", "w", encoding="utf-8") as f:
    f.write(text)
