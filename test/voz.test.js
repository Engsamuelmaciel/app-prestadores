import test from "node:test";
import assert from "node:assert/strict";
import { interpretarFala, palavrasParaDigitos } from "../public/voz-parser.js";

test("voz: números por extenso e valores", () => {
  assert.equal(palavrasParaDigitos("dois mil e quinhentos"), "2500"); assert.equal(palavrasParaDigitos("vinte e cinco"), "25"); assert.equal(palavrasParaDigitos("10 mil"), "10000");
  assert.equal(interpretarFala("gastei oitenta e cinco reais de tinta").valorCentavos, 8500);
  assert.equal(interpretarFala("paguei 85 reais e 50 de material").valorCentavos, 8550);
  assert.equal(interpretarFala("recebi 1.250,00").valorCentavos, 125000);
});
test("voz: tipo, categoria, forma e dia", () => {
  const a = interpretarFala("Gastei 85 de tinta no pix ontem"); assert.deepEqual([a.tipo, a.categoria, a.forma, a.diasAtras, a.valorCentavos], ["saida", "Material", "pix", 1, 8500]);
  const b = interpretarFala("Recebi 350 do cliente em dinheiro"); assert.deepEqual([b.tipo, b.categoria, b.forma, b.valorCentavos], ["entrada", "Serviços", "dinheiro", 35000]);
  assert.equal(interpretarFala("coloquei 120 de gasolina").categoria, "Combustível");
  assert.ok(interpretarFala("gastei bastante").avisos.length >= 1);          // sem valor: pede para conferir
  assert.equal(interpretarFala("").tipo, null);
});

test("voz: 'no serviço que estou executando' marca o custo do serviço; frase longa vira a categoria", () => {
  const r = interpretarFala("lance para mim r$ 150 de alimentação e serviço que eu tô executando");
  assert.deepEqual([r.tipo, r.valorCentavos, r.categoria, r.noServico, r.descricao], ["saida", 15000, "Alimentação", true, "Alimentação"]);
  assert.equal(interpretarFala("gastei 40 de almoço").noServico, false);
});
