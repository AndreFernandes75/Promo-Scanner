# -*- coding: utf-8 -*-
import codecs
import re

with codecs.open('app/(drawer)/categoriesPage.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

replacement = '''  const handleCategorySelect = async (item: string) => {
    if (!selectedArea) {
      setSelectedArea(item);
    } else if (!selectedDivision) {
      setSelectedDivision(item);
    } else {
      await saveSelectedCategory(item);
      router.replace("/(drawer)/listOfProducts");
    }
  };'''

content = re.sub(
    r'  const handleCategorySelect = async \(item: string\) => \{.*?router\.replace\(\"/\(drawer\)/listOfProducts\"\);\s*\}\s*\};\s*',
    replacement + '\n\n',
    content,
    flags=re.DOTALL
)

with codecs.open('app/(drawer)/categoriesPage.tsx', 'w', encoding='utf-8') as f:
    f.write(content)
