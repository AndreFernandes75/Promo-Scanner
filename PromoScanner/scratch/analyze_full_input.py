import collections

with open(r"C:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\scratch\full_user_input.txt", "r", encoding="utf-8") as f:
    text = f.read()

lines = text.split("\n")
art_map = collections.defaultdict(set)
total_pairs = 0

for line in lines:
    line = line.strip()
    if not line:
        continue
    if "Aqui tens uma lisya" in line or "<USER_REQUEST>" in line or "</USER_REQUEST>" in line:
        continue
    
    # Try tab split first
    parts = line.split("\t")
    if len(parts) >= 2:
        code = parts[0].strip()
        marca = parts[1].strip()
    else:
        # try whitespace split
        parts = line.split()
        if len(parts) >= 2:
            code = parts[0].strip()
            marca = " ".join(parts[1:]).strip()
        else:
            continue
    
    if code and marca:
        # Check if code is numeric or alphanumeric
        total_pairs += 1
        art_map[code].add(marca)

print(f"Total pairs read: {total_pairs}")
print(f"Total unique article codes: {len(art_map)}")

conflicts = {k: v for k, v in art_map.items() if len(v) > 1}
if conflicts:
    print(f"\nWARNING: Found {len(conflicts)} conflicting codes:")
    for k, v in list(conflicts.items())[:20]:
        print(f"  {k}: {v}")
else:
    print("\nNo conflicts found! Every article code maps to exactly one tipo_marca.")

all_marcas = collections.Counter()
for k, v in art_map.items():
    for m in v:
        all_marcas[m] += 1

print("\nDistinct tipo_marca values across unique articles:")
for m, c in all_marcas.most_common():
    print(f"  '{m}': {c}")
