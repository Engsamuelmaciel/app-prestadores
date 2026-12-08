-- Serviços recorrentes: compromissos criados juntos compartilham o grupo_id (para cancelar "este e os próximos").
ALTER TABLE agenda_eventos ADD COLUMN grupo_id TEXT;

-- Fotos do serviço (antes/depois): ficam privadas; o prestador escolhe quais copiar para a galeria da página.
ALTER TABLE imagens ADD COLUMN servico_id TEXT;
ALTER TABLE imagens ADD COLUMN momento TEXT NOT NULL DEFAULT '';
ALTER TABLE imagens ADD COLUMN copia_id TEXT;
