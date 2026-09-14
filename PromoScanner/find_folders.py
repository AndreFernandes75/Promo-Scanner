import os

desktop = r"C:\Users\gonca\Desktop"
print("Scanning Desktop directories...")
for item in os.listdir(desktop):
    path = os.path.join(desktop, item)
    if os.path.isdir(path):
        print(f"Directory: {path}")
        # Look for app folder or package.json
        if os.path.exists(os.path.join(path, "package.json")):
            print(f"  -> Has package.json")
        if os.path.exists(os.path.join(path, "app")):
            print(f"  -> Has app folder")
