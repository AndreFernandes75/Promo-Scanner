import subprocess
import time

cmd = [
    "ssh",
    "-o", "StrictHostKeyChecking=no",
    "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"EXPLAIN ANALYZE SELECT e.ean, MAX(c.descricao_artigo_concorrente) as nome, MAX(c.quantidade_liquida) as conteudo FROM artigos_ean e JOIN artigos_concorrencia c ON e.codigo_artigo = c.codigo_artigo WHERE e.ean IS NOT NULL AND c.descricao_artigo_concorrente IS NOT NULL GROUP BY e.ean;\""
]

t0 = time.time()
res = subprocess.run(cmd, capture_output=True, text=True)
t1 = time.time()

print("Time:", t1 - t0)
print(res.stdout)
