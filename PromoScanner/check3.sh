docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c "SELECT id, codigo_artigo, ean FROM cabaz_semanal WHERE descricao_artigo LIKE '%ARROZ BASMATI PINGO DOCE%';"
