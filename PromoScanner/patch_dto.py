with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\backend\src\main\java\com\promoscanner\dto\CabazSemanalDTO.java", 'r', encoding='utf-8') as f:
    lines = f.readlines()

new_lines = []
for line in lines:
    if "private LocalDateTime dataRecolha;" in line:
        new_lines.append(line)
        new_lines.append("    private String historicoReg;\n")
        new_lines.append("    private String historicoPromo;\n")
    elif "public LocalDateTime getDataRecolha() {" in line:
        new_lines.append("    public String getHistoricoReg() { return historicoReg; }\n")
        new_lines.append("    public void setHistoricoReg(String historicoReg) { this.historicoReg = historicoReg; }\n")
        new_lines.append("    public String getHistoricoPromo() { return historicoPromo; }\n")
        new_lines.append("    public void setHistoricoPromo(String historicoPromo) { this.historicoPromo = historicoPromo; }\n")
        new_lines.append(line)
    else:
        new_lines.append(line)

with open(r"c:\Users\gonca\Desktop\site\Promo-Scanner\PromoScanner\backend\src\main\java\com\promoscanner\dto\CabazSemanalDTO.java", 'w', encoding='utf-8') as f:
    f.writelines(new_lines)
