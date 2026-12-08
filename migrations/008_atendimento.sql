-- Atendimento: anotações durante o serviço e vínculo do compromisso da agenda com o serviço.
CREATE TABLE servico_notas (
  id TEXT PRIMARY KEY,
  servico_id TEXT NOT NULL REFERENCES servicos(id),
  negocio_id TEXT NOT NULL REFERENCES negocios(id),
  texto TEXT NOT NULL,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_srv_notas ON servico_notas(servico_id, criado_em);
ALTER TABLE agenda_eventos ADD COLUMN servico_id TEXT;
