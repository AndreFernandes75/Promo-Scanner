import re

with open("PromoScanner/app/(drawer)/newProduct.tsx", "r", encoding="utf-8") as f:
    content = f.read()

# EAN is already patched (editable={!isReadOnly}).
# Nome Produto is already patched.
# Checkbox for Promo
content = re.sub(
    r'<Checkbox\s+value=\{isChecked\}',
    '<Checkbox disabled={isReadOnly} value={isChecked}',
    content
)

# Preco Promocao
content = re.sub(
    r'<TouchableOpacity\s+onPress=\{\(\) => \{\s+form.setActivePriceField\("promocao"\);\s+form.scrollToPromocao\(\);\s+\}\}',
    '<TouchableOpacity disabled={isReadOnly} onPress={() => { form.setActivePriceField("promocao"); form.scrollToPromocao(); }}',
    content
)

# Preco Prateleira
content = re.sub(
    r'<TouchableOpacity\s+onPress=\{\(\) => \{\s+form.setActivePriceField\("prateleira"\);\s+form.scrollToPrateleira\(\);\s+\}\}',
    '<TouchableOpacity disabled={isReadOnly} onPress={() => { form.setActivePriceField("prateleira"); form.scrollToPrateleira(); }}',
    content
)

# Tipo Marca
content = re.sub(
    r'<TouchableOpacity onPress=\{\(\) => setTipoMarcaDropdownOpen\(!tipoMarcaDropdownOpen\)\}>',
    '<TouchableOpacity disabled={isReadOnly} onPress={() => setTipoMarcaDropdownOpen(!tipoMarcaDropdownOpen)}>',
    content
)

# Conteudo Liquido
content = re.sub(
    r'<TouchableOpacity\s+onPress=\{\(\) => form.setActivePriceField\("conteudoLiquido"\)\}>',
    '<TouchableOpacity disabled={isReadOnly} onPress={() => form.setActivePriceField("conteudoLiquido")}>',
    content
)

# Submit button logic is at the very bottom
# We will do a generic replacement near the end of ScrollView
content = content.replace(
    '''{/* Submit Button */}
        <TouchableOpacity
          style={GLOBAL_STYLES.button}
          onPress={handleSubmit}
        >
          <Text style={GLOBAL_STYLES.buttonText}>GUARDAR</Text>
        </TouchableOpacity>''',
    '''{/* Submit Button */}
        {!isReadOnly && (
        <TouchableOpacity
          style={GLOBAL_STYLES.button}
          onPress={handleSubmit}
        >
          <Text style={GLOBAL_STYLES.buttonText}>GUARDAR</Text>
        </TouchableOpacity>
        )}'''
)

with open("PromoScanner/app/(drawer)/newProduct.tsx", "w", encoding="utf-8") as f:
    f.write(content)

