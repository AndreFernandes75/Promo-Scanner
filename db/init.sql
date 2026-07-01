-- CREATE DATABASE pingodoce;

\c pingodoce;

CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    role VARCHAR(50) DEFAULT 'Shopper',
    reset_token VARCHAR(100),
    reset_code_expiry TIMESTAMP
);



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
    
    -- Extra columns from Excel
    codigo_artigo INT,
    descricao_artigo VARCHAR(255),
    descricao_artigo_concorrente VARCHAR(255),
    
    -- New fields from screenshots
    ean VARCHAR(100),
    tipo_marca VARCHAR(100),
    conteudo_liquido VARCHAR(100),
    umv VARCHAR(50),
    observacoes TEXT,
    quantidade_liquida VARCHAR(100)
);

CREATE TABLE shopping_livre_recolha (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES users(id) ON DELETE CASCADE,
    ean VARCHAR(100),
    descricao_artigo VARCHAR(255) NOT NULL,
    preco_regular NUMERIC(10,2),
    preco_promocao NUMERIC(10,2),
    tem_promocao BOOLEAN DEFAULT FALSE,
    tipo_marca VARCHAR(100),
    conteudo_liquido VARCHAR(100),
    umv VARCHAR(50),
    observacoes TEXT,
    quantidade_liquida VARCHAR(100),
    data_recolha TIMESTAMP NOT NULL,
    loja VARCHAR(100),
    insignia VARCHAR(100),
    semana VARCHAR(20),
    finalizado BOOLEAN DEFAULT FALSE
);

-- Performance Indexes
CREATE INDEX idx_cabaz_semanal_lookup ON cabaz_semanal (semana, insignia, loja);
CREATE INDEX idx_cabaz_semanal_recolhido ON cabaz_semanal (recolhido);
CREATE INDEX idx_cabaz_semanal_ean ON cabaz_semanal (ean);
CREATE INDEX idx_shopping_livre_recolha_lookup ON shopping_livre_recolha (user_id, finalizado);

-- Initial User (username: admin, password: admin123)
INSERT INTO users (username, password, email, role) VALUES
('admin', '$2a$10$8.46wvG7yTYt21XYTKJD/OaN3W.k90a9pWwAEXx2bV2vE523cRbeS', 'admin@promoscanner.com', 'Admin');