-- Como o prestador recebe (Pix e dados bancários que o cliente vê no orçamento), controle do MEI e link de avaliação.
CREATE TABLE recebimento (
  negocio_id TEXT PRIMARY KEY REFERENCES negocios(id),
  pix_tipo TEXT NOT NULL DEFAULT '',          -- cpf, cnpj, telefone, email, aleatoria
  pix_chave TEXT NOT NULL DEFAULT '',
  pix_nome TEXT NOT NULL DEFAULT '',          -- nome do recebedor (até 25 letras, vai no código Pix)
  pix_cidade TEXT NOT NULL DEFAULT '',        -- até 15 letras
  banco TEXT NOT NULL DEFAULT '',
  agencia TEXT NOT NULL DEFAULT '',
  conta TEXT NOT NULL DEFAULT '',
  conta_tipo TEXT NOT NULL DEFAULT '',        -- corrente, poupanca, pagamento
  titular TEXT NOT NULL DEFAULT '',
  documento TEXT NOT NULL DEFAULT '',         -- CPF/CNPJ do titular
  link_pagamento TEXT NOT NULL DEFAULT '',    -- link de cobrança (Mercado Pago, InfinitePay etc.), opcional
  instrucoes TEXT NOT NULL DEFAULT '',
  link_avaliacao TEXT NOT NULL DEFAULT '',    -- link de avaliação do Google (uso interno, não aparece no orçamento)
  mei_ativo INTEGER NOT NULL DEFAULT 0,
  mei_abertura TEXT NOT NULL DEFAULT '',      -- AAAA-MM-DD, só se abriu o MEI neste ano
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
