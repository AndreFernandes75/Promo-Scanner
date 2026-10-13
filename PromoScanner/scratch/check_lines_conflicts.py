with open(r"C:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\scratch\full_user_input.txt", "r", encoding="utf-8") as f:
    for idx, line in enumerate(f, 1):
        for code in ['692913', '1001680', '957181']:
            if code in line:
                print(f"Line {idx}: {line.strip()}")
