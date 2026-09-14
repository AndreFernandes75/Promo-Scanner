import re

with open("PromoScanner/app/components/PriceKeyboardModal.tsx", "r", encoding="utf-8") as f:
    content = f.read()

if "import { TextInput }" not in content and "TextInput," not in content:
    content = content.replace(
        "Platform,",
        "Platform,\n  TextInput,"
    )

if "onHardwareScan?:" not in content:
    content = content.replace(
        "value?: string;",
        "value?: string;\n  onHardwareScan?: (ean: string) => void;"
    )

if "onHardwareScan," not in content:
    content = content.replace(
        "value = \"\",",
        "value = \"\",\n  onHardwareScan,"
    )

if "const [scannerInput, setScannerInput]" not in content:
    content = content.replace(
        'const rows = [',
        'const [scannerInput, setScannerInput] = React.useState("");\n\n  const rows = ['
    )

hidden_input = """
          {/* Hidden input for capturing hardware scans while keyboard is open */}
          <TextInput
            style={{ width: 1, height: 1, opacity: 0, position: 'absolute' }}
            autoFocus={true}
            showSoftInputOnFocus={false}
            value={scannerInput}
            onChangeText={setScannerInput}
            onSubmitEditing={(e) => {
              const val = e.nativeEvent.text.trim();
              if (val.length > 3 && onHardwareScan) {
                 onHardwareScan(val);
                 setScannerInput("");
              }
            }}
          />
"""
if "Hidden input for capturing hardware scans" not in content:
    content = content.replace(
        '{/* Header showing title and value */}',
        hidden_input + '\n          {/* Header showing title and value */}'
    )

with open("PromoScanner/app/components/PriceKeyboardModal.tsx", "w", encoding="utf-8") as f:
    f.write(content)

print("PriceKeyboardModal patched!")
