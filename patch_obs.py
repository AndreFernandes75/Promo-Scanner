with open("PromoScanner/app/(drawer)/formScan.tsx", "r", encoding="utf-8") as f:
    content = f.read()

content = content.replace(
    '<TouchableOpacity onPress={() => { form.setObservacoes(""); setShowObsInput(false); }}>',
    '<TouchableOpacity disabled={isReadOnly} onPress={() => { form.setObservacoes(""); setShowObsInput(false); }}>'
)
with open("PromoScanner/app/(drawer)/formScan.tsx", "w", encoding="utf-8") as f:
    f.write(content)
