# PromoScanner — Standards de Desenvolvimento, Arquitetura e Contexto de Negócio

Este documento estabelece os **padrões técnicos, arquitetura, regras de negócio e histórico de desenvolvimentos** do ecossistema **PromoScanner / Cabaz Semanal Pingo Doce**. Deve ser consultado por qualquer agente ou programador antes de realizar alterações para garantir continuidade técnica e integridade operacional.

---

## 1. Visão Geral do Sistema e Infraestrutura

O **PromoScanner** é a plataforma de inteligência de preços e recolha em loja para o Pingo Doce. Permite aos shoppers recolher e validar preços prateleira e promocionais nos concorrentes (Continente, Mercadona, Lidl, Aldi, Auchan, Intermarché), convertendo-os proporcionalmente às quantidades de referência Pingo Doce.

### Stack Tecnológica
* **Frontend Mobile**: React Native / Expo (SDK 52), Expo Router, TypeScript / JavaScript, AsyncStorage + SQLite (modo offline e cache persistente).
* **Backend**: Spring Boot 3.2.0 (Java 17), Spring Data JPA, Spring Security (JWT HS256), Hibernate ORM, Apache POI (exportação de relatórios Excel).
* **Base de Dados**: PostgreSQL 15 / 16 em contentor Docker (`postgres_pingodoce`).
* **Servidor de Produção**:
  * IP: `165.227.173.57` (DigitalOcean)
  * Utilizador SSH: `root`
  * Diretório da aplicação: `/home/app`
  * Contentores Docker:
    * `spring_pingodoce` (Porta 8080:8080)
    * `postgres_pingodoce` (Porta interna 5432, mapeada 127.0.0.1:5433)
    * `pvp-postgres` (PostgreSQL 16 para histórico de preços)

---

## 2. Modelo de Dados & Tabelas Críticas

### 2.1. `cabaz_semanal` (Catálogo Mestre da Semana)
Armazena a grelha de artigos a recolher na semana ativa.
* `semana` (VARCHAR): Ex.: `202641`.
* `codigo_artigo` (VARCHAR): Código SAP do artigo Pingo Doce.
* `descricao_artigo` (VARCHAR): Descrição do material Pingo Doce.
* `tipo_marca` (VARCHAR): Classificação da marca (`PROPRIA`, `FORNECEDOR`, `Perecível`, `Primeiro Preço`).
* `quantidade_liquida` (VARCHAR/NUMERIC): Conteúdo líquido de referência Pingo Doce ($Q_{pd}$).
* `umv` (VARCHAR): Unidade de Medida de Venda (`UN`, `KG`, `L`, etc.).
* Hierarquia mercadológica: `codigo_area`, `descricao_area`, `codigo_divisao`, `descricao_divisao`, `codigo_familia`, `descricao_familia`, `codigo_sub_categoria`, `descricao_sub_categoria`.

### 2.2. `artigos_concorrencia` (Relações MPP)
Mapeia o artigo Pingo Doce ao artigo homólogo de cada concorrente.
* `insignia` (VARCHAR): Ex.: `CONTINENTE`, `MERCADONA`, `LIDL`, `ALDI`, `AUCHAN`, `INTERMARCHE`.
* `codigo_artigo` (VARCHAR): Código Pingo Doce associado.
* `descricao_artigo_concorrente` (VARCHAR): Descrição real do material no concorrente.
* `quantidade_liquida` (NUMERIC): Quantidade do concorrente ($Q_{conc}$).
* `quantidade_liquida_pd` (NUMERIC): Quantidade de referência Pingo Doce ($Q_{pd}$).
* `fator_conversao` (NUMERIC): Fator multiplicativo se aplicável.

### 2.3. `artigos_ean` (Mapeamento de Código de Barras)
Mapeia todos os códigos de barras (EANs concorrentes e internos) ao `codigo_artigo` Pingo Doce.

### 2.4. `cabaz_recolha` (Registo das Recolhas em Loja)
Registo de cada leitura efetuada pelo shopper.
* `user_id`, `loja_insignia_id`, `semana`, `codigo_artigo`.
* `preco_regular` (NUMERIC 38,2): Preço regular de prateleira recolhido.
* `preco_promocao` (NUMERIC 38,2): Preço promocional (ou preço regular se não houver promoção).
* `tem_promocao` (BOOLEAN): `true` se existe promoção real; `false` se preço normal.
* `preco_convertido` (NUMERIC 38,2): Preço regular convertido para a quantidade de referência PD.
* `preco_promo_convertido` (NUMERIC 38,2): Preço promocional convertido para a quantidade PD.
* `peso_variavel` (BOOLEAN): Artigo vendido a peso ou embalagem de peso variável.
* `sem_etiqueta` (BOOLEAN): Artigo sem etiqueta na loja.
* `tipo_marca`, `conteudo_liquido`, `umv`, `observacoes`.
* `recolhido` (BOOLEAN), `data_recolha` (TIMESTAMP), `dia_recolha` (VARCHAR).

---

## 3. Regras de Negócio Fundamentais

### 3.1. Cálculo de Preço Convertido ($P_{conv}$)
A conversão iguala o preço do concorrente à quantidade de embalagem do Pingo Doce:
$$P_{convertido} = P_{concorrente} \times \left(\frac{Q_{pingo\_doce}}{Q_{concorrente}}\right)$$

* **Peso Variável (`peso_variavel = true`)**:
  Se o shopper preencher a quantidade real pesada na balança, essa quantidade sobrepõe-se a $Q_{conc}$ para obter o preço unitário real convertido.
* **Unidades de Medida**:
  Todas as conversões normalizam Gramas $\rightarrow$ Kg e Mililitros $\rightarrow$ Litros antes da divisão.
* **Arredondamento**: `BigDecimal.setScale(2, RoundingMode.HALF_UP)`.

### 3.2. Regra de Gravação de Preço Promocional sem Promoção
Quando o shopper submete um artigo sem promoção (`tem_promocao = false` ou sem preço promo preenchido):
* `preco_promocao` é gravado com o valor de `preco_regular`.
* `preco_promo_convertido` é gravado com o valor de `preco_convertido`.
* `tem_promocao` permanece `false` (para auditoria e relatórios saberem que não foi uma campanha promocional ativa).

### 3.3. Classificação de Marcas (`tipo_marca`)
A base de dados e a app utilizam 4 categorias oficiais:
1. **`FORNECEDOR`**: Marcas industriais de fabricante geral (ex.: Danone, Nestlé, Coca-Cola).
2. **`PROPRIA`**: Marca própria Pingo Doce padrão.
3. **`Perecível`**: Frescos de peso/talho/peixaria/frutas/legumes sem marca industrial.
4. **`Primeiro Preço`**: Marcas de entrada / 1º preço do sortido Pingo Doce (ex.: Rodanov, Stop, Supreme, Melissa, Dorita, Mesa Portugal, Bispol, Mundusdog).

### 3.4. Artigos Sem EAN / Balcão de Perecíveis
Artigos perecíveis vendidos a granel ou sem código de barras concorrente têm o formulário desbloqueado para inserção direta de preço e peso pelo shopper através da navegação na árvore mercadológica.

### 3.5. Criação de Novos Artigos em Loja (`newProduct`)
Ao adicionar manualmente um novo artigo via aplicação (leitura de novo EAN ou botão de adição):
* **Campos Obrigatórios**: Nome do Produto, Preço (Prateleira ou Promoção), Tipo de Marca, Conteúdo Líquido e UMV.
* **Campo Opcional**: `observacoes` é estritamente **opcional**, permitindo ao shopper submeter sem ter de escrever notas se não houver nada a apontar.

---

## 4. Procedimentos de Build e Deploy

### 4.1. Sincronização e Recompilação do Backend
1. **Ficheiro de controlo principal**:
   * `PromoScanner/backend/src/main/java/com/promoscanner/controller/CabazSemanalController.java`
   * Deve ser mantido em sincronia com a cópia de raiz `CabazSemanalController.java`.
2. **Transferir para o servidor**:
   ```bash
   scp PromoScanner/backend/src/main/java/com/promoscanner/controller/CabazSemanalController.java root@165.227.173.57:/home/app/backend/src/main/java/com/promoscanner/controller/CabazSemanalController.java
   ```
3. **Recompilar e Reiniciar o Contentor**:
   ```bash
   ssh root@165.227.173.57 "cd /home/app && docker compose up -d --build backend"
   ```
4. **Verificar Estado e Logs**:
   ```bash
   ssh root@165.227.173.57 "docker logs --tail 30 spring_pingodoce"
   ```

### 4.2. Operações na Base de Dados
Para executar queries ou scripts SQL diretamente no Postgres:
```bash
ssh root@165.227.173.57 "docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c '<QUERY>'"
```

---

## 5. Checklist para Desenvolvimentos Futuros

Sempre que uma nova funcionalidade envolver campos de produto ou recolha:

- [ ] **1. Schema PostgreSQL**: Alterar tabelas `cabaz_semanal` e `cabaz_recolha` com tipo de dados e valor por defeito.
- [ ] **2. Entidades JPA**: Atualizar `CabazSemanal.java` e `CabazRecolha.java` com getters e setters.
- [ ] **3. Repositório Spring**: Atualizar projeções das queries nativas em `CabazSemanalRepository.java` (índices ordinais de retorno).
- [ ] **4. DTO**: Atualizar `CabazSemanalDTO.java`.
- [ ] **5. Mapper & Controller**: Atualizar `mapToDTO(...)` e `saveOrUpdateRecolhaAtomic(...)` em `CabazSemanalController.java`.
- [ ] **6. Exportação Excel**: Atualizar índices e colunas em `ExcelExportService.java`.
- [ ] **7. Frontend Mobile**: Atualizar `offlineService.js`, `useFormScan.ts`, e ecrãs `formScan.tsx` / `listOfProducts.tsx`.
- [ ] **8. Testes Live**: Submeter pedido de teste via API e validar persistência no PostgreSQL antes de dar a tarefa por terminada.

---

## 6. Ciclo Semanal e Gestão de Semanas
* **Formato**: Formato `YYYYWW` (ex: `202642` para a semana 42 de 2026).
* **Descoberta na App**: O endpoint `/api/cabaz/semanas` devolve todas as semanas com artigos em `cabaz_semanal`. A app mobile seleciona por defeito a semana mais recente.
* **Integridade Referencial**: A tabela `cabaz_recolha` tem a restrição de unicidade `unique_recolha UNIQUE (user_id, loja_insignia_id, codigo_artigo, semana)`, permitindo histórico multi-semanal por utilizador, loja e artigo.
