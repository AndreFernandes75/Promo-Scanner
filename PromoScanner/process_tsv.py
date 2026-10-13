import sys

def process_tsv(filename):
    lines = open(filename, 'r', encoding='utf-8').readlines()
    start_index = -1
    for i, line in enumerate(lines):
        if line.startswith('EAN/UPC\t'):
            start_index = i
            break
            
    if start_index == -1:
        print('Header not found')
        return

    queries = []
    # Start parsing from the header + 1
    for i in range(start_index + 1, len(lines)):
        line = lines[i].strip()
        if not line:
            continue
        cols = line.split('\t')
        
        # At least EAN and Artigo need to be present
        if len(cols) >= 7:
            ean = cols[0].strip()
            # If the column matches EAN/UPC header format
            if ean.isdigit():
                artigo = cols[6].strip()
                if artigo.isdigit():
                    insignia = cols[5].strip() if len(cols) >= 6 and cols[5].strip() else 'MERCADONA'
                    # Format SQL
                    queries.append(f"INSERT INTO artigos_ean (codigo_artigo, ean, insignia) VALUES ('{artigo}', '{ean}', '{insignia}') ON CONFLICT DO NOTHING;")

    print(f"Generated {len(queries)} queries.")
    with open('insert_eans.sql', 'w', encoding='utf-8') as f:
        f.write('\n'.join(queries))

process_tsv('extracted_tsv.txt')
