docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c "SELECT * FROM artigos_ean WHERE ean LIKE '%5600380896917%';"
