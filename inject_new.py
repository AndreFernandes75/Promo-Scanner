import os
import re

file_path = 'PromoScanner/app/(drawer)/newProduct.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    text = f.read()

import_statement = 'import AsyncStorage from "@react-native-async-storage/async-storage";\n'
if 'import AsyncStorage' not in text:
    text = text.replace('import { apiFetch } from "@/lib/services/api";', 'import { apiFetch } from "@/lib/services/api";\n' + import_statement)

# Replace the apiFetch try block in newProduct.tsx
old_block = """      try {
        setIsAutoLookupLoading(true);
        const res = await apiFetch(`/api/cabaz/ean/${encodeURIComponent(normalizedEan)}`);
        if (res.ok) {
          const existing = await res.json();
          form.setNomeProduto(existing.descricaoArtigo || "");
          form.setTipoMarca(existing.tipoMarca || "");
          form.setConteudoLiquido(
            existing.conteudoLiquido || existing.quantidadeLiquida || "",
          );
          form.setUmv(existing.umv || "");
          setIsFoundInDb(true);
        } else {
          setIsFoundInDb(false);
        }
      } catch (error) {
        console.error("Error auto-looking up EAN:", error);
        setIsFoundInDb(false);
      } finally {
        setIsAutoLookupLoading(false);
      }"""

new_block = """      try {
        setIsAutoLookupLoading(true);
        
        let existing = null;
        let fromOnline = false;
        
        // 1. Try Online
        try {
          const res = await apiFetch(`/api/cabaz/ean/${encodeURIComponent(normalizedEan)}`);
          if (res.ok) {
            existing = await res.json();
            fromOnline = true;
          }
        } catch (e) {
          console.log("Online lookup failed, trying offline dictionary");
        }
        
        // 2. Fallback to Offline Dictionary
        if (!existing) {
          try {
            const dictRaw = await AsyncStorage.getItem("offlineDictionary");
            if (dictRaw) {
               const dict = JSON.parse(dictRaw);
               const found = dict.find((d: any) => d.ean === normalizedEan || d.ean === form.codigoEan);
               if (found) {
                 existing = {
                    descricaoArtigo: found.nome,
                    quantidadeLiquida: found.conteudo,
                    tipoMarca: found.tipo_marca,
                    umv: found.umv
                 };
               }
            }
          } catch(e) {
            console.log("Error reading offline dictionary", e);
          }
        }
        
        if (existing) {
          form.setNomeProduto(existing.descricaoArtigo || existing.nome || "");
          form.setTipoMarca(existing.tipoMarca || existing.tipo_marca || "");
          form.setConteudoLiquido(
            existing.conteudoLiquido || existing.quantidadeLiquida || existing.conteudo || "",
          );
          form.setUmv(existing.umv || "");
          setIsFoundInDb(true);
        } else {
          setIsFoundInDb(false);
        }
      } catch (error) {
        console.error("Error auto-looking up EAN:", error);
        setIsFoundInDb(false);
      } finally {
        setIsAutoLookupLoading(false);
      }"""

text = text.replace(old_block, new_block)

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(text)

print("Injected newProduct.tsx")
