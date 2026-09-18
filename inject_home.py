import os

file_path = 'PromoScanner/app/(drawer)/home.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    text = f.read()

injection = """  const fetchOfflineDictionary = async () => {
    try {
      const dictRes = await apiFetch(`/api/cabaz/offline-dictionary`);
      if (dictRes?.ok) {
        const dictData = await dictRes.json();
        await AsyncStorage.setItem("offlineDictionary", JSON.stringify(dictData));
        console.log("Offline dictionary updated. Items:", dictData.length);
      }
    } catch(e) {
      console.log("Could not fetch offline dictionary on home", e);
    }
  };
"""

if "fetchOfflineDictionary" not in text:
    text = text.replace('const runSilentSync = async () => {', injection + '\n  const runSilentSync = async () => {\n    await fetchOfflineDictionary();')

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(text)

print("Injected home.tsx")
