-- Contato do contador (para enviar o relatório do mês).
ALTER TABLE parametros ADD COLUMN contador_nome TEXT NOT NULL DEFAULT '';
ALTER TABLE parametros ADD COLUMN contador_email TEXT NOT NULL DEFAULT '';
ALTER TABLE parametros ADD COLUMN contador_whatsapp TEXT NOT NULL DEFAULT '';
