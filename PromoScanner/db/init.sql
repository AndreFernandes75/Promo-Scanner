-- CREATE DATABASE pingodoce;

\c pingodoce;

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    role VARCHAR(50) DEFAULT 'Shopper',
    reset_token VARCHAR(100),
    reset_code_expiry TIMESTAMP
);

CREATE TABLE IF NOT EXISTS lojas_insignias (
    id SERIAL PRIMARY KEY,
    insignia VARCHAR(100) NOT NULL,
    loja VARCHAR(100) NOT NULL,
    CONSTRAINT unique_loja_insignia UNIQUE (insignia, loja)
);

CREATE TABLE IF NOT EXISTS artigos_ean (
    id SERIAL PRIMARY KEY,
    codigo_artigo VARCHAR(50) NOT NULL,
    ean VARCHAR(100) NOT NULL,
    insignia VARCHAR(100) NOT NULL,
    CONSTRAINT unique_artigo_ean_insignia UNIQUE (codigo_artigo, ean, insignia)
);

CREATE TABLE IF NOT EXISTS cabaz_semanal (
    id SERIAL PRIMARY KEY,
    semana VARCHAR(20) NOT NULL,
    codigo_artigo VARCHAR(50) NOT NULL,
    descricao_artigo VARCHAR(255),
    umv VARCHAR(20),
    tipo_marca VARCHAR(100),
    nome_director VARCHAR(100),
    nome_category_manager VARCHAR(100),
    codigo_area INTEGER,
    descricao_area VARCHAR(100),
    codigo_divisao INTEGER,
    descricao_divisao VARCHAR(100),
    codigo_familia INTEGER,
    descricao_familia VARCHAR(100),
    codigo_categoria INTEGER,
    descricao_categoria VARCHAR(100),
    codigo_sub_categoria INTEGER,
    descricao_sub_categoria VARCHAR(100),
    quantidade_liquida VARCHAR(50),
    numero_cabaz VARCHAR(50),
    descricao_cabaz VARCHAR(255),
    
    -- Legacy/optional columns
    loja VARCHAR(100),
    insignia VARCHAR(100),
    preco_regular NUMERIC(10,2),
    preco_promocao NUMERIC(10,2),
    tem_promocao BOOLEAN DEFAULT FALSE,
    tipo_promocao VARCHAR(100),
    recolhido BOOLEAN DEFAULT FALSE,
    data_recolha TIMESTAMP,
    descricao_artigo_concorrente VARCHAR(255),
    ean VARCHAR(100),
    conteudo_liquido VARCHAR(100),
    observacoes TEXT,
    
    CONSTRAINT unique_cabaz_artigo UNIQUE (semana, codigo_artigo, numero_cabaz)
);

CREATE TABLE IF NOT EXISTS artigos_concorrencia (
    id SERIAL PRIMARY KEY,
    insignia VARCHAR(100) NOT NULL,
    codigo_artigo VARCHAR(50) NOT NULL,
    descricao_artigo_concorrente VARCHAR(255),
    quantidade_liquida VARCHAR(50),
    CONSTRAINT unique_artigo_concorrente UNIQUE (insignia, codigo_artigo)
);

CREATE TABLE IF NOT EXISTS cabaz_recolha (
    id SERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL,
    loja_insignia_id BIGINT NOT NULL,
    semana VARCHAR(20) NOT NULL,
    codigo_artigo VARCHAR(50) NOT NULL,
    preco_regular NUMERIC(10, 2),
    preco_promocao NUMERIC(10, 2),
    tem_promocao BOOLEAN DEFAULT FALSE,
    recolhido BOOLEAN DEFAULT TRUE,
    data_recolha TIMESTAMP,
    dia_recolha VARCHAR(10),
    tipo_marca VARCHAR(100),
    conteudo_liquido VARCHAR(50),
    umv VARCHAR(20),
    observacoes TEXT,
    peso_variavel BOOLEAN DEFAULT FALSE,
    cabaz_semanal_id BIGINT,
    CONSTRAINT unique_recolha UNIQUE (user_id, loja_insignia_id, codigo_artigo)
);

CREATE TABLE IF NOT EXISTS shopping_livre_recolha (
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
CREATE INDEX IF NOT EXISTS idx_cabaz_semanal_semana ON cabaz_semanal (semana);
CREATE INDEX IF NOT EXISTS idx_artigos_concorrencia_lookup_v2 ON artigos_concorrencia (codigo_artigo, insignia);
CREATE INDEX IF NOT EXISTS idx_cabaz_recolha_lookup ON cabaz_recolha (codigo_artigo, user_id, semana, loja_insignia_id);
CREATE INDEX IF NOT EXISTS idx_shopping_livre_recolha_lookup ON shopping_livre_recolha (user_id, finalizado);
CREATE INDEX IF NOT EXISTS idx_artigos_ean_lookup ON artigos_ean (ean, insignia);
CREATE INDEX IF NOT EXISTS idx_artigos_ean_artigo ON artigos_ean (codigo_artigo);

-- Initial User (username: admin, password: admin123)
INSERT INTO users (username, password, email, role) VALUES
('admin', '$2a$10$8.46wvG7yTYt21XYTKJD/OaN3W.k90a9pWwAEXx2bV2vE523cRbeS', 'admin@promoscanner.com', 'Admin')
ON CONFLICT (username) DO NOTHING;