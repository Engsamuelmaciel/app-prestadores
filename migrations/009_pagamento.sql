-- Como o prestador recebe: formas aceitas e até quantas parcelas no cartão (usado no orçamento).
ALTER TABLE parametros ADD COLUMN formas_pagamento TEXT NOT NULL DEFAULT 'pix,dinheiro,cartao';
ALTER TABLE parametros ADD COLUMN parcelas_max INTEGER NOT NULL DEFAULT 1;
