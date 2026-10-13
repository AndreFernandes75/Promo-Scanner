import os
file_path = 'app/(drawer)/categoriesPage.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    content = f.read()

target = """          <TouchableOpacity
            style={GLOBAL_STYLES.menuIcon}
            onPress={() => {
              if (selectedDivision) {
                setSelectedDivision(null);
              } else {
                router.replace("/(drawer)/scanOptions");
              }
            }}
          >"""

replacement = """          <TouchableOpacity
            style={GLOBAL_STYLES.menuIcon}
            onPress={() => {
              if (selectedDivision) {
                setSelectedDivision(null);
              } else if (selectedArea) {
                setSelectedArea(null);
              } else {
                router.replace("/(drawer)/scanOptions");
              }
            }}
          >"""

if target in content:
    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(content.replace(target, replacement))
    print("Sucesso!")
else:
    print("Nao encontrou")
