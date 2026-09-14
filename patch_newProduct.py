import re

with open("PromoScanner/app/(drawer)/newProduct.tsx", "r", encoding="utf-8") as f:
    content = f.read()

# 1. Add `isReadOnly` definition
if "const isReadOnly =" not in content:
    content = content.replace(
        "const form = useFormScan();",
        "const form = useFormScan();\n  const isReadOnly = !!id;"
    )

# Disable TouchableOpacity and Checkbox
content = content.replace(
    """<TouchableOpacity
            onPress={() => handleCheckboxChange(!isChecked)}""",
    """<TouchableOpacity
            disabled={isReadOnly}
            onPress={() => handleCheckboxChange(!isChecked)}"""
)
content = content.replace(
    """<Checkbox
              value={isChecked}""",
    """<Checkbox
              disabled={isReadOnly}
              value={isChecked}"""
)

# Price Touchables
content = content.replace(
    """<TouchableOpacity
                onPress={() => {
                  form.setActivePriceField("prateleira");
                }}""",
    """<TouchableOpacity
                disabled={isReadOnly}
                onPress={() => {
                  form.setActivePriceField("prateleira");
                }}"""
)
content = content.replace(
    """<TouchableOpacity
                  onPress={() => {
                    form.setActivePriceField("promocao");
                  }}""",
    """<TouchableOpacity
                  disabled={isReadOnly}
                  onPress={() => {
                    form.setActivePriceField("promocao");
                  }}"""
)

# Dropdowns
content = content.replace(
    """<TouchableOpacity onPress={() => setTipoMarcaDropdownOpen(!tipoMarcaDropdownOpen)}>""",
    """<TouchableOpacity disabled={isReadOnly} onPress={() => setTipoMarcaDropdownOpen(!tipoMarcaDropdownOpen)}>"""
)
content = content.replace(
    """<TouchableOpacity onPress={() => setUmvDropdownOpen(!umvDropdownOpen)}>""",
    """<TouchableOpacity disabled={isReadOnly} onPress={() => setUmvDropdownOpen(!umvDropdownOpen)}>"""
)

# TextInputs
content = content.replace(
    """<TouchableOpacity
                  onPress={() => form.setActivePriceField("conteudoLiquido")}""",
    """<TouchableOpacity
                  disabled={isReadOnly}
                  onPress={() => form.setActivePriceField("conteudoLiquido")}"""
)
content = content.replace(
    """<TouchableOpacity onPress={() => { form.setObservacoes(""); setShowObsInput(false); }}>""",
    """<TouchableOpacity disabled={isReadOnly} onPress={() => { form.setObservacoes(""); setShowObsInput(false); }}>"""
)

# EAN
content = content.replace(
    'onChangeText={(val) => {\n                form.setcodigoEan(val);',
    'editable={!isReadOnly}\n              onChangeText={(val) => {\n                form.setcodigoEan(val);'
)
content = content.replace(
    'onChangeText={form.setcodigoEan}',
    'editable={!isReadOnly}\n              onChangeText={form.setcodigoEan}'
)

content = content.replace(
    'onChangeText={form.setNomeProduto}',
    'editable={!isReadOnly}\n                onChangeText={form.setNomeProduto}'
)

# Submit button
content = content.replace(
    """{/* Submit Button */}
        <TouchableOpacity""",
    """{/* Submit Button */}
        {!isReadOnly && (
        <TouchableOpacity"""
)
content = content.replace(
    """</TouchableOpacity>
        {keyboardVisible && form.activePriceField === null && (""",
    """</TouchableOpacity>
        )}
        {keyboardVisible && form.activePriceField === null && ("""
)

with open("PromoScanner/app/(drawer)/newProduct.tsx", "w", encoding="utf-8") as f:
    f.write(content)

print("newProduct updated.")
