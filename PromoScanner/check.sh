docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c "SELECT historico_reg, historico_promo FROM precos_historicos_base WHERE codigo_artigo='651101' AND insignia='LIDL';"
