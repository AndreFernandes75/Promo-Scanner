import os

file_path = 'PromoScanner/app/(drawer)/locationPage.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    text = f.read()

import_statement = 'import { logGpsAction } from "@/lib/services/gpsService";\n'
if 'import { logGpsAction' not in text:
    text = text.replace('import { apiFetch } from "@/lib/services/api";', 'import { apiFetch } from "@/lib/services/api";\n' + import_statement)

# Update handleLojaSelect
if 'await logGpsAction("START_BASKET");' not in text:
    text = text.replace('setLoading(true);\n    await saveSelectedLoja(loja);', 'setLoading(true);\n    await logGpsAction("START_BASKET");\n    await saveSelectedLoja(loja);')

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(text)

print("Injected gps log into locationPage.tsx")
