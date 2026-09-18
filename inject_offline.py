import os

file_path = 'PromoScanner/backend/src/main/java/com/promoscanner/controller/CabazSemanalController.java'
with open(file_path, 'r', encoding='utf-8') as f:
    text = f.read()

import_statement = "import org.springframework.jdbc.core.JdbcTemplate;\n"
if "JdbcTemplate" not in text:
    text = text.replace('import org.springframework.beans.factory.annotation.Autowired;', 
                        'import org.springframework.beans.factory.annotation.Autowired;\n' + import_statement)

injection = """    @Autowired
    private JdbcTemplate jdbcTemplate;

    @GetMapping("/offline-dictionary")
    public ResponseEntity<List<Map<String, Object>>> getOfflineDictionary() {
        String sql = "SELECT e.ean, MAX(c.descricao_artigo_concorrente) as nome, MAX(c.quantidade_liquida) as conteudo " +
                     "FROM artigos_ean e " +
                     "JOIN artigos_concorrencia c ON e.codigo_artigo = c.codigo_artigo " +
                     "WHERE e.ean IS NOT NULL AND c.descricao_artigo_concorrente IS NOT NULL " +
                     "GROUP BY e.ean";
        List<Map<String, Object>> dictionary = jdbcTemplate.queryForList(sql);
        return ResponseEntity.ok(dictionary);
    }
"""

if "/offline-dictionary" not in text:
    text = text.replace('public class CabazSemanalController {', 'public class CabazSemanalController {\n\n' + injection)

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(text)

print("Injected CabazSemanalController")
