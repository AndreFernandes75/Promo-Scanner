# -*- coding: utf-8 -*-
import codecs
import re

with codecs.open('lib/storage/offlineService.js', 'r', encoding='utf-8') as f:
    content = f.read()

content = content.replace(
    '\"descricaoArtigoConcorrente\", \"descricaoDivisao\", \"quantidadeLiquida\",',
    '\"descricaoArtigoConcorrente\", \"descricaoArea\", \"descricaoDivisao\", \"descricaoFamilia\", \"descricaoCategoria\", \"quantidadeLiquida\",'
)

with codecs.open('lib/storage/offlineService.js', 'w', encoding='utf-8') as f:
    f.write(content)
