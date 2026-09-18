import os

file_path = 'PromoScanner/app/(drawer)/locationPage.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    text = f.read()

import_statements = """import { apiFetch } from "@/lib/services/api";
import { getCachedProducts, cacheProducts, mergePendingWithProducts } from "@/lib/storage/offlineService";
"""

if 'import { getCachedProducts' not in text:
    text = text.replace('import { apiFetch } from "@/lib/services/api";', import_statements)

# Find handleLojaSelect
old_handle = """  const handleLojaSelect = async (loja: string) => {
    await saveSelectedLoja(loja);
    
    // Clear from hidden list so it becomes visible on home screen again
    const week = await getSelectedWeek();
    const insignia = await getSelectedInsignia();
    const basketId = await getSelectedBasketId();
    if (week) {
      const username = await getUsername();
      const storeKey = `${week}|${insignia}|${loja}|${basketId || ""}`;
      await removeHiddenSubmittedStore(username, week, storeKey);
    }

    const cabazType = await getSelectedCabazType();
    if (cabazType === "livre") {
      router.replace("/(drawer)/listOfProducts");
    } else {
      router.replace("/(drawer)/scanOptions");
    }
  };"""

new_handle = """  const handleLojaSelect = async (loja: string) => {
    setLoading(true);
    await saveSelectedLoja(loja);
    
    // Clear from hidden list so it becomes visible on home screen again
    const week = await getSelectedWeek();
    const insignia = await getSelectedInsignia();
    const basketId = await getSelectedBasketId();
    const cabazType = await getSelectedCabazType();
    
    if (week) {
      const username = await getUsername();
      const storeKey = `${week}|${insignia}|${loja}|${basketId || ""}`;
      await removeHiddenSubmittedStore(username, week, storeKey);
    }

    // --- PRE-FETCH CABAZ FOR OFFLINE USE ---
    if (cabazType !== "livre" && week && insignia && loja) {
      try {
        let articles = await getCachedProducts(week, insignia, loja);
        if (!articles) {
          const res = await apiFetch(`/api/cabaz/search?semana=${encodeURIComponent(week)}&insignia=${encodeURIComponent(insignia)}&loja=${encodeURIComponent(loja)}&numeroCabaz=${encodeURIComponent(basketId || "")}&size=2000`);
          if (res?.ok) {
            const data = await res.json();
            const rawArticles = data.content || [];
            articles = await mergePendingWithProducts(rawArticles, week, insignia, loja, basketId || "");
            await cacheProducts(week, insignia, loja, articles);
          }
        }
      } catch (e) {
        console.log("Could not pre-fetch cabaz in locationPage", e);
      }
    }
    
    setLoading(false);

    if (cabazType === "livre") {
      router.replace("/(drawer)/listOfProducts");
    } else {
      router.replace("/(drawer)/scanOptions");
    }
  };"""

text = text.replace(old_handle, new_handle)

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(text)

print("Injected prefetch in locationPage.tsx")
