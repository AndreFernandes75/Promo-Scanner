# -*- coding: utf-8 -*-
import codecs
import re

with codecs.open('app/(drawer)/listOfProducts.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

content = re.sub(
    r'(let articles = await getCachedProducts\(week, insignia, loja\);)\s*// 2\. If not cached, try to fetch from server\s*if \(!articles\) \{',
    r'\1\n            if (articles && articles.length > 0 && !articles[0].descricaoArea) { articles = null; }\n            // 2. If not cached, try to fetch from server\n            if (!articles) {',
    content
)

with codecs.open('app/(drawer)/listOfProducts.tsx', 'w', encoding='utf-8') as f:
    f.write(content)
