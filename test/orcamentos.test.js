import test from "node:test";
import assert from "node:assert/strict";
import { ambiente } from "./ambiente.js";
import { MODELOS } from "../public/vitrine-modelo.js";

const amanha = (d = 7) => new Date(Date.now() - 3 * 3600e3 + d * 86400e3).toISOString().slice(0, 10);
// Conferido à mão: 2 × R$ 150,00 = 300,00; 1,5 × R$ 80,00 = 120,00; subtotal 420,00; desconto 20,00; total 400,00
const corpo = (extra = {}) => ({ titulo: "Instalação de chuveiro", itens: [{ descricao: "Mão de obra", qtd_centi: 200, valor_unit_centavos: 15000 }, { descricao: "Material", qtd_centi: 150, valor_unit_centavos: 8000 }],
  desconto_centavos: 2000, validade: amanha(), cliente_nome: "Dona Rita", ...extra });
const criar = (a, s, extra) => a.chamar("/api/orcamentos", { metodo: "POST", sessao: s, corpo: corpo(extra) });
const enviar = (a, s, id) => a.chamar(`/api/orcamentos/${id}/enviar`, { metodo: "POST", sessao: s, corpo: {} });

test("orçamento: total calculado no servidor, código ORC-AAAA-NNNN, desconto e validade validados", async () => {
  const a = ambiente(), s = await a.criarConta("o1@teste.com");
  const r = await criar(a, s); assert.equal(r.status, 201); assert.match(r.dados.codigo, /^ORC-\d{4}-0001$/);
  const g = (await a.chamar("/api/orcamentos/" + r.dados.id, { sessao: s })).dados;
  assert.equal(g.subtotal_centavos, 42000); assert.equal(g.total_centavos, 40000); assert.equal(g.itens[1].total_centavos, 12000);
  assert.match((await criar(a, s)).dados.codigo, /-0002$/);
  assert.equal((await criar(a, s, { desconto_centavos: 99999 })).status, 400);
  assert.equal((await criar(a, s, { validade: "2020-01-01" })).status, 400);
  assert.equal((await criar(a, s, { validade: amanha(400) })).status, 400);
  assert.equal((await criar(a, s, { titulo: "" })).status, 400);
  assert.equal((await criar(a, s, { itens: [{ descricao: "x", qtd_centi: 0, valor_unit_centavos: 1 }] })).status, 400);
  assert.equal((await criar(a, s, { cliente_id: crypto.randomUUID() })).status, 400);
});

test("orçamento: enviar gera link; cliente vê só aquele; aprovar uma vez; reenvio igual não muda; resposta oposta recusada", async () => {
  const a = ambiente(), s = await a.criarConta("o2@teste.com");
  const { id } = (await criar(a, s)).dados;
  assert.equal((await enviar(a, s, id)).status, 200);
  const t = (await enviar(a, s, id)).dados.caminho.split("/o/")[1];                 // 2º envio gera código novo
  const v = await a.chamar("/api/o/" + t); assert.equal(v.status, 200);
  assert.equal(v.dados.total_centavos, 40000); assert.equal(v.dados.status, "enviado"); assert.ok(!("token_hash" in v.dados) && !("negocio_id" in v.dados));
  assert.equal((await a.chamar("/api/o/" + "a".repeat(64))).status, 404);
  assert.equal((await a.chamar("/api/orcamentos/" + id, { metodo: "PUT", sessao: s, corpo: corpo() })).status, 409);   // enviado não edita
  assert.equal((await a.chamar(`/api/o/${t}/responder`, { metodo: "POST", corpo: { acao: "aprovar" } })).dados.status, "aprovado");
  assert.equal((await a.chamar(`/api/o/${t}/responder`, { metodo: "POST", corpo: { acao: "aprovar" } })).status, 200);   // repetiu
  assert.equal((await a.chamar(`/api/o/${t}/responder`, { metodo: "POST", corpo: { acao: "recusar" } })).status, 409);
  assert.equal((await a.chamar("/api/orcamentos/" + id, { sessao: s })).dados.status_efetivo, "aprovado");
});

test("orçamento: link antigo deixa de valer ao gerar novo; expirado mostra aviso e não aceita resposta", async () => {
  const a = ambiente(), s = await a.criarConta("o3@teste.com");
  const { id } = (await criar(a, s)).dados;
  const t1 = (await enviar(a, s, id)).dados.caminho.split("/o/")[1], t2 = (await enviar(a, s, id)).dados.caminho.split("/o/")[1];
  assert.equal((await a.chamar("/api/o/" + t1)).status, 404); assert.equal((await a.chamar("/api/o/" + t2)).status, 200);
  a.db.prepare("UPDATE orcamentos SET validade='2020-01-01'").run();
  assert.equal((await a.chamar("/api/o/" + t2)).dados.status, "expirado");
  assert.equal((await a.chamar(`/api/o/${t2}/responder`, { metodo: "POST", corpo: { acao: "aprovar" } })).status, 410);
  assert.equal((await a.chamar("/api/orcamentos?status=expirado", { sessao: s })).dados.itens.length, 1);
  assert.equal((await enviar(a, s, id)).status, 400);                                           // vencido: não reenvia
});

test("orçamento: nova versão não mexe no link antigo; resposta manual pelo prestador", async () => {
  const a = ambiente(), s = await a.criarConta("o4@teste.com");
  const { id } = (await criar(a, s)).dados, t = (await enviar(a, s, id)).dados.caminho.split("/o/")[1];
  const v2 = await a.chamar(`/api/orcamentos/${id}/versao`, { metodo: "POST", sessao: s, corpo: {} }); assert.equal(v2.status, 201);
  const n = (await a.chamar("/api/orcamentos/" + v2.dados.id, { sessao: s })).dados;
  assert.equal(n.versao, 2); assert.equal(n.status, "rascunho"); assert.equal(n.total_centavos, 40000);
  assert.equal((await a.chamar("/api/orcamentos/" + v2.dados.id, { metodo: "PUT", sessao: s, corpo: corpo({ desconto_centavos: 0 }) })).status, 200);
  assert.equal((await a.chamar("/api/o/" + t)).dados.total_centavos, 40000);                    // o que foi enviado continua igual
  assert.equal((await a.chamar(`/api/orcamentos/${id}/resposta`, { metodo: "POST", sessao: s, corpo: { status: "recusado" } })).status, 200);
  assert.equal((await a.chamar("/api/o/" + t)).dados.status, "recusado");
  assert.equal((await a.chamar(`/api/orcamentos/${id}/resposta`, { metodo: "POST", sessao: s, corpo: { status: "aprovado" } })).status, 409);
});

test("orçamento: um toque a partir do pedido da vitrine; isolamento entre negócios", async () => {
  const a = ambiente(), A = await a.criarConta("oa@teste.com"), B = await a.criarConta("ob@teste.com");
  const c = MODELOS[0].fazer(); c.perfil.whatsapp = "11988887777";
  await a.chamar("/api/vitrine", { metodo: "PUT", sessao: A, corpo: { slug: "loja-orc", config: c } }); await a.chamar("/api/vitrine/publicar", { metodo: "POST", sessao: A, corpo: {} });
  await a.chamar("/api/p/loja-orc/pedido", { metodo: "POST", corpo: { nome: "João", whatsapp: "(21) 98888-7777", descricao: "Pintar a sala", chave: "chave-orc-0001" } });
  const ped = (await a.chamar("/api/pedidos", { sessao: A })).dados.itens[0];
  const o = await a.chamar("/api/orcamentos", { metodo: "POST", sessao: A, corpo: { pedido_id: ped.id } });
  assert.equal(o.status, 201);
  assert.equal((await a.chamar("/api/orcamentos", { metodo: "POST", sessao: A, corpo: { pedido_id: ped.id } })).dados.id, o.dados.id);   // não duplica
  const g = (await a.chamar("/api/orcamentos/" + o.dados.id, { sessao: A })).dados;
  assert.equal(g.cliente_nome, "João"); assert.equal(g.titulo, "Pintar a sala");
  assert.equal((await a.chamar("/api/clientes", { sessao: A })).dados.itens[0].nome, "João");
  assert.equal((await a.chamar("/api/pedidos", { sessao: A })).dados.itens[0].status, "convertido");
  assert.equal((await a.chamar("/api/orcamentos/" + o.dados.id, { sessao: B })).status, 404);
  assert.equal((await a.chamar(`/api/orcamentos/${o.dados.id}/enviar`, { metodo: "POST", sessao: B, corpo: {} })).status, 404);
  assert.equal((await a.chamar("/api/orcamentos", { metodo: "POST", sessao: B, corpo: { pedido_id: ped.id } })).status, 404);
  assert.equal((await a.chamar("/api/orcamentos", { sessao: B })).dados.itens.length, 0);
});
