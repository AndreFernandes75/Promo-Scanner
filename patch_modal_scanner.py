import re

with open("PromoScanner/app/(drawer)/formScan.tsx", "r", encoding="utf-8") as f:
    content = f.read()

# 1. Add modalScannerInput state and useEffect
if "const [modalScannerInput, setModalScannerInput] = useState" not in content:
    state_and_effect = """  const [modalScannerInput, setModalScannerInput] = useState("");

  useEffect(() => {
    if (modalScannerInput.length >= 6) {
      const timer = setTimeout(() => {
        setShowNotFoundModal(false);
        router.replace({
          pathname: "/formScan",
          params: { ean: modalScannerInput, id: undefined, fromScan: "true", scanMethod: "hardware" }
        });
        setModalScannerInput("");
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [modalScannerInput]);
"""
    content = content.replace(
        'const [notFoundEan, setNotFoundEan] = useState("");',
        'const [notFoundEan, setNotFoundEan] = useState("");\n' + state_and_effect
    )

# 2. Replace the TextInput
old_input = """            <TextInput
              ref={notFoundInputRef}
              style={{ width: 1, height: 1, opacity: 0 }}
              autoFocus={true}
              showSoftInputOnFocus={false}
              onChangeText={(text) => {
                  const val = text.trim();
                  if (val.length > 5) { // Likely a new scan
                      setShowNotFoundModal(false);
                      router.replace({
                        pathname: "/formScan",
                        params: { ean: val, id: undefined, fromScan: "true", scanMethod: "hardware" }
                      });
                  }
              }}
            />"""

new_input = """            <TextInput
              ref={notFoundInputRef}
              style={{ width: 1, height: 1, opacity: 0 }}
              autoFocus={true}
              showSoftInputOnFocus={false}
              value={modalScannerInput}
              onChangeText={setModalScannerInput}
              onSubmitEditing={(e) => {
                  const val = e.nativeEvent.text.trim();
                  if (val.length > 3) {
                      setShowNotFoundModal(false);
                      router.replace({
                        pathname: "/formScan",
                        params: { ean: val, id: undefined, fromScan: "true", scanMethod: "hardware" }
                      });
                      setModalScannerInput("");
                  }
              }}
            />"""

content = content.replace(old_input, new_input)

with open("PromoScanner/app/(drawer)/formScan.tsx", "w", encoding="utf-8") as f:
    f.write(content)

print("Modal scanner patched!")
