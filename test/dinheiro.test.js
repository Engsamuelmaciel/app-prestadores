import test from "node:test";
import assert from "node:assert/strict";
import { paraCentavos, paraBp, valorHora, reaisParaCampo } from "../public/dinheiro.js";

test("paraCentavos aceita o padrão brasileiro e o ponto", () => {
  const casos = { "1.234,56": 123456, "1234,5": 123450, "1234.56": 123456, "50": 5000, "R$ 12,00": 1200, "0,99": 99, "1.000": 100000, "12.5": 1250 };
  for (const [entrada, esperado] of Object.entries(casos)) assert.equal(paraCentavos(entrada), esperado, entrada);
});
test("paraCentavos recusa lixo, negativo e centésimos a mais", () => {
  for (const x of ["", "abc", "-5", "1,234", "1,2,3", null, "1e5"]) assert.equal(paraCentavos(x), null, String(x));
});
test("percentual em centésimos de ponto", () => {
  assert.equal(paraBp("10"), 1000); assert.equal(paraBp("10,5 %"), 1050); assert.equal(paraBp("0"), 0);
  assert.equal(paraBp("10,555"), null); assert.equal(paraBp("-1"), null);
});
// Contas conferidas à mão: 5.000,00 ÷ 100 h = 50,00/h; 3.000,00 ÷ 160 h = 18,75/h; 4.321,00 ÷ 176 h = 24,5511... = 24,55/h
test("valor da hora = ganho mensal ÷ horas produtivas", () => {
  assert.equal(valorHora(500000, 100), 5000);
  assert.equal(valorHora(300000, 160), 1875);
  assert.equal(valorHora(432100, 176), 2455);
  assert.equal(valorHora(500000, 0), 0);
});
test("reaisParaCampo", () => assert.equal(reaisParaCampo(123450), "1234,50"));
