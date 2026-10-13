with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "r", encoding="utf-8") as f:
    text = f.read()

import re
text = re.sub(r'if \(blockReg\) msgParts\.push\(precoRegNum \+ \'.*?\(Normal\)\'\);', "if (blockReg) msgParts.push(precoRegNum + '\u20AC (Normal)');", text)
text = re.sub(r'if \(blockPromo\) msgParts\.push\(precoPromoNum \+ \'.*?Promo.*?\'\);', "if (blockPromo) msgParts.push(precoPromoNum + '\u20AC (Promo\u00E7\u00E3o)');", text)

text = re.sub(r'`Por favor verifique o pre.*?o introduzido pois n.*?o consta na lista de pre.*?os.*?`', "`Por favor verifique o pre\u00E7o introduzido pois n\u00E3o consta na lista de pre\u00E7os levantados nas ultimas 7 semanas! Confirmas o novo valor de: ${msgParts.join(' e ')}?`", text)

text = re.sub(r'"Aten.*?o - Pre.*?o Suspeito!"', '"Aten\u00E7\u00E3o - Pre\u00E7o Suspeito!"', text)

with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\app\(drawer)\formScan.tsx", "w", encoding="utf-8") as f:
    f.write(text)
