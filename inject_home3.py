import os

file_path = 'PromoScanner/app/(drawer)/home.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    text = f.read()

text = text.replace('router.replace("/(drawer)/listOfProducts");', 'await fetchOfflineDictionary();\n    router.replace("/(drawer)/listOfProducts");')

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(text)

print("Injected handleStoreProgressPress")
