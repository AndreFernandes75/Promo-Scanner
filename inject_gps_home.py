import os

file_path = 'PromoScanner/app/(drawer)/home.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    text = f.read()

import_statement = 'import { syncGpsLogs, logGpsAction } from "@/lib/services/gpsService";\n'
if 'import { syncGpsLogs' not in text:
    text = text.replace('import { apiFetch } from "@/lib/services/api";', 'import { apiFetch } from "@/lib/services/api";\n' + import_statement)

# Update runSilentSync
if 'await syncGpsLogs();' not in text:
    text = text.replace('const syncLivreRes = await syncPendingShoppingLivre();', 'await syncGpsLogs();\n          const syncLivreRes = await syncPendingShoppingLivre();')

# Update handleSyncAndNavigate
if 'await logGpsAction("MANUAL_SYNC");' not in text:
    text = text.replace('const res = await syncPendingCollections();', 'await logGpsAction("MANUAL_SYNC");\n      await syncGpsLogs();\n      const res = await syncPendingCollections();')

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(text)

print("Injected gps sync into home.tsx")
