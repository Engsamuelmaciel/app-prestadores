-- Orçamentos (fatia 3). Valores em centavos; quantidade em centésimos (1,5 = 150). Nada é apagado.
CREATE TABLE orcamentos (
  id TEXT PRIMARY KEY,
  negocio_id TEXT NOT NULL REFERENCES negocios(id),
  codigo TEXT NOT NULL,                          -- ORC-AAAA-NNNN
  versao INTEGER NOT NULL DEFAULT 1,
  anterior_id TEXT,                              -- versão que originou esta
  cliente_id TEXT,
  cliente_nome TEXT NOT NULL DEFAULT '',
  cliente_whatsapp TEXT NOT NULL DEFAULT '',
  titulo TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'rascunho',       -- rascunho | enviado | aprovado | recusado (expirado é calculado pela validade)
  desconto_centavos INTEGER NOT NULL DEFAULT 0,
  total_centavos INTEGER NOT NULL DEFAULT 0,
  custo_centavos INTEGER NOT NULL DEFAULT 0,     -- custo previsto (da calculadora), uso interno
  imposto_bp INTEGER NOT NULL DEFAULT 0,
  validade TEXT NOT NULL,                        -- AAAA-MM-DD
  observacoes TEXT NOT NULL DEFAULT '',
  condicoes TEXT NOT NULL DEFAULT '',
  pedido_id TEXT,
  token_hash TEXT,                               -- link do cliente: só o hash fica guardado
  enviado_em TEXT,
  respondido_em TEXT,
  resposta_por TEXT,                             -- cliente | prestador
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (negocio_id, codigo)
);
CREATE UNIQUE INDEX ux_orc_token ON orcamentos(token_hash) WHERE token_hash IS NOT NULL;
CREATE INDEX ix_orc ON orcamentos(negocio_id, status, criado_em);
CREATE TABLE orcamento_itens (
  id TEXT PRIMARY KEY,
  orcamento_id TEXT NOT NULL REFERENCES orcamentos(id),
  negocio_id TEXT NOT NULL,
  ordem INTEGER NOT NULL,
  descricao TEXT NOT NULL,
  qtd_centi INTEGER NOT NULL,
  valor_unit_centavos INTEGER NOT NULL
);
CREATE INDEX ix_orc_itens ON orcamento_itens(orcamento_id, ordem);
