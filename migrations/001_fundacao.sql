-- Fatia 1: fundação e cadastros. Toda tabela de dados do prestador leva negocio_id.
CREATE TABLE negocios (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'teste',          -- teste | ativo | pausado (fatia 6)
  fim_teste TEXT,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE usuarios (
  id TEXT PRIMARY KEY,
  negocio_id TEXT NOT NULL REFERENCES negocios(id),
  email TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX ux_usuario_negocio ON usuarios(negocio_id);   -- 1 acesso por conta

CREATE TABLE sessoes (
  token_hash TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  negocio_id TEXT NOT NULL,
  csrf TEXT NOT NULL,
  expira_em INTEGER NOT NULL                      -- segundos desde 1970
);
CREATE INDEX ix_sessoes_usuario ON sessoes(usuario_id);

CREATE TABLE tentativas (                         -- limite de taxa: chave = e:<hash do e-mail> | i:<ip> | r:<ip>
  chave TEXT NOT NULL,
  quando INTEGER NOT NULL
);
CREATE INDEX ix_tentativas ON tentativas(chave, quando);

CREATE TABLE recuperacao_senha (
  token_hash TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  expira_em INTEGER NOT NULL,
  usado INTEGER NOT NULL DEFAULT 0
);

-- Valores em centavos inteiros; percentuais em centésimos de ponto (1000 = 10,00 %).
CREATE TABLE parametros (
  negocio_id TEXT PRIMARY KEY REFERENCES negocios(id),
  ganho_mensal_centavos INTEGER NOT NULL DEFAULT 0,
  horas_mes INTEGER NOT NULL DEFAULT 0,
  imposto_bp INTEGER NOT NULL DEFAULT 0,
  margem_bp INTEGER NOT NULL DEFAULT 0,
  configurado INTEGER NOT NULL DEFAULT 0,
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE clientes (
  id TEXT PRIMARY KEY,
  negocio_id TEXT NOT NULL REFERENCES negocios(id),
  nome TEXT NOT NULL,
  whatsapp TEXT NOT NULL DEFAULT '',              -- só dígitos, DDD + número
  endereco TEXT NOT NULL DEFAULT '',
  observacoes TEXT NOT NULL DEFAULT '',
  ativo INTEGER NOT NULL DEFAULT 1,               -- nada se apaga: arquiva
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_clientes ON clientes(negocio_id, ativo, nome);

CREATE TABLE categorias (
  id TEXT PRIMARY KEY,
  negocio_id TEXT NOT NULL REFERENCES negocios(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('entrada','saida','despesa_servico')),
  nome TEXT NOT NULL,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (negocio_id, tipo, nome)
);

CREATE TABLE catalogo_servicos (
  id TEXT PRIMARY KEY,
  negocio_id TEXT NOT NULL REFERENCES negocios(id),
  nome TEXT NOT NULL,
  preco_centavos INTEGER NOT NULL CHECK (preco_centavos >= 0),
  duracao_min INTEGER NOT NULL DEFAULT 0,
  custo_estimado_centavos INTEGER NOT NULL DEFAULT 0 CHECK (custo_estimado_centavos >= 0),
  categoria TEXT NOT NULL DEFAULT '',
  visivel_vitrine INTEGER NOT NULL DEFAULT 1,
  ativo INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_catalogo ON catalogo_servicos(negocio_id, ativo, nome);
