with open("PromoScanner/app/(drawer)/formScan.tsx", "r", encoding="utf-8") as f:
    content = f.read()

import re

# 1. Remove disabled={isReadOnly} from Nao Disponivel TouchableOpacity and Checkbox
# Because we only added it once to this block, we can just find the block and remove it.
old_block = """          {/* 1. Não Disponível */}
          <TouchableOpacity
            disabled={isReadOnly}
            onPress={() => {"""

new_block = """          {/* 1. Não Disponível */}
          <TouchableOpacity
            onPress={() => {"""

content = content.replace(old_block, new_block)

old_checkbox = """            <Checkbox
              disabled={isReadOnly}
              value={naoEncontrado}"""

new_checkbox = """            <Checkbox
              value={naoEncontrado}"""

content = content.replace(old_checkbox, new_checkbox)

# 2. Modify the submit button condition
content = content.replace(
    """{/* Submit Button */}
        {!isReadOnly && (""",
    """{/* Submit Button */}
        {(!isReadOnly || naoEncontrado) && ("""
)

with open("PromoScanner/app/(drawer)/formScan.tsx", "w", encoding="utf-8") as f:
    f.write(content)

print("Patched formScan.tsx successfully!")
