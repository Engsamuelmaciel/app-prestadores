-- Serviços e lucro (fatia 4, parte 2). Centavos inteiros. Nada de serviço é apagado: cancelar guarda o motivo.
CREATE TABLE servicos (
  id TEXT PRIMARY KEY,
  negocio_id TEXT NOT NULL REFERENCES negocios(id),
  codigo TEXT NOT NULL,                              -- SRV-AAAA-NNNN
  titulo TEXT NOT NULL,
  origem TEXT NOT NULL CHECK (origem IN ('tabela','orcamento','avulso')),
  orcamento_id TEXT,
  catalogo_id TEXT,
  cliente_id TEXT,
  cliente_nome TEXT NOT NULL DEFAULT '',
  cliente_whatsapp TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'agendado' CHECK (status IN ('agendado','andamento','concluido','cancelado')),
  valor_combinado_centavos INTEGER NOT NULL CHECK (valor_combinado_centavos >= 0),
  imposto_bp INTEGER NOT NULL DEFAULT 0,             -- imposto do prestador no dia em que o serviço nasceu
  data_prevista TEXT,
  valor_final_centavos INTEGER,                      -- faturado (preenchido ao concluir)
  concluido_em TEXT,
  motivo TEXT NOT NULL DEFAULT '',
  observacoes TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (negocio_id, codigo)
);
CREATE UNIQUE INDEX ux_srv_orc ON servicos(orcamento_id) WHERE orcamento_id IS NOT NULL AND status <> 'cancelado';   -- um serviço ativo por orçamento
CREATE INDEX ix_srv ON servicos(negocio_id, status, criado_em);
CREATE TABLE servico_custos (
  id TEXT PRIMARY KEY,
  servico_id TEXT NOT NULL REFERENCES servicos(id),
  negocio_id TEXT NOT NULL REFERENCES negocios(id),
  ordem INTEGER NOT NULL DEFAULT 0,
  descricao TEXT NOT NULL,
  categoria TEXT NOT NULL DEFAULT '',
  previsto_centavos INTEGER NOT NULL DEFAULT 0,
  real_centavos INTEGER,                             -- vazio até ser pago ou o serviço ser concluído
  pago INTEGER NOT NULL DEFAULT 0,
  lancamento_id TEXT
);
CREATE INDEX ix_srv_custos ON servico_custos(servico_id);
ALTER TABLE contas ADD COLUMN servico_id TEXT;       -- conta criada ao concluir um serviço
CREATE INDEX ix_contas_srv ON contas(negocio_id, servico_id);
