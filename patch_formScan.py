import re

with open("PromoScanner/app/(drawer)/formScan.tsx", "r", encoding="utf-8") as f:
    content = f.read()

# 1. Add `isReadOnly` definition
if "const isReadOnly =" not in content:
    content = content.replace(
        "const form = useFormScan();",
        "const form = useFormScan();\n  const isReadOnly = fromScan !== \"true\";"
    )

# 2. Disable TouchableOpacity and Checkbox for the 3 main flags
# Nao Encontrado
content = content.replace(
    """<TouchableOpacity
            onPress={() => {""",
    """<TouchableOpacity
            disabled={isReadOnly}
            onPress={() => {"""
)
content = content.replace(
    """<Checkbox
              value={naoEncontrado}""",
    """<Checkbox
              disabled={isReadOnly}
              value={naoEncontrado}"""
)

# Peso Variavel
content = content.replace(
    """<Checkbox
              value={pesoVariavel}""",
    """<Checkbox
              disabled={isReadOnly}
              value={pesoVariavel}"""
)

# Promocao Checkbox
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

# 3. Disable Price Touchables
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

# 4. Disable Dropdowns
# Tipo de Marca
content = content.replace(
    """<TouchableOpacity onPress={() => setTipoMarcaDropdownOpen(!tipoMarcaDropdownOpen)}>""",
    """<TouchableOpacity disabled={isReadOnly} onPress={() => setTipoMarcaDropdownOpen(!tipoMarcaDropdownOpen)}>"""
)

# UMV
content = content.replace(
    """<TouchableOpacity onPress={() => setUmvDropdownOpen(!umvDropdownOpen)}>""",
    """<TouchableOpacity disabled={isReadOnly} onPress={() => setUmvDropdownOpen(!umvDropdownOpen)}>"""
)

# Tipo Promo
content = content.replace(
    """<TouchableOpacity onPress={() => form.setTipoPromoDropdownOpen(!form.tipoPromoDropdownOpen)}>""",
    """<TouchableOpacity disabled={isReadOnly} onPress={() => form.setTipoPromoDropdownOpen(!form.tipoPromoDropdownOpen)}>"""
)

# Tipo Promo Secundario
content = content.replace(
    """<TouchableOpacity onPress={() => form.setTipoPromoSecundarioDropdownOpen(!form.tipoPromoSecundarioDropdownOpen)}>""",
    """<TouchableOpacity disabled={isReadOnly} onPress={() => form.setTipoPromoSecundarioDropdownOpen(!form.tipoPromoSecundarioDropdownOpen)}>"""
)


# 5. Disable TextInputs directly
# Peso Variavel Text Input (conteudo liquido)
# Actually it opens a modal `form.setActivePriceField("conteudoLiquido")` inside a TouchableOpacity!
content = content.replace(
    """<TouchableOpacity
                  onPress={() => form.setActivePriceField("conteudoLiquido")}""",
    """<TouchableOpacity
                  disabled={isReadOnly}
                  onPress={() => form.setActivePriceField("conteudoLiquido")}"""
)

# Observacoes input
content = content.replace(
    """editable={true}""",
    """editable={!isReadOnly}"""
)
# (If editable={true} wasn't there, we just replace `multiline={true}` -> `multiline={true} editable={!isReadOnly}`)
content = content.replace(
    """multiline={true}\n                    value={form.observacoes}""",
    """multiline={true}\n                    editable={!isReadOnly}\n                    value={form.observacoes}"""
)


# 6. Hide the GUARDAR button
# It looks like:
#         {/* Submit Button */}
#         <TouchableOpacity
#           style={[

content = content.replace(
    """{/* Submit Button */}
        <TouchableOpacity""",
    """{/* Submit Button */}
        {!isReadOnly && (
        <TouchableOpacity"""
)
# And close the tag. The button is usually followed by `{keyboardVisible && ...}`
# So we look for:
#         </TouchableOpacity>
#         {keyboardVisible && form.activePriceField === null && (

content = content.replace(
    """</TouchableOpacity>
        {keyboardVisible && form.activePriceField === null && (""",
    """</TouchableOpacity>
        )}
        {keyboardVisible && form.activePriceField === null && ("""
)

with open("PromoScanner/app/(drawer)/formScan.tsx", "w", encoding="utf-8") as f:
    f.write(content)

print("formScan updated.")
