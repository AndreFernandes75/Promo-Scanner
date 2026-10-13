docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c "SELECT id, codigo_artigo, descricao_artigo, ean FROM cabaz_semanal LIMIT 20;"
