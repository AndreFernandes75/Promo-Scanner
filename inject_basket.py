import os
import re

file_path = 'PromoScanner/app/(drawer)/basketPage.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    text = f.read()

import_statement = 'import AsyncStorage from "@react-native-async-storage/async-storage";\n'
if 'import AsyncStorage' not in text:
    text = text.replace('import { apiFetch } from "@/lib/services/api";', 'import { apiFetch } from "@/lib/services/api";\n' + import_statement)

injection = """  const fetchOfflineDictionary = async () => {
    try {
      const dictRes = await apiFetch(`/api/cabaz/offline-dictionary`);
      if (dictRes?.ok) {
        const dictData = await dictRes.json();
        await AsyncStorage.setItem("offlineDictionary", JSON.stringify(dictData));
      }
    } catch(e) {
      console.log("Could not fetch offline dictionary on basketPage", e);
    }
  };
"""

if 'fetchOfflineDictionary' not in text:
    text = text.replace('export default function BasketPage() {', injection + '\nexport default function BasketPage() {')

text = text.replace('router.replace("/brandPage");', 'await fetchOfflineDictionary();\n              router.replace("/brandPage");')

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(text)

print("Injected basketPage.tsx")
