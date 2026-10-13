import subprocess

cmd = [
    "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57",
    "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"" +
    "SELECT count(*) as total, " +
    "count(*) FILTER (WHERE tem_promocao = true) as com_promo, " +
    "count(*) FILTER (WHERE tem_promocao = false OR tem_promocao IS NULL) as sem_promo, " +
    "count(preco_regular) as com_preco_regular, " +
    "count(preco_promocao) as com_preco_promocao, " +
    "count(preco_convertido) as com_preco_convertido, " +
    "count(preco_promo_convertido) as com_preco_promo_convertido " +
    "FROM cabaz_recolha;\""
]
res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
print(res.stdout.decode('utf-8', errors='ignore'))
