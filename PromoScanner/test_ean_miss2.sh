docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c "SELECT * FROM cabaz_semanal WHERE ean LIKE '%5600380896917%' OR ean = '5600380896917';"
