docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c "
SELECT 
    ae.ean, 
    ae.codigo_artigo, 
    ae.insignia, 
    c.descricao_artigo 
FROM artigos_ean ae
LEFT JOIN cabaz_semanal c ON ae.codigo_artigo = c.codigo_artigo
WHERE ae.ean IN (
    '8480000050021',
    '8480000423146',
    '5604260309986',
    '20035235',
    '5600380896917'
)
GROUP BY ae.ean, ae.codigo_artigo, ae.insignia, c.descricao_artigo;
"
