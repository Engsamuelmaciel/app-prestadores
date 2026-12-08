-- Agenda do prestador (fatia 4, parte 1). Nada é apagado: cancelar guarda o motivo.
CREATE TABLE agenda_eventos (
  id TEXT PRIMARY KEY,
  negocio_id TEXT NOT NULL REFERENCES negocios(id),
  tipo TEXT NOT NULL DEFAULT 'servico' CHECK (tipo IN ('servico','bloqueio')),
  titulo TEXT NOT NULL,
  cliente_id TEXT,
  cliente_nome TEXT NOT NULL DEFAULT '',
  cliente_whatsapp TEXT NOT NULL DEFAULT '',
  orcamento_id TEXT,
  data TEXT NOT NULL,                              -- AAAA-MM-DD
  hora TEXT NOT NULL,                              -- HH:MM
  duracao_min INTEGER NOT NULL CHECK (duracao_min BETWEEN 5 AND 1440),
  local TEXT NOT NULL DEFAULT '',
  observacoes TEXT NOT NULL DEFAULT '',
  valor_centavos INTEGER NOT NULL DEFAULT 0,       -- valor combinado (opcional)
  status TEXT NOT NULL DEFAULT 'agendado' CHECK (status IN ('agendado','concluido','faltou','cancelado')),
  motivo TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_agenda ON agenda_eventos(negocio_id, data, hora);
