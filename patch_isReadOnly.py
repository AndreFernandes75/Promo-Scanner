with open("PromoScanner/app/(drawer)/formScan.tsx", "r", encoding="utf-8") as f:
    content = f.read()

content = content.replace(
    'const isReadOnly = fromScan !== "true";',
    'const isReadOnly = !!id && fromScan !== "true";'
)

with open("PromoScanner/app/(drawer)/formScan.tsx", "w", encoding="utf-8") as f:
    f.write(content)
