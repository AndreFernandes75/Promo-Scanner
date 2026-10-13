with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\backend\src\main\java\com\promoscanner\controller\CabazSemanalController.java", 'r', encoding='utf-8') as f:
    lines = f.readlines()
for i, line in enumerate(lines):
    if '/progresso"' in line:
        for j in range(i, i+15):
            print(lines[j].rstrip())
