import test from "node:test";
import assert from "node:assert/strict";
import { ambiente } from "./ambiente.js";
import { dividirParcelas, somarMeses } from "../public/financeiro-modelo.js";

const hoje = (d = 0) => new Date(Date.now() - 3 * 3600e3 + d * 86400e3).toISOString().slice(0, 10);
const post = (a, s, c, corpo) => a.chamar(c, { metodo: "POST", sessao: s, corpo });
const lanc = (a, s, tipo, centavos, extra = {}) => post(a, s, "/api/lancamentos", { tipo, valor_centavos: centavos, data: hoje(), descricao: "Teste", categoria: tipo === "entrada" ? "Serviços" : "Material", forma: "pix", ...extra });
const painel = async (a, s) => (await a.chamar("/api/financeiro/painel", { sessao: s })).dados;

test("parcelas e meses: nenhum centavo se perde e o fim do mês é respeitado", () => {
  assert.deepEqual(dividirParcelas(10000, 3), [3334, 3333, 3333]);
  assert.equal(dividirParcelas(10001, 4).reduce((x, y) => x + y), 10001);
  assert.equal(somarMeses("2026-01-31", 1), "2026-02-28"); assert.equal(somarMeses("2026-01-31", 2), "2026-03-31");
  assert.equal(somarMeses("2028-01-31", 1), "2028-02-29"); assert.equal(somarMeses("2026-11-15", 3), "2027-02-15");
});

test("caixa: saldo e resultado do mês conferidos à mão; validações", async () => {
  const a = ambiente(), s = await a.criarConta("f1@teste.com");
  assert.equal((await lanc(a, s, "entrada", 50000)).status, 201); assert.equal((await lanc(a, s, "saida", 12000)).status, 201);
  const p = await painel(a, s);
  assert.equal(p.saldo_centavos, 38000); assert.equal(p.entradas_centavos, 50000); assert.equal(p.saidas_centavos, 12000); assert.equal(p.resultado_centavos, 38000);
  assert.deepEqual(p.categorias.saida, [{ categoria: "Material", valor_centavos: 12000 }]);
  assert.equal((await lanc(a, s, "entrada", 100, { data: hoje(1) })).status, 400);               // futuro
  assert.equal((await lanc(a, s, "entrada", 0)).status, 400); assert.equal((await lanc(a, s, "entrada", 100, { categoria: "Inventada" })).status, 400);
  assert.equal((await lanc(a, s, "entrada", 100, { forma: "cheque" })).status, 400); assert.equal((await lanc(a, s, "troca", 100)).status, 400);
  assert.equal((await lanc(a, s, "saida", 100, { categoria: "Serviços" })).status, 400);         // categoria de entrada em saída
});

test("conta a receber em 3 parcelas: baixa uma vez só; estorno reabre a conta e o resultado volta", async () => {
  const a = ambiente(), s = await a.criarConta("f2@teste.com");
  await lanc(a, s, "entrada", 50000);
  const c = await post(a, s, "/api/contas", { tipo: "receber", descricao: "Reforma", valor_centavos: 10000, parcelas: 3, vencimento: hoje(10), categoria: "Serviços" });
  assert.equal(c.status, 201);
  const lista = (await a.chamar("/api/contas?tipo=receber", { sessao: s })).dados.itens;
  assert.deepEqual(lista.map(x => x.valor_centavos), [3334, 3333, 3333]); assert.deepEqual(lista.map(x => x.parcela_n), [1, 2, 3]);
  assert.equal(lista[1].vencimento, somarMeses(hoje(10), 1));
  assert.equal((await painel(a, s)).receber.total, 10000);
  const b1 = await post(a, s, `/api/contas/${lista[0].id}/baixar`, { forma: "pix" }); assert.equal(b1.status, 200);
  assert.equal((await painel(a, s)).saldo_centavos, 53334);
  assert.equal((await post(a, s, `/api/contas/${lista[0].id}/baixar`, { forma: "pix" })).status, 409);       // não paga duas vezes
  assert.equal((await post(a, s, `/api/contas/${lista[0].id}/cancelar`, { motivo: "x" })).status, 409);
  const e = await post(a, s, `/api/lancamentos/${b1.dados.lancamento_id}/estornar`, { motivo: "Cliente devolveu" }); assert.equal(e.status, 200);
  const p = await painel(a, s);
  assert.equal(p.saldo_centavos, 50000); assert.equal(p.entradas_centavos, 50000);                           // estorno não infla entradas
  assert.equal((await a.chamar("/api/contas?tipo=receber&situacao=aberta", { sessao: s })).dados.itens.length, 3);   // reabriu
  assert.equal((await post(a, s, `/api/lancamentos/${b1.dados.lancamento_id}/estornar`, { motivo: "de novo" })).status, 409);
  assert.equal((await post(a, s, `/api/lancamentos/${e.dados.id}/estornar`, { motivo: "estorno do estorno" })).status, 409);
  assert.equal((await post(a, s, `/api/lancamentos/${b1.dados.lancamento_id}/estornar`, { motivo: "" })).status, 400);
  assert.equal((await post(a, s, `/api/contas/${lista[0].id}/baixar`, { forma: "dinheiro" })).status, 200);   // pode receber de novo
});

test("contas: atrasada é calculada; pagar vira saída; cancelar exige motivo; valor pequeno demais recusado", async () => {
  const a = ambiente(), s = await a.criarConta("f3@teste.com");
  await post(a, s, "/api/contas", { tipo: "pagar", descricao: "Aluguel da sala", valor_centavos: 80000, vencimento: hoje(-3), categoria: "Outras saídas" });
  await post(a, s, "/api/contas", { tipo: "receber", descricao: "Troca de fiação", valor_centavos: 25000, vencimento: hoje(-1) });
  const at = (await a.chamar("/api/contas?situacao=atrasada", { sessao: s })).dados.itens; assert.equal(at.length, 2); assert.equal(at[0].situacao, "atrasada");
  const p = await painel(a, s); assert.equal(p.pagar.atrasado, 80000); assert.equal(p.receber.qtd_atrasada, 1);
  assert.equal(p.proximos.length, 2);
  const pg = at.find(x => x.tipo === "pagar");
  await post(a, s, `/api/contas/${pg.id}/baixar`, { forma: "pix" });
  assert.equal((await painel(a, s)).saldo_centavos, -80000);
  const rc = at.find(x => x.tipo === "receber");
  assert.equal((await post(a, s, `/api/contas/${rc.id}/cancelar`, {})).status, 400);
  assert.equal((await post(a, s, `/api/contas/${rc.id}/cancelar`, { motivo: "Cliente desistiu" })).status, 200);
  assert.equal((await post(a, s, `/api/contas/${rc.id}/baixar`, { forma: "pix" })).status, 409);
  assert.equal((await post(a, s, "/api/contas", { tipo: "pagar", descricao: "x", valor_centavos: 2, parcelas: 3, vencimento: hoje() })).status, 400);
  assert.equal((await post(a, s, "/api/contas", { tipo: "pagar", descricao: "x", valor_centavos: 100, parcelas: 61, vencimento: hoje() })).status, 400);
});

test("orçamento aprovado vira contas a receber (uma vez); não aprovado é recusado", async () => {
  const a = ambiente(), s = await a.criarConta("f4@teste.com");
  const o = await post(a, s, "/api/orcamentos", { titulo: "Pintura", itens: [{ descricao: "Mão de obra", qtd_centi: 100, valor_unit_centavos: 90000 }], validade: hoje(10), cliente_nome: "Maria" });
  assert.equal((await post(a, s, "/api/contas", { orcamento_id: o.dados.id, parcelas: 2, vencimento: hoje(5) })).status, 409);   // rascunho
  await post(a, s, `/api/orcamentos/${o.dados.id}/enviar`, {}); await post(a, s, `/api/orcamentos/${o.dados.id}/resposta`, { status: "aprovado" });
  const r = await post(a, s, "/api/contas", { orcamento_id: o.dados.id, parcelas: 2, vencimento: hoje(5) }); assert.equal(r.status, 201);
  const it = (await a.chamar("/api/contas?tipo=receber", { sessao: s })).dados.itens;
  assert.deepEqual(it.map(x => x.valor_centavos), [45000, 45000]); assert.equal(it[0].cliente_nome, "Maria"); assert.equal(it[0].descricao, "Pintura");
  assert.equal((await post(a, s, "/api/contas", { orcamento_id: o.dados.id, parcelas: 1, vencimento: hoje(5) })).status, 409);   // já gerou
  assert.equal((await a.chamar("/api/orcamentos/" + o.dados.id, { sessao: s })).dados.cobrancas, 2);
});

test("relatório, CSV (anti-fórmula) e isolamento entre negócios", async () => {
  const a = ambiente(), A = await a.criarConta("fa@teste.com"), B = await a.criarConta("fb@teste.com");
  await lanc(a, A, "entrada", 30000, { descricao: "=SOMA(1;2)", categoria: "Serviços", forma: "dinheiro" }); await lanc(a, A, "saida", 5050, { descricao: 'Tinta "premium"; 2 latas' });
  const r = (await a.chamar(`/api/financeiro/relatorio?de=${hoje(-1)}&ate=${hoje()}`, { sessao: A })).dados;
  assert.equal(r.entradas_centavos, 30000); assert.equal(r.saidas_centavos, 5050); assert.equal(r.resultado_centavos, 24950);
  assert.equal(r.por_forma.find(f => f.forma === "dinheiro").entradas_centavos, 30000);
  assert.equal((await a.chamar(`/api/financeiro/relatorio?de=2020-01-01&ate=2026-12-31`, { sessao: A })).status, 400);       // > 366 dias
  const csv = await a.chamar(`/api/financeiro/csv?de=${hoje(-1)}&ate=${hoje()}`, { sessao: A });
  const t = csv.dados;   // o leitor de texto descarta o BOM; o arquivo real leva \ufeff para o Excel abrir os acentos
  assert.match(csv.headers.get("content-disposition"), /attachment; filename="caixa-/);
  assert.ok(t.startsWith("Data;Tipo;Valor (R$)")); assert.ok(t.includes("'=SOMA(1;2)") || t.includes('"\'=SOMA(1;2)"')); assert.ok(t.includes("300,00")); assert.ok(t.includes('"Tinta ""premium""; 2 latas"')); assert.ok(t.includes("50,50"));
  const l = (await a.chamar("/api/lancamentos?mes=" + hoje().slice(0, 7), { sessao: A })).dados.itens[0];
  await (post(a, A, "/api/contas", { tipo: "receber", descricao: "X", valor_centavos: 1000, vencimento: hoje() }));
  const cid = (await a.chamar("/api/contas", { sessao: A })).dados.itens[0].id;
  assert.equal((await post(a, B, `/api/contas/${cid}/baixar`, {})).status, 404); assert.equal((await post(a, B, `/api/lancamentos/${l.id}/estornar`, { motivo: "x" })).status, 404);
  assert.equal((await a.chamar("/api/contas", { sessao: B })).dados.itens.length, 0); assert.equal((await painel(a, B)).saldo_centavos, 0);
});
