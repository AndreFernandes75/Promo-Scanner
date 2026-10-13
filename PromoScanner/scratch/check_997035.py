with open(r"C:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\scratch\full_user_input.txt", "r", encoding="utf-8") as f:
    for idx, line in enumerate(f, 1):
        if "997035" in line:
            print(f"Line {idx}: {line.strip()}")
