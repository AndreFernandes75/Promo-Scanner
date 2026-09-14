CREATE DATABASE pingodoce;

\c pingodoce;

CREATE TABLE cabaz_semanal (
    id SERIAL PRIMARY KEY,
    semana VARCHAR(20) NOT NULL,
    loja VARCHAR(100) NOT NULL,
    insignia VARCHAR(100) NOT NULL,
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
    descricao_sub_categoria VARCHAR(255),
    
    -- Price detection and promotion columns
    preco_regular NUMERIC(10,2),
    preco_promocao NUMERIC(10,2),
    tem_promocao BOOLEAN DEFAULT FALSE,
    tipo_promocao VARCHAR(100),
    recolhido BOOLEAN DEFAULT FALSE,
    data_recolha TIMESTAMP,
    
    -- New fields from screenshots
    ean VARCHAR(100),
    tipo_marca VARCHAR(100),
    conteudo_liquido VARCHAR(100),
    umv VARCHAR(50),
    observacoes TEXT
);

-- Performance Indexes
CREATE INDEX idx_cabaz_semanal_lookup ON cabaz_semanal (semana, insignia, loja);
CREATE INDEX idx_cabaz_semanal_recolhido ON cabaz_semanal (recolhido);

-- Initial Mock Data
INSERT INTO cabaz_semanal (
    semana, loja, insignia, nome_director, nome_category_manager, codigo_area, descricao_area,
    codigo_divisao, descricao_divisao, codigo_familia, descricao_familia,
    codigo_categoria, descricao_categoria, codigo_sub_categoria, descricao_sub_categoria
) VALUES
('2026-W25', 'Braga - Minho Center', 'Pingo Doce', 'JOSÉ LOURO', 'DIANA GOMES', 1002, 'PERECIVEIS ESPECIALIZADOS', 2011, 'FRUTAS E VEGETAIS', 3028, 'LEGUMES FRESCOS', 4128, 'ABOBORA', 5746, 'ABOBORA EMBALADA'),
('2026-W25', 'Braga - Minho Center', 'Pingo Doce', 'JOSÉ ALMEIDA', 'TIAGO RODRIGUES', 1005, 'DETERG. E PROD. LIMPEZA', 2028, 'HIGIENE LAR', 3066, 'LIMPEZA CASA', 4259, 'ABRASIVOS', 6446, 'ABRASIVO SANITAR LIQ');