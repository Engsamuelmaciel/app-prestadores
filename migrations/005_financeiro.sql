-- Financeiro (fatia 2). Centavos inteiros. O caixa (lancamentos) nunca é editado nem apagado: erro se corrige com ESTORNO.
CREATE TABLE contas (                              -- contas a receber / a pagar (cada parcela é uma linha)
  id TEXT PRIMARY KEY,
  negocio_id TEXT NOT NULL REFERENCES negocios(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('receber','pagar')),
  descricao TEXT NOT NULL,
  categoria TEXT NOT NULL DEFAULT '',
  cliente_id TEXT,
  cliente_nome TEXT NOT NULL DEFAULT '',
  cliente_whatsapp TEXT NOT NULL DEFAULT '',
  valor_centavos INTEGER NOT NULL CHECK (valor_centavos > 0),
  vencimento TEXT NOT NULL,
  grupo_id TEXT NOT NULL,                          -- todas as parcelas de uma mesma cobrança
  parcela_n INTEGER NOT NULL DEFAULT 1,
  parcela_total INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','paga','cancelada')),   -- atrasada é calculada pelo vencimento
  orcamento_id TEXT,
  pago_em TEXT,
  cancelado_motivo TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_contas ON contas(negocio_id, tipo, status, vencimento);
CREATE INDEX ix_contas_orc ON contas(negocio_id, orcamento_id);
CREATE TABLE lancamentos (                         -- caixa: dinheiro que realmente entrou ou saiu
  id TEXT PRIMARY KEY,
  negocio_id TEXT NOT NULL REFERENCES negocios(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('entrada','saida')),
  valor_centavos INTEGER NOT NULL CHECK (valor_centavos > 0),
  data TEXT NOT NULL,
  descricao TEXT NOT NULL,
  categoria TEXT NOT NULL DEFAULT '',
  forma TEXT NOT NULL DEFAULT 'outro',
  conta_id TEXT,                                   -- veio da baixa de uma conta
  estorno_de TEXT,                                 -- este lançamento desfaz aquele (tipo oposto, mesma data)
  motivo TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX ux_lanc_estorno ON lancamentos(estorno_de) WHERE estorno_de IS NOT NULL;   -- só dá para estornar uma vez
CREATE INDEX ix_lanc ON lancamentos(negocio_id, data);
