import test from "node:test";
import assert from "node:assert/strict";
import { ambiente, SENHA } from "./ambiente.js";
import { crc16, pixPayload } from "../public/pix.js";
import { limiteMei, situacaoMei, proximoDas } from "../public/mei.js";

test("crc16 CCITT-FALSE: vetor conhecido 123456789 => 29B1", () => assert.equal(crc16("123456789"), "29B1"));
test("pixPayload: estrutura, valor e CRC fecham", () => {
  const c = pixPayload({ chave: "11912345678", nome: "João da Silva", cidade: "São Paulo", valorCentavos: 15050 });
  assert.match(c, /^000201010212/); assert.ok(c.includes("br.gov.bcb.pix0111" + "11912345678")); assert.ok(c.includes("5406150.50")); assert.ok(c.includes("5913JOAO DA SILVA")); assert.ok(c.includes("6009SAO PAULO"));
  assert.equal(c.slice(-4), crc16(c.slice(0, -4)));
});
test("MEI: limite cheio, proporcional no ano de abertura, situações e DAS", () => {
  assert.equal(limiteMei(2026, ""), 8100000); assert.equal(limiteMei(2026, "2026-10-15"), 3 * 675000); assert.equal(limiteMei(2026, "2025-03-01"), 8100000);
  assert.equal(situacaoMei(5000000, 8100000).nivel, "ok"); assert.equal(situacaoMei(6600000, 8100000).nivel, "atencao");
  assert.equal(situacaoMei(8500000, 8100000).nivel, "excedeu"); assert.equal(situacaoMei(9800000, 8100000).nivel, "critico");
  assert.deepEqual(proximoDas("2026-12-08"), { data: "2026-12-20", dias: 12 }); assert.equal(proximoDas("2026-12-21").data, "2027-01-20");
});

const put = (a, c, corpo, s) => a.chamar(c, { metodo: "PUT", corpo, sessao: s });
test("recebimento: valida chave, salva, isola e aparece no orçamento do cliente", async () => {
  const a = ambiente();
  const r = await a.chamar("/api/cadastro", { metodo: "POST", corpo: { email: "r@teste.com", senha: SENHA, nome_negocio: "R" } }), s = { cookie: r.cookie, csrf: r.dados.csrf };
  const ruim = { pix_tipo: "cpf", pix_chave: "123", pix_nome: "R", pix_cidade: "SP" };
  assert.equal((await put(a, "/api/recebimento", ruim, s)).status, 400);
  assert.equal((await put(a, "/api/recebimento", { pix_tipo: "email", pix_chave: "a@b.com" }, s)).status, 400);             // sem nome/cidade
  assert.equal((await put(a, "/api/recebimento", { link_pagamento: "http://x.com" }, s)).status, 400);                      // só https
  const ok = { pix_tipo: "cpf", pix_chave: "123.456.789-01", pix_nome: "Ana Fictícia", pix_cidade: "Campinas", banco: "Banco X", agencia: "0001", conta: "12345-6", conta_tipo: "corrente", titular: "Ana", mei_ativo: true, link_avaliacao: "https://g.page/r/fake" };
  assert.equal((await put(a, "/api/recebimento", ok, s)).status, 200);
  const g = (await a.chamar("/api/recebimento", { sessao: s })).dados; assert.equal(g.pix_chave, "12345678901"); assert.equal(g.mei_ativo, 1);
  assert.equal((await a.chamar("/api/eu", { sessao: s })).dados.recebimento.pix_chave, "12345678901");
  const mei = (await a.chamar("/api/mei", { sessao: s })).dados; assert.equal(mei.ativo, true); assert.equal(mei.faturado_centavos, 0);
  // outro negócio não enxerga
  const r2 = await a.chamar("/api/cadastro", { metodo: "POST", corpo: { email: "r2@teste.com", senha: SENHA, nome_negocio: "R2" } });
  assert.equal((await a.chamar("/api/recebimento", { sessao: { cookie: r2.cookie, csrf: r2.dados.csrf } })).dados.pix_chave, "");
});

test("orçamento público mostra como pagar só quando o prestador cadastrou", async () => {
  const a = ambiente(), s = await a.criarConta("rp@teste.com");
  const mk = async () => { const { id } = (await a.chamar("/api/orcamentos", { metodo: "POST", sessao: s, corpo: { titulo: "T", itens: [{ descricao: "x", qtd_centi: 100, valor_unit_centavos: 10000 }], validade: new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10) } })).dados;
    return (await a.chamar(`/api/orcamentos/${id}/enviar`, { metodo: "POST", sessao: s, corpo: {} })).dados.caminho.split("/o/")[1]; };
  assert.equal((await a.chamar("/api/o/" + await mk())).dados.pagamento, null);
  await put(a, "/api/recebimento", { pix_tipo: "email", pix_chave: "Ana@Exemplo.com", pix_nome: "Ana", pix_cidade: "SP", mei_ativo: true, link_avaliacao: "https://g.page/r/x" }, s);
  const v = (await a.chamar("/api/o/" + await mk())).dados;
  assert.equal(v.pagamento.pix_chave, "ana@exemplo.com"); assert.ok(!("link_avaliacao" in v.pagamento) && !("mei_ativo" in v.pagamento));
});

test("pedido registrado à mão (WhatsApp) aparece na lista, exige nome, whatsapp e texto", async () => {
  const a = ambiente(), s = await a.criarConta("pm@teste.com");
  const post = c => a.chamar("/api/pedidos", { metodo: "POST", sessao: s, corpo: c });
  assert.equal((await post({ nome: "Rita", whatsapp: "", descricao: "x" })).status, 400);
  assert.equal((await post({ nome: "Rita", whatsapp: "(11) 91234-5678", descricao: "" })).status, 400);
  assert.equal((await post({ nome: "Rita", whatsapp: "(11) 91234-5678", descricao: "Trocar chuveiro" })).status, 201);
  const l = (await a.chamar("/api/pedidos", { sessao: s })).dados.itens; assert.equal(l.length, 1); assert.equal(l[0].status, "visto"); assert.equal(l[0].whatsapp, "11912345678");
});
