import os

file_path = 'PromoScanner/app/(drawer)/home.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    text = f.read()

# Remove the old injection
old_injection = """        const fetchOfflineDictionary = async () => {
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

  const runSilentSync = async () => {
    await fetchOfflineDictionary();"""

text = text.replace(old_injection, "      const runSilentSync = async () => {")

# Insert it outside useCallback, above handleSyncAndNavigate
new_injection = """  const fetchOfflineDictionary = async () => {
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

  const handleSyncAndNavigate = async () => {"""

text = text.replace("  const handleSyncAndNavigate = async () => {", new_injection)

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(text)

print("Fixed scope")
