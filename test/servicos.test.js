import test from "node:test";
import assert from "node:assert/strict";
import { ambiente } from "./ambiente.js";

const hoje = (d = 0) => new Date(Date.now() - 3 * 3600e3 + d * 86400e3).toISOString().slice(0, 10);
const post = (a, s, c, corpo) => a.chamar(c, { metodo: "POST", sessao: s, corpo });
const put = (a, s, c, corpo) => a.chamar(c, { metodo: "PUT", sessao: s, corpo });
const get = async (a, s, c) => (await a.chamar(c, { sessao: s })).dados;
const conta = async (email, a = ambiente()) => { const s = await a.criarConta(email); await put(a, s, "/api/parametros", { ganho_mensal_centavos: 500000, horas_mes: 100, imposto_bp: 600, margem_bp: 2000 }); return { a, s }; };

test("serviço: lucro previsto, pagar despesa vira saída, concluir gera caixa e contas; números conferidos à mão", async () => {
  const { a, s } = await conta("s1@teste.com");
  const r = await post(a, s, "/api/servicos", { titulo: "Reforma do banheiro", valor_combinado_centavos: 100000, custos: [{ descricao: "Material", categoria: "Material", previsto_centavos: 30000 }, { descricao: "Transporte", categoria: "Transporte", previsto_centavos: 5000 }] });
  assert.equal(r.status, 201); assert.match(r.dados.codigo, /^SRV-\d{4}-0001$/);
  let sv = await get(a, s, "/api/servicos/" + r.dados.id);
  assert.deepEqual(sv.lucro_previsto, { imposto: 6000, lucro: 59000, margemBp: 5900 });             // 1000 − 60 − 350
  const [mat, trans] = sv.custos;
  assert.equal((await post(a, s, `/api/servicos/${r.dados.id}/iniciar`, {})).status, 200);
  assert.equal((await post(a, s, `/api/servicos/${r.dados.id}/custos/${mat.id}/pagar`, { real_centavos: 32000, forma: "pix" })).status, 200);
  assert.equal((await post(a, s, `/api/servicos/${r.dados.id}/custos/${mat.id}/pagar`, { real_centavos: 32000 })).status, 409);   // não paga duas vezes
  assert.equal((await get(a, s, "/api/financeiro/painel")).saldo_centavos, -32000);
  // faltou informar o custo do transporte: recusa e o serviço continua aberto
  assert.equal((await post(a, s, `/api/servicos/${r.dados.id}/concluir`, { valor_final_centavos: 90000, recebido_centavos: 0, vencimento: hoje(5), custos: [] })).status, 400);
  assert.equal((await get(a, s, "/api/servicos/" + r.dados.id)).status, "andamento");
  const c = await post(a, s, `/api/servicos/${r.dados.id}/concluir`, { valor_final_centavos: 90000, recebido_centavos: 40000, forma: "pix", parcelas: 2, vencimento: hoje(10), custos: [{ id: trans.id, real_centavos: 6000, pago: true }] });
  assert.equal(c.status, 200);
  assert.deepEqual(c.dados.lucro_real, { imposto: 5400, lucro: 46600, margemBp: 5178 });            // 900 − 54 − 380 = 466 ; 466/900
  assert.deepEqual(c.dados.deixou_de_ganhar, { desconto: 10000, custoAcima: 3000, naoRecebido: 50000, recusados: 0, total: 63000 });
  assert.equal((await get(a, s, "/api/financeiro/painel")).saldo_centavos, 2000);                   // −320 −60 +400
  const cs = (await get(a, s, "/api/contas?tipo=receber")).itens; assert.deepEqual(cs.map(x => x.valor_centavos), [25000, 25000]);
  assert.equal((await post(a, s, `/api/servicos/${r.dados.id}/concluir`, { valor_final_centavos: 90000, custos: [] })).status, 409);   // concluir duas vezes
  assert.equal((await post(a, s, `/api/servicos/${r.dados.id}/cancelar`, { motivo: "x" })).status, 409);
  const rel = await get(a, s, `/api/servicos/lucro?de=${hoje(-1)}&ate=${hoje()}`);
  assert.equal(rel.faturado_centavos, 90000); assert.equal(rel.lucro_real_centavos, 46600); assert.equal(rel.lucro_previsto_centavos, 59000); assert.equal(rel.margem_real_bp, 5178);
  assert.equal(rel.deixou_de_ganhar.total, 63000); assert.equal(rel.por_cliente[0].cliente, "Sem cliente");
});

test("serviço: custo a pagar vira conta; custo novo e prejuízo registrados; despesa de serviço cancelado fica como perda", async () => {
  const { a, s } = await conta("s2@teste.com");
  const r = (await post(a, s, "/api/servicos", { titulo: "Pintura", valor_combinado_centavos: 20000, custos: [{ descricao: "Tinta", categoria: "Material", previsto_centavos: 5000 }] })).dados;
  const tinta = (await get(a, s, "/api/servicos/" + r.id)).custos[0];
  const c = await post(a, s, `/api/servicos/${r.id}/concluir`, { valor_final_centavos: 20000, recebido_centavos: 20000, forma: "dinheiro", vencimento_custos: hoje(7),
    custos: [{ id: tinta.id, real_centavos: 12000, pago: false }, { descricao: "Ajudante", categoria: "Outras saídas", real_centavos: 9000, pago: true }] });
  assert.equal(c.status, 200); assert.equal(c.dados.lucro_real.lucro, 20000 - 1200 - 21000);          // 200 − 12 − 210 = −22 (prejuízo)
  assert.equal((await get(a, s, "/api/contas?tipo=pagar")).itens[0].valor_centavos, 12000);
  assert.equal((await get(a, s, "/api/financeiro/painel")).saldo_centavos, 20000 - 9000);
  const x = (await post(a, s, "/api/servicos", { titulo: "Cancelado", valor_combinado_centavos: 10000, custos: [{ descricao: "Peça", categoria: "Material", previsto_centavos: 3000 }] })).dados;
  const peca = (await get(a, s, "/api/servicos/" + x.id)).custos[0];
  await post(a, s, `/api/servicos/${x.id}/custos/${peca.id}/pagar`, { real_centavos: 3500 });
  assert.equal((await post(a, s, `/api/servicos/${x.id}/cancelar`, {})).status, 400);                 // motivo obrigatório
  assert.equal((await post(a, s, `/api/servicos/${x.id}/cancelar`, { motivo: "Cliente desistiu" })).status, 200);
  assert.equal((await put(a, s, "/api/servicos/" + x.id, { titulo: "x", valor_combinado_centavos: 1 })).status, 409);
  assert.equal((await get(a, s, `/api/servicos/lucro?de=${hoje(-1)}&ate=${hoje()}`)).despesas_em_cancelados_centavos, 3500);
});

test("serviço: nasce de orçamento aprovado (uma vez) ou do catálogo; edição não mexe no pago; isolamento", async () => {
  const { a, s } = await conta("sa@teste.com"), B = await a.criarConta("sb@teste.com");
  const o = (await post(a, s, "/api/orcamentos", { titulo: "Pintura da sala", itens: [{ descricao: "Mão de obra", qtd_centi: 100, valor_unit_centavos: 90000 }], validade: hoje(10), custo_centavos: 25000, imposto_bp: 600, cliente_nome: "Maria" })).dados.id;
  assert.equal((await post(a, s, "/api/servicos", { orcamento_id: o })).status, 409);                // ainda rascunho
  await post(a, s, `/api/orcamentos/${o}/enviar`, {}); await post(a, s, `/api/orcamentos/${o}/resposta`, { status: "aprovado" });
  const r = await post(a, s, "/api/servicos", { orcamento_id: o }); assert.equal(r.status, 201);
  const sv = await get(a, s, "/api/servicos/" + r.dados.id);
  assert.equal(sv.origem, "orcamento"); assert.equal(sv.valor_combinado_centavos, 90000); assert.equal(sv.cliente_nome, "Maria"); assert.equal(sv.custos[0].previsto_centavos, 25000); assert.equal(sv.imposto_bp, 600);
  assert.equal((await post(a, s, "/api/servicos", { orcamento_id: o })).dados.id, r.dados.id);        // não duplica
  const ed = await put(a, s, "/api/servicos/" + r.dados.id, { titulo: "outro", valor_combinado_centavos: 1, custos: [{ id: sv.custos[0].id, descricao: "Tinta e rolo", categoria: "Material", previsto_centavos: 27000 }, { descricao: "Extra", categoria: "", previsto_centavos: 1000 }] });
  assert.equal(ed.status, 200); const sv2 = await get(a, s, "/api/servicos/" + r.dados.id);
  assert.equal(sv2.titulo, "Pintura da sala"); assert.equal(sv2.valor_combinado_centavos, 90000); assert.equal(sv2.custos.length, 2); assert.equal(sv2.custos_previstos_centavos, 28000);   // valor e título do orçamento não mudam
  const cat = (await post(a, s, "/api/catalogo", { nome: "Diária", preco_centavos: 25000, custo_estimado_centavos: 4000 })).dados.id;
  const t = (await get(a, s, "/api/servicos/" + (await post(a, s, "/api/servicos", { catalogo_id: cat })).dados.id));
  assert.equal(t.origem, "tabela"); assert.equal(t.valor_combinado_centavos, 25000); assert.equal(t.custos[0].previsto_centavos, 4000);
  assert.equal((await get(a, s, "/api/servicos?status=aberto")).itens.length, 2);
  assert.equal((await a.chamar("/api/servicos/" + r.dados.id, { sessao: B })).status, 404);
  assert.equal((await post(a, B, `/api/servicos/${r.dados.id}/iniciar`, {})).status, 404); assert.equal((await post(a, B, "/api/servicos", { orcamento_id: o })).status, 404);
  assert.equal((await get(a, B, "/api/servicos")).itens.length, 0);
});

test("atendimento: nasce do compromisso da agenda (uma vez só), custo lançado na hora e anotações", async () => {
  const { a, s } = await conta("s4@teste.com");
  const ev = (await post(a, s, "/api/agenda", { tipo: "servico", titulo: "Ensaio", data: hoje(), hora: "09:00", duracao_min: 60, valor_centavos: 150000 })).dados;
  const r1 = await post(a, s, "/api/servicos", { titulo: "Ensaio", valor_combinado_centavos: 150000, data_prevista: hoje(), agenda_evento_id: ev.id });
  assert.equal(r1.status, 201);
  const r2 = await post(a, s, "/api/servicos", { titulo: "Ensaio", valor_combinado_centavos: 150000, agenda_evento_id: ev.id });
  assert.equal(r2.dados.id, r1.dados.id);                                                          // clicar duas vezes não duplica
  const id = r1.dados.id; assert.equal((await post(a, s, `/api/servicos/${id}/iniciar`, {})).status, 200);
  assert.equal((await post(a, s, `/api/servicos/${id}/custos`, { descricao: "Estacionamento", categoria: "Transporte", real_centavos: 2500, forma: "dinheiro" })).status, 201);   // já pago: sai do caixa
  assert.equal((await post(a, s, `/api/servicos/${id}/custos`, { descricao: "Aluguel de luz", real_centavos: 8000, pago: false })).status, 201);                                    // a pagar: não mexe no caixa
  assert.equal((await post(a, s, `/api/servicos/${id}/notas`, { texto: "Cliente pediu 20 fotos a mais" })).status, 201);
  assert.equal((await post(a, s, `/api/servicos/${id}/notas`, { texto: "" })).status, 400);
  assert.equal((await get(a, s, "/api/financeiro/painel")).saldo_centavos, -2500);
  const sv = await get(a, s, "/api/servicos/" + id);
  assert.equal(sv.custos.length, 2); assert.equal(sv.custos_reais_centavos, 10500); assert.equal(sv.notas[0].texto, "Cliente pediu 20 fotos a mais");
  assert.equal((await post(a, s, `/api/servicos/${id}/concluir`, { valor_final_centavos: 150000, recebido_centavos: 150000, forma: "pix", custos: [{ id: sv.custos[1].id, real_centavos: 8000, pago: false }], vencimento_custos: hoje(3) })).status, 200);
  assert.equal((await post(a, s, `/api/servicos/${id}/notas`, { texto: "tarde" })).status, 409);   // depois de concluído não anota
});

test("ficha do cliente: histórico, totais e isolamento entre negócios", async () => {
  const { a, s } = await conta("s5@teste.com");
  const cli = (await post(a, s, "/api/clientes", { nome: "Maria Souza", whatsapp: "11912345678" })).dados.id;
  const sv = (await post(a, s, "/api/servicos", { titulo: "Pintura", cliente_id: cli, valor_combinado_centavos: 50000 })).dados.id;
  await post(a, s, `/api/servicos/${sv}/concluir`, { valor_final_centavos: 50000, recebido_centavos: 20000, forma: "pix", vencimento: hoje(5), custos: [] });
  await post(a, s, "/api/orcamentos", { cliente_id: cli, titulo: "Reforma", itens: [{ descricao: "x", quantidade: 1, valor_centavos: 1000 }] });
  const f = await get(a, s, `/api/clientes/${cli}/ficha`);
  assert.equal(f.cliente.nome, "Maria Souza"); assert.equal(f.servicos.length, 1); assert.equal(f.servicos_concluidos, 1);
  assert.equal(f.faturado_centavos, 50000); assert.equal(f.a_receber_centavos, 30000);
  const outro = await a.criarConta("s6@teste.com"); assert.equal((await a.chamar(`/api/clientes/${cli}/ficha`, { sessao: outro })).status, 404);   // outro negócio não vê
});
