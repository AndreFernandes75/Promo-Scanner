CREATE DATABASE pingodoce;

\c pingodoce;

CREATE TABLE cabaz_semanal (
    id SERIAL PRIMARY KEY,
    nome_director VARCHAR(100),
    nome_category_manager VARCHAR(100),
    codigo_area INT,
    descricao_area VARCHAR(255),
    codigo_divisao INT,
    descricao_divisao VARCHAR(255),
    codigo_familia INT,
    descricao_familia VARCHAR(255),
    codigo_categoria INT,
    descricao_categoria VARCHAR(255),
    codigo_sub_categoria INT,
    descricao_sub_categoria VARCHAR(255)
);

INSERT INTO cabaz_semanal (
    nome_director, nome_category_manager, codigo_area, descricao_area,
    codigo_divisao, descricao_divisao, codigo_familia, descricao_familia,
    codigo_categoria, descricao_categoria, codigo_sub_categoria, descricao_sub_categoria
) VALUES
('JOSÉ LOURO', 'DIANA GOMES', 1002, 'PERECIVEIS ESPECIALIZADOS', 2011, 'FRUTAS E VEGETAIS', 3028, 'LEGUMES FRESCOS', 4128, 'ABOBORA', 5746, 'ABOBORA EMBALADA'),
('JOSÉ ALMEIDA', 'TIAGO RODRIGUES', 1005, 'DETERG. E PROD. LIMPEZA', 2028, 'HIGIENE LAR', 3066, 'LIMPEZA CASA', 4259, 'ABRASIVOS', 6446, 'ABRASIVO SANITAR LIQ');