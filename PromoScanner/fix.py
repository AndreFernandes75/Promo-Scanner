# -*- coding: utf-8 -*-
import codecs
with codecs.open('app/(drawer)/categoriesPage.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

content = content.replace('?REA', u'\u00C1REA')
content = content.replace('DIVIS?O', u'DIVIS\u00C3O')
content = content.replace(u'\uFFFDREA', u'\u00C1REA')

with codecs.open('app/(drawer)/categoriesPage.tsx', 'w', encoding='utf-8') as f:
    f.write(content)
