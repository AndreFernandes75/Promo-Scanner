with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\backend\src\main\java\com\promoscanner\controller\CabazSemanalController.java", 'r', encoding='utf-8') as f:
    for line in f:
        if 'lojas-insignias' in line or 'semanas' in line or 'progresso' in line:
            print(line.strip())
