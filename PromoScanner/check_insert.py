import subprocess

sql = "SELECT DISTINCT codigo_familia, descricao_familia FROM cabaz_semanal WHERE descricao_area = 'BEBIDAS' ORDER BY codigo_familia LIMIT 5;"

out = subprocess.check_output([
    "ssh", "root@165.227.173.57",
    f'docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c "{sql}"'
]).decode('utf-8')

print(out)
