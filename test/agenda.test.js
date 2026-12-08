import test from "node:test";
import assert from "node:assert/strict";
import { ambiente } from "./ambiente.js";

const hoje = (d = 0) => new Date(Date.now() - 3 * 3600e3 + d * 86400e3).toISOString().slice(0, 10);
const post = (a, s, c, corpo) => a.chamar(c, { metodo: "POST", sessao: s, corpo });
const ev = (a, s, extra = {}) => post(a, s, "/api/agenda", { titulo: "Troca de chuveiro", data: hoje(1), hora: "09:00", duracao_min: 60, ...extra });
const lista = async (a, s, de, ate) => (await a.chamar(`/api/agenda?de=${de}&ate=${ate}`, { sessao: s })).dados.itens;

test("agenda: cria, lista por dia em ordem e valida horário/duração/data", async () => {
  const a = ambiente(), s = await a.criarConta("g1@teste.com");
  assert.equal((await ev(a, s, { hora: "14:00" })).status, 201); assert.equal((await ev(a, s, { hora: "08:00", titulo: "Visita" })).status, 201);
  assert.deepEqual((await lista(a, s, hoje(1), hoje(1))).map(x => x.hora), ["08:00", "14:00"]);
  for (const ruim of [{ hora: "25:00" }, { hora: "9:00" }, { duracao_min: 3 }, { duracao_min: 1500 }, { data: "2020-01-01" }, { data: "2026-02-30" }, { titulo: "" }, { hora: "23:30", duracao_min: 60 }, { cliente_id: crypto.randomUUID() }])
    assert.equal((await ev(a, s, ruim)).status, 400, JSON.stringify(ruim));
  assert.equal((await a.chamar(`/api/agenda?de=${hoje()}&ate=${hoje(70)}`, { sessao: s })).status, 400);
});

test("agenda: aviso de choque de horário, mas deixa salvar se confirmar; encostar não é choque", async () => {
  const a = ambiente(), s = await a.criarConta("g2@teste.com");
  await ev(a, s, { hora: "09:00", duracao_min: 60 });
  const c = await ev(a, s, { hora: "09:30", duracao_min: 30, titulo: "Outro" }); assert.equal(c.status, 409); assert.equal(c.dados.conflitos[0].titulo, "Troca de chuveiro");
  assert.equal((await ev(a, s, { hora: "09:30", duracao_min: 30, ignorar_conflito: true })).status, 201);
  assert.equal((await ev(a, s, { hora: "10:00", duracao_min: 30, titulo: "Depois" })).status, 201);   // começa exatamente quando os outros terminam: sem choque
  assert.equal((await ev(a, s, { hora: "11:00", duracao_min: 30 })).status, 201);
  assert.equal((await ev(a, s, { data: hoje(2), hora: "09:00" })).status, 201);                              // outro dia
});

test("agenda: concluir, faltou, cancelar exige motivo, reabrir e editar só agendado", async () => {
  const a = ambiente(), s = await a.criarConta("g3@teste.com");
  const { id } = (await ev(a, s)).dados;
  assert.equal((await post(a, s, `/api/agenda/${id}/status`, { status: "cancelado" })).status, 400);
  assert.equal((await post(a, s, `/api/agenda/${id}/status`, { status: "concluido" })).status, 200);
  assert.equal((await a.chamar(`/api/agenda/${id}`, { metodo: "PUT", sessao: s, corpo: { titulo: "x", data: hoje(1), hora: "09:00", duracao_min: 60 } })).status, 409);
  assert.equal((await post(a, s, `/api/agenda/${id}/status`, { status: "faltou" })).status, 409);              // concluído não vira faltou direto
  assert.equal((await post(a, s, `/api/agenda/${id}/status`, { status: "agendado" })).status, 200);            // reabrir
  assert.equal((await post(a, s, `/api/agenda/${id}/status`, { status: "cancelado", motivo: "Cliente desistiu" })).status, 200);
  const g = (await a.chamar(`/api/agenda/${id}`, { sessao: s })).dados; assert.equal(g.status, "cancelado"); assert.equal(g.motivo, "Cliente desistiu");
  assert.equal((await ev(a, s)).status, 201);                                                                   // cancelado libera o horário
});

test("agenda: bloqueio, cliente e orçamento do próprio negócio, isolamento", async () => {
  const a = ambiente(), A = await a.criarConta("ga@teste.com"), B = await a.criarConta("gb@teste.com");
  const b = await post(a, A, "/api/agenda", { tipo: "bloqueio", titulo: "Almoço", data: hoje(1), hora: "12:00", duracao_min: 60, valor_centavos: 5000, cliente_nome: "ignorado" });
  const g = (await a.chamar(`/api/agenda/${b.dados.id}`, { sessao: A })).dados; assert.equal(g.tipo, "bloqueio"); assert.equal(g.cliente_nome, "");
  assert.equal((await post(a, A, `/api/agenda/${b.dados.id}/status`, { status: "concluido" })).status, 400);
  assert.equal((await ev(a, A, { hora: "12:30" })).status, 409);                                              // bloqueio também conta
  const c = (await post(a, A, "/api/clientes", { nome: "Maria", whatsapp: "(11) 91234-5678" })).dados;
  const e = await ev(a, A, { hora: "15:00", cliente_id: c.id }); assert.equal(e.status, 201);
  assert.equal((await a.chamar(`/api/agenda/${e.dados.id}`, { sessao: A })).dados.cliente_nome, "Maria");
  assert.equal((await ev(a, B, { cliente_id: c.id })).status, 400);
  assert.equal((await a.chamar(`/api/agenda/${e.dados.id}`, { sessao: B })).status, 404);
  assert.equal((await post(a, B, `/api/agenda/${e.dados.id}/status`, { status: "concluido" })).status, 404);
  assert.deepEqual(await lista(a, B, hoje(1), hoje(1)), []);
});

test("agenda: repetir cria a série, mensal respeita o dia, cancelar série só mexe nos próximos agendados", async () => {
  const a = ambiente(), s = await a.criarConta("rec@teste.com");
  const d0 = new Date(Date.now() - 3 * 3600e3 + 2 * 864e5).toISOString().slice(0, 10);
  const r = await a.chamar("/api/agenda", { metodo: "POST", sessao: s, corpo: { tipo: "servico", titulo: "Limpeza", data: d0, hora: "09:00", duracao_min: 60, repetir: { frequencia: "semanal", vezes: 4 } } });
  assert.equal(r.status, 201); assert.equal(r.dados.criados, 4); assert.ok(r.dados.grupo_id);
  const ate = new Date(Date.parse(d0 + "T00:00:00Z") + 40 * 864e5).toISOString().slice(0, 10);
  const lista = (await a.chamar(`/api/agenda?de=${d0}&ate=${ate}`, { sessao: s })).dados.itens; assert.equal(lista.length, 4);
  assert.deepEqual(lista.map(x => (Date.parse(x.data) - Date.parse(lista[0].data)) / 864e5), [0, 7, 14, 21]);
  assert.equal((await a.chamar("/api/agenda", { metodo: "POST", sessao: s, corpo: { tipo: "servico", titulo: "X", data: d0, hora: "15:00", duracao_min: 60, repetir: { frequencia: "semanal", vezes: 1 } } })).status, 400);
  const terceiro = lista[2];
  const c = await a.chamar(`/api/agenda/${terceiro.id}/serie`, { metodo: "POST", sessao: s, corpo: { motivo: "Cliente parou" } }); assert.equal(c.dados.cancelados, 2);
  const depois = (await a.chamar(`/api/agenda?de=${d0}&ate=${ate}`, { sessao: s })).dados.itens; assert.deepEqual(depois.map(x => x.status), ["agendado", "agendado", "cancelado", "cancelado"]);
});
