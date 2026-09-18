import os

file_path = 'PromoScanner/app/(drawer)/home.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    text = f.read()

text = text.replace('disabled={sortedStoreProgress.length > 0 || isHomeUpdating}', 'disabled={isHomeUpdating}')

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(text)

print("Enabled Descarregar button for Alert")
