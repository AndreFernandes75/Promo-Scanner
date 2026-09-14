import re

with open("PromoScanner/app/(drawer)/formScan.tsx", "r", encoding="utf-8") as f:
    content = f.read()

# 1. Add pendingNextEanRef and handleContinuousScan
if "const pendingNextEanRef =" not in content:
    refs_block = """
  const pendingNextEanRef = useRef<string | null>(null);

  const handleContinuousScan = (newEan: string) => {
    pendingNextEanRef.current = newEan;
    form.setActivePriceField(null);
    handleSubmit();
  };
"""
    content = content.replace(
        "const notFoundInputRef = useRef<TextInput>(null);",
        "const notFoundInputRef = useRef<TextInput>(null);\n" + refs_block
    )

# 2. Modify saveAction
old_save_action = """      if (fromScan === "true") {
        router.replace({
          pathname: "/scanProduct",
          params: { id: id, scanMethod: scanMethod || "camera" }
        });
      } else {"""

new_save_action = """      if (pendingNextEanRef.current) {
        const nextEan = pendingNextEanRef.current;
        pendingNextEanRef.current = null;
        router.replace({
          pathname: "/formScan",
          params: { ean: nextEan, id: undefined, fromScan: "true", scanMethod: "hardware" }
        });
      } else if (fromScan === "true") {
        router.replace({
          pathname: "/scanProduct",
          params: { id: id, scanMethod: scanMethod || "camera" }
        });
      } else {"""

content = content.replace(old_save_action, new_save_action)

# 3. Add onHardwareScan prop to PriceKeyboardModal
old_modal = """<PriceKeyboardModal
        visible={form.activePriceField !== null}
        onClose={() => form.setActivePriceField(null)}
        onKeyPress={(key) => {"""

new_modal = """<PriceKeyboardModal
        visible={form.activePriceField !== null}
        onClose={() => form.setActivePriceField(null)}
        onHardwareScan={handleContinuousScan}
        onKeyPress={(key) => {"""

content = content.replace(old_modal, new_modal)


with open("PromoScanner/app/(drawer)/formScan.tsx", "w", encoding="utf-8") as f:
    f.write(content)

print("formScan continuous hardware scan patched!")
