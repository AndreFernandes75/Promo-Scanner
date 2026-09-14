with open('PromoScanner/app/(drawer)/formScan.tsx', 'r', encoding='utf-8') as f:
    text = f.read()

text = text.replace(
    'const handleContinuousScan = (newEan: string) => {',
    'const handleContinuousScan = (newEan: string) => {\n    if (newEan === form.codigoEan || newEan === ean || newEan === pendingNextEanRef.current) return;'
)

text = text.replace(
    'if (modalScannerInput.length >= 6) {\n      const timer = setTimeout',
    'if (modalScannerInput.length >= 6) {\n      if (modalScannerInput === notFoundEan || modalScannerInput === ean || modalScannerInput === form.codigoEan) {\n        setModalScannerInput("");\n        return;\n      }\n      const timer = setTimeout'
)

text = text.replace(
    'const val = e.nativeEvent.text.trim();\n                  if (val.length > 3) {\n                      setShowNotFoundModal(false);',
    'const val = e.nativeEvent.text.trim();\n                  if (val.length > 3) {\n                      if (val === notFoundEan || val === ean || val === form.codigoEan) {\n                          setModalScannerInput("");\n                          return;\n                      }\n                      setShowNotFoundModal(false);'
)

with open('PromoScanner/app/(drawer)/formScan.tsx', 'w', encoding='utf-8') as f:
    f.write(text)
print('Patched formScan.tsx')
