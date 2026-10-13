import re

with open(r"C:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\scratch\full_user_input.txt", "r", encoding="utf-8") as f:
    content = f.read()

# Extract content between <USER_REQUEST> and </USER_REQUEST>
match = re.search(r"<USER_REQUEST>(.*?)</USER_REQUEST>", content, re.DOTALL)
if match:
    text = match.group(1)
else:
    text = content

lines = text.split("\n")
data = []
for line in lines:
    line = line.strip()
    if not line:
        continue
    if "Aqui tens uma" in line:
        continue
    # split by tab or whitespace
    parts = re.split(r"\t+|\s{2,}", line)
    if len(parts) >= 2:
        code = parts[0].strip()
        marca = parts[1].strip()
        data.append((code, marca))
    else:
        # single space split if only 2 tokens
        parts = line.split(" ", 1)
        if len(parts) == 2:
            code = parts[0].strip()
            marca = parts[1].strip()
            data.append((code, marca))

print(f"Total lines parsed: {len(data)}")

# Map each code to its marcas
from collections import defaultdict, Counter
code_to_marcas = defaultdict(Counter)
for code, marca in data:
    code_to_marcas[code][marca] += 1

print(f"Total distinct article codes: {len(code_to_marcas)}")

conflicts = {}
for code, m_counter in code_to_marcas.items():
    if len(m_counter) > 1:
        conflicts[code] = dict(m_counter)

print(f"Conflicts: {len(conflicts)}")
for c, m in conflicts.items():
    print(f"  Code {c}: {m}")
