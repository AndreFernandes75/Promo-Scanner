with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\backend\src\main\java\com\promoscanner\repository\CabazSemanalRepository.java", 'r', encoding='utf-8') as f:
    text = f.read()

# We need to replace phb.preco_medio_prateleira with phb.preco_medio_prateleira, phb.historico_reg, phb.historico_promo
text = text.replace("phb.preco_medio_prateleira ", "phb.preco_medio_prateleira, phb.historico_reg, phb.historico_promo ")

with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\backend\src\main\java\com\promoscanner\repository\CabazSemanalRepository.java", 'w', encoding='utf-8') as f:
    f.write(text)
