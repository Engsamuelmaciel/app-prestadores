-- Imagens da página (logo, capa, galeria) e fotos de pedidos; pedidos de orçamento vindos da vitrine.
CREATE TABLE imagens (
  id TEXT PRIMARY KEY,                           -- 32 hex aleatórios (128 bits); a chave no R2 é negocio_id/id
  negocio_id TEXT NOT NULL REFERENCES negocios(id),
  uso TEXT NOT NULL,                             -- pagina | pedido
  tipo TEXT NOT NULL,                            -- jpeg | png
  bytes INTEGER NOT NULL,
  pedido_id TEXT,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_imagens ON imagens(negocio_id, uso, criado_em);

CREATE TABLE pedidos_orcamento (
  id TEXT PRIMARY KEY,
  negocio_id TEXT NOT NULL REFERENCES negocios(id),
  nome TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  descricao TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'novo',           -- novo | visto | convertido | descartado (nada é apagado)
  cliente_id TEXT,
  chave TEXT NOT NULL,                           -- idempotência: clique duplo devolve o mesmo pedido
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (negocio_id, chave)
);
CREATE INDEX ix_pedidos ON pedidos_orcamento(negocio_id, status, criado_em);
