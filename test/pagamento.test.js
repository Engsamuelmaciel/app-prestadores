import test from "node:test";
import assert from "node:assert/strict";
import { ambiente } from "./ambiente.js";

test("formas de pagamento: salva, valida e aparece em /api/eu", async () => {
  const a = ambiente(), s = await a.criarConta("pg@teste.com"), put = corpo => a.chamar("/api/parametros/pagamento", { metodo: "PUT", sessao: s, corpo });
  assert.deepEqual((await a.chamar("/api/eu", { sessao: s })).dados.parametros.formas_pagamento, "pix,dinheiro,cartao");   // padrão
  assert.equal((await put({ formas: ["boleto", "pix"], parcelas_max: 6 })).status, 200);
  const p = (await a.chamar("/api/eu", { sessao: s })).dados.parametros; assert.equal(p.formas_pagamento, "pix,boleto"); assert.equal(p.parcelas_max, 6);
  for (const ruim of [{ formas: [] }, { formas: ["bitcoin"] }, { formas: ["pix"], parcelas_max: 13 }, { formas: ["pix"], parcelas_max: 0 }, {}]) assert.equal((await put(ruim)).status, 400);
  const outro = await a.criarConta("pg2@teste.com"); assert.equal((await a.chamar("/api/eu", { sessao: outro })).dados.parametros.formas_pagamento, "pix,dinheiro,cartao");   // não vaza para outro negócio
});
