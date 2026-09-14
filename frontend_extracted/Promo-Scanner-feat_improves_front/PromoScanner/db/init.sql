CREATE DATABASE pingodoce;

\c pingodoce;

CREATE TABLE cabaz_semanal (
    id SERIAL PRIMARY KEY,
    idGestor_Diretor INT,
    idArtigo INT,
    idSemana INT,
    idLoja INT,
    idInsignia INT,
    pvp_prateleira float,
    pvp_promo float,
    observacoes VARCHAR(255),
    promo BOOLEAN
);

CREATE TABLE gestor_Diretor (
    id SERIAL PRIMARY KEY,
    nome_director VARCHAR(255),
    nome_category_manager VARCHAR(255)
);

CREATE TABLE artigo (
    id SERIAL PRIMARY KEY,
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
    tipo_marca VARCHAR(255),
    umv VARCHAR(255)
);

CREATE TABLE semana (
    id SERIAL PRIMARY KEY,
    diaSemana VARCHAR,
    dia INT,
    semana INT,
    mes INT,
    ano INT
);

CREATE TABLE insignia (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(255),
    code VARCHAR(255)
);

CREATE TABLE loja ( id SERIAL PRIMARY KEY, nome Varchar(255) );

CREATE TABLE ponderador ( id SERIAL PRIMARY KEY, peso float );

ALTER TABLE cabaz_semanal
ADD CONSTRAINT fk_semana FOREIGN KEY (idSemana) REFERENCES semana (id);

ALTER TABLE cabaz_semanal
ADD CONSTRAINT fk_gestor FOREIGN KEY (idGestor_Diretor) REFERENCES gestor_Diretor (id);

ALTER TABLE cabaz_semanal
ADD CONSTRAINT fk_artigo FOREIGN KEY (idArtigo) REFERENCES artigo (id);

ALTER TABLE cabaz_semanal
ADD CONSTRAINT fk_loja FOREIGN KEY (idLoja) REFERENCES loja (id);

ALTER TABLE cabaz_semanal
ADD CONSTRAINT fk_insignia FOREIGN KEY (idInsignia) REFERENCES insignia (id);