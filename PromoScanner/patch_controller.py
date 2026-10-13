with open("controller.java", "r", encoding="utf-8") as f:
    text = f.read()

# 1. Update mapToDTO signature
text = text.replace("private CabazSemanalDTO mapToDTO(Object[] row) {", "private CabazSemanalDTO mapToDTO(Object[] row, String insignia) {")

# 2. Update ean mapping inside mapToDTO
old_ean = """        if (codArtigo != null && eanMappingService != null) {
            String mappedEan = eanMappingService.findEanForArtigo(codArtigo).orElse(codArtigo);
            dto.setEan(mappedEan);
        } else {"""
new_ean = """        if (codArtigo != null && eanMappingService != null) {
            String mappedEan = eanMappingService.findEanForArtigo(codArtigo, insignia).orElse(codArtigo);
            dto.setEan(mappedEan);
        } else {"""
text = text.replace(old_ean, new_ean)

# 3. Update mapToDTO calls
text = text.replace("CabazSemanalDTO dto = mapToDTO(row);", "CabazSemanalDTO dto = mapToDTO(row, insignia);")
text = text.replace(".map(this::mapToDTO)", ".map(row -> mapToDTO(row, insignia))")

# 4. Update mapEanToArtigo call
old_target = """        String targetArtigo = codigoArtigo;
        if (targetArtigo != null && !targetArtigo.isBlank()) {
            String mapped = eanMappingService.mapEanToArtigo(targetArtigo).orElse(null);
            if (mapped != null && !mapped.isBlank()) {
                targetArtigo = mapped;
            }
        }"""
new_target = """        String targetArtigo = codigoArtigo;
        if (targetArtigo != null && !targetArtigo.isBlank()) {
            String mapped = eanMappingService.mapEanToArtigo(targetArtigo, insignia).orElse(null);
            if (mapped != null && !mapped.isBlank()) {
                targetArtigo = mapped;
            }
        }"""
text = text.replace(old_target, new_target)

with open("controller.java", "w", encoding="utf-8") as f:
    f.write(text)

print("Patched.")
