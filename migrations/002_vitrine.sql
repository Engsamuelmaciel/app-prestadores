-- Vitrine (página pública por link): um rascunho e uma versão publicada por negócio.
CREATE TABLE vitrines (
  negocio_id TEXT PRIMARY KEY REFERENCES negocios(id),
  slug TEXT NOT NULL UNIQUE,
  rascunho TEXT NOT NULL,            -- JSON já saneado (public/vitrine-modelo.js)
  publicado TEXT,                    -- JSON publicado; NULL = fora do ar
  publicado_em TEXT,
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
