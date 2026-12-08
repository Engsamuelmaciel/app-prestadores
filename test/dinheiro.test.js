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

import { paraMinutos, calcular, lucroDoPreco, veredito, variacoes } from "../public/dinheiro.js";
test("horas viram minutos", () => { assert.equal(paraMinutos("3"), 180); assert.equal(paraMinutos("2,5"), 150); assert.equal(paraMinutos("0,25"), 15); assert.equal(paraMinutos("-1"), null); assert.equal(paraMinutos("abc"), null); });
// Conferido à mão: hora R$ 50,00; 3 h = 150,00; material 80,00; deslocamento 20,00 -> custo 250,00. Imposto 6 %, margem 20 %.
// mínimo = 250 ÷ 0,94 = 265,957… -> 265,96;  sugerido = 250 ÷ 0,74 = 337,837… -> 337,84
const E = { valorHoraC: 5000, minutos: 180, materiais: 8000, deslocamento: 2000, outros: 0, impostoBp: 600, margemBp: 2000 };
test("calculadora: custo, preço mínimo e sugerido", () => {
  const c = calcular(E);
  assert.equal(c.maoDeObra, 15000); assert.equal(c.custo, 25000); assert.equal(c.minimo, 26596); assert.equal(c.sugerido, 33784);
  assert.equal(calcular({ ...E, minutos: 150 }).maoDeObra, 12500);                    // 2,5 h
});
test("calculadora: lucro e margem do preço cobrado (imposto 6 % de 337,84 = 20,27)", () => {
  const r = lucroDoPreco(33784, 25000, 600);
  assert.equal(r.imposto, 2027); assert.equal(r.lucro, 6757); assert.equal(r.margemBp, 2000);
  assert.equal(lucroDoPreco(26596, 25000, 600).lucro, 26596 - 1596 - 25000);          // no mínimo o lucro é ~0
  assert.ok(lucroDoPreco(20000, 25000, 600).lucro < 0);                               // prejuízo aparece negativo
});
test("calculadora: veredito verde, amarelo, vermelho", () => {
  assert.equal(veredito(33784, 26596, 33784), "verde"); assert.equal(veredito(40000, 26596, 33784), "verde");
  assert.equal(veredito(30000, 26596, 33784), "amarelo"); assert.equal(veredito(26596, 26596, 33784), "amarelo");
  assert.equal(veredito(26595, 26596, 33784), "vermelho");
});
test("calculadora: imposto + margem >= 100 % bloqueia; custo zero não quebra", () => {
  assert.ok(calcular({ ...E, impostoBp: 6000, margemBp: 4000 }).bloqueado);
  const z = calcular({ valorHoraC: 5000, minutos: 0, impostoBp: 0, margemBp: 2000 }); assert.equal(z.minimo, 0); assert.equal(z.sugerido, 0);
});
// Onde melhorar, à mão com preço 337,84: material -10 % = -8,00 de custo = +8,00 de lucro; horas -10 % (2,7 h = 135,00) = +15,00;
// preço +10 % = 371,62 -> imposto 22,30 -> lucro 99,32 (era 67,57) = +31,75
test("onde melhorar: variação de 10 %", () => {
  const v = Object.fromEntries(variacoes(E, 33784).map(x => [x.campo + x.rotulo, x.delta]));
  assert.equal(v.materiaismenos, 800); assert.equal(v.horasmenos, 1500); assert.equal(v.materiaismais, -800);
  assert.equal(v.precomais, 3175);
  assert.ok(v.precomenos < 0);
});

import { lucro as lucroSrv, deixouDeGanhar } from "../public/servico-modelo.js";
test("lucro do serviço e quanto deixou de ganhar (conferido à mão)", () => {
  // valor 1.000,00, imposto 6% = 60,00, custos 350,00 -> lucro 590,00 -> margem 59%
  assert.deepEqual(lucroSrv(100000, 600, 35000), { imposto: 6000, lucro: 59000, margemBp: 5900 });
  assert.deepEqual(lucroSrv(0, 600, 5000), { imposto: 0, lucro: -5000, margemBp: 0 });                 // prejuízo sem divisão por zero
  assert.deepEqual(deixouDeGanhar({ combinado: 100000, final: 90000, previsto: 30000, real: 38000, naoRecebido: 20000, recusados: 5000 }),
    { desconto: 10000, custoAcima: 8000, naoRecebido: 20000, recusados: 5000, total: 43000 });
  assert.equal(deixouDeGanhar({ combinado: 100000, final: 120000, previsto: 30000, real: 25000 }).total, 0);   // ganhou a mais / gastou menos: nada perdido
});

import { horaDeTrabalho } from "../public/dinheiro.js";
test("horaDeTrabalho: 5 dias x 8 h x 70% = 121 h; (5000+800)/121", () => {
  const r = horaDeTrabalho({ liquido: 500000, custosFixos: 80000, dias: 5, horasDia: 8, aproveitamentoPct: 70 });
  assert.equal(r.horasMes, 121); assert.equal(r.necessario, 580000); assert.equal(r.valorHoraC, Math.round(580000 / 121));
});

import { horaDoServico } from "../public/dinheiro.js";
test("horaDoServico: R$100 em 2 h com R$20 de custo => bruta 50, líquida 40", () => {
  const r = horaDoServico({ valor: 10000, custos: 2000, minutos: 120, impostoBp: 0 });
  assert.equal(r.brutaC, 5000); assert.equal(r.liquidaC, 4000);
});
