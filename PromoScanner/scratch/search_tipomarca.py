import os

backend_dir = r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\backend\src"
for root, dirs, files in os.walk(backend_dir):
    for f in files:
        if f.endswith(".java"):
            p = os.path.join(root, f)
            with open(p, "r", encoding="utf-8", errors="ignore") as file:
                for idx, line in enumerate(file, 1):
                    if "tipo_marca" in line.lower() or "tipomarca" in line.lower():
                        print(f"{f}:{idx}: {line.strip()}")
