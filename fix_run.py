import os

file_path = 'PromoScanner/app/(drawer)/home.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    text = f.read()

text = text.replace('const runSilentSync = async () => {\n        try {', 'const runSilentSync = async () => {\n        await fetchOfflineDictionary();\n        try {')

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(text)

print("Injected fetchOfflineDictionary into runSilentSync")
