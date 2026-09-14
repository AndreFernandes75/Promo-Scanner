import os

def find_references(directory, names):
    matches = []
    for root, dirs, files in os.walk(directory):
        if any(ignored in root for ignored in ["node_modules", ".expo", ".git"]):
            continue
        for file in files:
            if file.endswith(('.tsx', '.ts', '.js', '.jsx')):
                path = os.path.join(root, file)
                try:
                    with open(path, 'r', encoding='utf-8') as f:
                        for line_num, line in enumerate(f, 1):
                            for name in names:
                                if name in line:
                                    matches.append((path, line_num, line.strip()))
                except Exception as e:
                    pass
    return matches

names = ["newUser", "newPassword", "forgotPassword"]
results = find_references(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner", names)
print("Found references:")
for path, line, content in results:
    if "list_all_files.py" not in path:
        print(f"{os.path.basename(path)}:{line}: {content}")
