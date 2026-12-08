import test from "node:test";
import assert from "node:assert/strict";
import { ambiente } from "./ambiente.js";

const hoje = (d = 0) => new Date(Date.now() - 3 * 3600e3 + d * 86400e3).toISOString().slice(0, 10);
const post = (a, s, c, corpo) => a.chamar(c, { metodo: "POST", sessao: s, corpo });

test("início: números do painel conferidos à mão e isolados por negócio", async () => {
  const a = ambiente(), s = await a.criarConta("i1@teste.com"), B = await a.criarConta("i2@teste.com");
  const vazio = (await a.chamar("/api/inicio", { sessao: s })).dados;
  assert.equal(vazio.financeiro.saldo_centavos, 0); assert.equal(vazio.agenda.hoje.length, 0); assert.equal(vazio.orcamentos.aguardando.qtd, 0);
  await post(a, s, "/api/lancamentos", { tipo: "entrada", valor_centavos: 80000, data: hoje(), descricao: "A", categoria: "Serviços", forma: "pix" });
  await post(a, s, "/api/lancamentos", { tipo: "saida", valor_centavos: 15000, data: hoje(), descricao: "B", categoria: "Material", forma: "pix" });
  await post(a, s, "/api/contas", { tipo: "receber", descricao: "Atrasada", valor_centavos: 30000, vencimento: hoje(-2) });
  await post(a, s, "/api/contas", { tipo: "receber", descricao: "Em breve", valor_centavos: 12000, vencimento: hoje(3) });
  await post(a, s, "/api/contas", { tipo: "pagar", descricao: "Aluguel", valor_centavos: 50000, vencimento: hoje(-1) });
  await post(a, s, "/api/agenda", { titulo: "Tarde", data: hoje(), hora: "15:00", duracao_min: 60 }); await post(a, s, "/api/agenda", { titulo: "Cedo", data: hoje(), hora: "08:00", duracao_min: 60 });
  await post(a, s, "/api/agenda", { titulo: "Amanhã", data: hoje(1), hora: "10:00", duracao_min: 60 });
  const o = (await post(a, s, "/api/orcamentos", { titulo: "Pintura", itens: [{ descricao: "x", qtd_centi: 100, valor_unit_centavos: 90000 }], validade: hoje(2) })).dados.id;
  await post(a, s, `/api/orcamentos/${o}/enviar`, {});
  const o2 = (await post(a, s, "/api/orcamentos", { titulo: "Reforma", itens: [{ descricao: "x", qtd_centi: 100, valor_unit_centavos: 40000 }], validade: hoje(20) })).dados.id;
  await post(a, s, `/api/orcamentos/${o2}/enviar`, {}); await post(a, s, `/api/orcamentos/${o2}/resposta`, { status: "aprovado" });
  const d = (await a.chamar("/api/inicio", { sessao: s })).dados;
  assert.equal(d.financeiro.saldo_centavos, 65000); assert.equal(d.financeiro.entradas_centavos, 80000); assert.equal(d.financeiro.resultado_centavos, 65000);
  assert.deepEqual(d.financeiro.atrasadas_receber, { tipo: "receber", qtd: 1, total: 30000 }); assert.equal(d.financeiro.atrasadas_pagar.total, 50000);
  assert.deepEqual({ qtd: d.financeiro.a_receber_7_dias.qtd, total: d.financeiro.a_receber_7_dias.total }, { qtd: 1, total: 12000 });
  assert.deepEqual(d.agenda.hoje.map(x => x.titulo), ["Cedo", "Tarde"]); assert.equal(d.agenda.amanha, 1);
  assert.deepEqual({ qtd: d.orcamentos.aguardando.qtd, total: d.orcamentos.aguardando.total }, { qtd: 1, total: 90000 }); assert.equal(d.orcamentos.vencendo_3_dias, 1);
  assert.deepEqual({ qtd: d.orcamentos.aprovados_sem_cobranca.qtd, total: d.orcamentos.aprovados_sem_cobranca.total }, { qtd: 1, total: 40000 });
  await post(a, s, "/api/contas", { orcamento_id: o2, parcelas: 1, vencimento: hoje(5) });
  assert.equal((await a.chamar("/api/inicio", { sessao: s })).dados.orcamentos.aprovados_sem_cobranca.qtd, 0);
  const outro = (await a.chamar("/api/inicio", { sessao: B })).dados; assert.equal(outro.financeiro.saldo_centavos, 0); assert.equal(outro.agenda.hoje.length, 0); assert.equal(outro.orcamentos.aguardando.qtd, 0);
});
