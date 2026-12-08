import { json, HttpError, lerJson, texto, inteiro, whatsapp, hojeBR, dataIso } from "./util.js";
import { CATEGORIAS, FORMAS, dividirParcelas, somarMeses } from "../public/financeiro-modelo.js";
import { somaCustos, lucro, deixouDeGanhar } from "../public/servico-modelo.js";

const uuid = () => crypto.randomUUID();
const MAX = 99_999_999_99;
const ATIVO = ["agendado", "andamento"];

const catSaida = (v) => { const c = texto(v, 40, false); if (c && !CATEGORIAS.saida.includes(c)) throw new HttpError("Categoria de custo inválida."); return c; };
const forma = (v) => { const f = String(v || "outro"); if (!FORMAS[f]) throw new HttpError("Forma de pagamento inválida."); return f; };
const dataCaixa = (v) => { const d = dataIso(v ?? hojeBR(), "Data"); if (d > hojeBR()) throw new HttpError("Data: só o que já aconteceu (até hoje)."); if (d < hojeBR(-1830)) throw new HttpError("Data: muito antiga."); return d; };

function lerCustos(v) {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > 40) throw new HttpError("No máximo 40 linhas de custo.");
  return v.map((c, n) => ({ id: c?.id ? String(c.id) : null, descricao: texto(c?.descricao, 100, true, `Custo ${n + 1}`), categoria: catSaida(c?.categoria), previsto: inteiro(c?.previsto_centavos ?? 0, 0, MAX, `Custo ${n + 1}: valor`) }));
}
async function proximoCodigo(db, neg) {
  const ano = hojeBR().slice(0, 4);
  const r = await db.prepare("SELECT COUNT(*) n FROM servicos WHERE negocio_id=? AND codigo LIKE ?").bind(neg, `SRV-${ano}-%`).first();
  return `SRV-${ano}-${String(r.n + 1).padStart(4, "0")}`;
}
const custosDe = async (db, id) => (await db.prepare("SELECT id,ordem,descricao,categoria,previsto_centavos,real_centavos,pago,lancamento_id FROM servico_custos WHERE servico_id=? ORDER BY ordem").bind(id).all()).results;
const publico = ({ negocio_id, ...s }) => s;
function resultado(s, custos, naoRecebido = 0) {
  const previsto = somaCustos(custos.map(c => ({ v: c.previsto_centavos })), "v"), real = somaCustos(custos.map(c => ({ v: c.real_centavos ?? 0 })), "v");
  const prev = lucro(s.valor_combinado_centavos, s.imposto_bp, previsto);
  if (s.status !== "concluido") return { custos_previstos_centavos: previsto, custos_reais_centavos: real, lucro_previsto: prev };
  const r = lucro(s.valor_final_centavos, s.imposto_bp, real);
  return { custos_previstos_centavos: previsto, custos_reais_centavos: real, lucro_previsto: prev, lucro_real: r,
    deixou_de_ganhar: deixouDeGanhar({ combinado: s.valor_combinado_centavos, final: s.valor_final_centavos, previsto, real, naoRecebido }) };
}
const naoRecebidoDe = async (db, neg, id) => (await db.prepare("SELECT COALESCE(SUM(valor_centavos),0) v FROM contas WHERE negocio_id=? AND servico_id=? AND tipo='receber' AND status='aberta'").bind(neg, id).first()).v;

export async function rotasServicos(req, db, s, p, url) {
  const neg = s.negocio_id, hoje = hojeBR();

  if (p === "/api/servicos" && req.method === "GET") {
    const st = url.searchParams.get("status") || "", q = url.searchParams.get("q") || "";
    let sql = "SELECT * FROM servicos WHERE negocio_id=?"; const b = [neg];
    if (st === "aberto") sql += " AND status IN ('agendado','andamento')"; else if (["agendado", "andamento", "concluido", "cancelado"].includes(st)) { sql += " AND status=?"; b.push(st); }
    if (q) { sql += " AND (titulo LIKE ? ESCAPE '\\' OR cliente_nome LIKE ? ESCAPE '\\' OR codigo LIKE ? ESCAPE '\\')"; const l = "%" + q.replace(/[\\%_]/g, "\\$&") + "%"; b.push(l, l, l); }
    const r = await db.prepare(sql + " ORDER BY CASE status WHEN 'andamento' THEN 0 WHEN 'agendado' THEN 1 ELSE 2 END, COALESCE(data_prevista, substr(criado_em,1,10)) DESC LIMIT 300").bind(...b).all();
    return json({ itens: r.results.map(publico) });
  }

  if (p === "/api/servicos/lucro" && req.method === "GET") {
    const de = dataIso(url.searchParams.get("de") || hoje.slice(0, 7) + "-01", "De"), ate = dataIso(url.searchParams.get("ate") || hoje, "Até");
    if (ate < de || (Date.parse(ate) - Date.parse(de)) / 86400000 > 366) throw new HttpError("Escolha um período de até 366 dias.");
    const srvs = (await db.prepare("SELECT * FROM servicos WHERE negocio_id=? AND status='concluido' AND concluido_em BETWEEN ? AND ? ORDER BY concluido_em DESC LIMIT 500").bind(neg, de, ate).all()).results;
    const linhas = [];
    for (const sv of srvs) {
      const cs = await custosDe(db, sv.id), nr = await naoRecebidoDe(db, neg, sv.id), r = resultado(sv, cs, nr);
      linhas.push({ id: sv.id, codigo: sv.codigo, titulo: sv.titulo, cliente_nome: sv.cliente_nome, concluido_em: sv.concluido_em, origem: sv.origem, combinado_centavos: sv.valor_combinado_centavos, faturado_centavos: sv.valor_final_centavos,
        custos_previstos_centavos: r.custos_previstos_centavos, custos_reais_centavos: r.custos_reais_centavos, lucro_previsto_centavos: r.lucro_previsto.lucro, lucro_real_centavos: r.lucro_real.lucro, margem_real_bp: r.lucro_real.margemBp, imposto_centavos: r.lucro_real.imposto, deixou: r.deixou_de_ganhar });
    }
    const soma = (f) => linhas.reduce((t, l) => t + f(l), 0);
    const faturado = soma(l => l.faturado_centavos), lucroReal = soma(l => l.lucro_real_centavos);
    const rec = (await db.prepare("SELECT COALESCE(SUM(total_centavos),0) v, COUNT(*) n FROM orcamentos WHERE negocio_id=? AND ((status='recusado' AND substr(respondido_em,1,10) BETWEEN ? AND ?) OR (status='enviado' AND validade BETWEEN ? AND ? AND validade<?))").bind(neg, de, ate, de, ate, hoje).first());
    const perdidas = (await db.prepare("SELECT COALESCE(SUM(c.real_centavos),0) v FROM servico_custos c JOIN servicos s ON s.id=c.servico_id WHERE s.negocio_id=? AND s.status='cancelado' AND c.pago=1 AND substr(s.atualizado_em,1,10) BETWEEN ? AND ?").bind(neg, de, ate).first()).v;
    const deixou = { desconto: soma(l => l.deixou.desconto), custoAcima: soma(l => l.deixou.custoAcima), naoRecebido: soma(l => l.deixou.naoRecebido), recusados: rec.v };
    deixou.total = deixou.desconto + deixou.custoAcima + deixou.naoRecebido + deixou.recusados;
    const ord = [...linhas].sort((a, b) => b.lucro_real_centavos - a.lucro_real_centavos);
    const porCliente = Object.values(linhas.reduce((m, l) => { const k = l.cliente_nome || "Sem cliente"; (m[k] ||= { cliente: k, servicos: 0, faturado_centavos: 0, lucro_centavos: 0 }); m[k].servicos++; m[k].faturado_centavos += l.faturado_centavos; m[k].lucro_centavos += l.lucro_real_centavos; return m; }, {})).sort((a, b) => b.lucro_centavos - a.lucro_centavos);
    return json({ de, ate, servicos: linhas.length, faturado_centavos: faturado, custos_reais_centavos: soma(l => l.custos_reais_centavos), imposto_centavos: soma(l => l.imposto_centavos), lucro_real_centavos: lucroReal, lucro_previsto_centavos: soma(l => l.lucro_previsto_centavos),
      margem_real_bp: faturado > 0 ? Math.round(lucroReal * 10000 / faturado) : 0, deixou_de_ganhar: deixou, orcamentos_perdidos: rec.n, despesas_em_cancelados_centavos: perdidas,
      mais_lucrativos: ord.slice(0, 5), menos_lucrativos: ord.length > 5 ? ord.slice(-5).reverse() : [], por_cliente: porCliente.slice(0, 10), itens: linhas });
  }

  if (p === "/api/servicos" && req.method === "POST") {
    const b = await lerJson(req, 30000), par = await db.prepare("SELECT imposto_bp FROM parametros WHERE negocio_id=?").bind(neg).first();
    let origem = "avulso", titulo, valor, cli = { id: null, nome: texto(b.cliente_nome, 80), whatsapp: whatsapp(b.cliente_whatsapp) }, custos = lerCustos(b.custos), orcId = null, catId = null;
    if (b.orcamento_id) {
      const o = await db.prepare("SELECT * FROM orcamentos WHERE id=? AND negocio_id=?").bind(String(b.orcamento_id), neg).first();
      if (!o) throw new HttpError("Orçamento não encontrado.", 404);
      if (o.status !== "aprovado") throw new HttpError("Só um orçamento aprovado vira serviço.", 409);
      const ja = await db.prepare("SELECT id FROM servicos WHERE negocio_id=? AND orcamento_id=? AND status<>'cancelado'").bind(neg, o.id).first();
      if (ja) return json({ ok: true, id: ja.id });                                       // já existe: devolve o mesmo (não duplica)
      origem = "orcamento"; orcId = o.id; titulo = o.titulo; valor = o.total_centavos; cli = { id: o.cliente_id, nome: o.cliente_nome, whatsapp: o.cliente_whatsapp };
      if (!custos.length && o.custo_centavos > 0) custos = [{ id: null, descricao: "Custo previsto no orçamento", categoria: "", previsto: o.custo_centavos }];
    } else if (b.catalogo_id) {
      const c = await db.prepare("SELECT id,nome,preco_centavos,custo_estimado_centavos FROM catalogo_servicos WHERE id=? AND negocio_id=?").bind(String(b.catalogo_id), neg).first();
      if (!c) throw new HttpError("Serviço do catálogo não encontrado.", 404);
      origem = "tabela"; catId = c.id; titulo = texto(b.titulo, 100, false) || c.nome; valor = b.valor_combinado_centavos != null ? inteiro(b.valor_combinado_centavos, 0, MAX, "Valor") : c.preco_centavos;
      if (!custos.length && c.custo_estimado_centavos > 0) custos = [{ id: null, descricao: "Custo estimado", categoria: "", previsto: c.custo_estimado_centavos }];
    } else { titulo = texto(b.titulo, 100, true, "O que será feito"); valor = inteiro(b.valor_combinado_centavos ?? 0, 0, MAX, "Valor"); }
    if (b.cliente_id && origem !== "orcamento") {
      const c = await db.prepare("SELECT id,nome,whatsapp FROM clientes WHERE id=? AND negocio_id=?").bind(String(b.cliente_id), neg).first();
      if (!c) throw new HttpError("Cliente não encontrado."); cli = c;
    }
    let evId = null;
    if (b.agenda_evento_id) {                                                         // compromisso da agenda: um atendimento só por compromisso
      const ev = await db.prepare("SELECT id,servico_id FROM agenda_eventos WHERE id=? AND negocio_id=?").bind(String(b.agenda_evento_id), neg).first();
      if (!ev) throw new HttpError("Compromisso não encontrado.", 404);
      if (ev.servico_id) { const ja = await db.prepare("SELECT id FROM servicos WHERE id=? AND negocio_id=? AND status IN ('agendado','andamento','concluido')").bind(ev.servico_id, neg).first(); if (ja) return json({ ok: true, id: ja.id }); }
      evId = ev.id;
    }
    const dp = b.data_prevista ? dataIso(b.data_prevista, "Data prevista") : null;
    for (let t = 0; t < 4; t++) {
      const id = uuid(), codigo = await proximoCodigo(db, neg);
      try {
        await db.batch([db.prepare("INSERT INTO servicos(id,negocio_id,codigo,titulo,origem,orcamento_id,catalogo_id,cliente_id,cliente_nome,cliente_whatsapp,valor_combinado_centavos,imposto_bp,data_prevista,observacoes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
          .bind(id, neg, codigo, titulo, origem, orcId, catId, cli.id, cli.nome, cli.whatsapp, valor, par?.imposto_bp ?? 0, dp, texto(b.observacoes, 500)),
          ...(evId ? [db.prepare("UPDATE agenda_eventos SET servico_id=? WHERE id=? AND negocio_id=?").bind(id, evId, neg)] : []),
          ...custos.map((c, n) => db.prepare("INSERT INTO servico_custos(id,servico_id,negocio_id,ordem,descricao,categoria,previsto_centavos) VALUES(?,?,?,?,?,?,?)").bind(uuid(), id, neg, n, c.descricao, c.categoria, c.previsto))]);
        return json({ ok: true, id, codigo }, 201);
      } catch (e) { if (t === 3 || !/UNIQUE/i.test(String(e?.message))) throw e; if (/ux_srv_orc|orcamento_id/i.test(String(e.message))) { const ja = await db.prepare("SELECT id FROM servicos WHERE negocio_id=? AND orcamento_id=? AND status<>'cancelado'").bind(neg, orcId).first(); if (ja) return json({ ok: true, id: ja.id }); } }
    }
  }

  const m = /^\/api\/servicos\/([0-9a-f-]{36})(?:\/(iniciar|cancelar|concluir|notas|custos(?:\/([0-9a-f-]{36})\/pagar)?))?$/.exec(p);
  if (!m) throw new HttpError("Não encontrado.", 404);
  const sv = await db.prepare("SELECT * FROM servicos WHERE id=? AND negocio_id=?").bind(m[1], neg).first();
  if (!sv) throw new HttpError("Serviço não encontrado.", 404);
  const id = sv.id, acao = m[2] && m[2].split("/")[0];

  if (!m[2] && req.method === "GET") {
    const cs = await custosDe(db, id), nr = await naoRecebidoDe(db, neg, id);
    const contas = (await db.prepare("SELECT id,tipo,descricao,valor_centavos,vencimento,status,parcela_n,parcela_total FROM contas WHERE negocio_id=? AND servico_id=? ORDER BY vencimento").bind(neg, id).all()).results;
    const notas = (await db.prepare("SELECT id,texto,criado_em FROM servico_notas WHERE servico_id=? ORDER BY criado_em DESC, rowid DESC LIMIT 50").bind(id).all()).results;
    return json({ ...publico(sv), custos: cs, contas, notas, ...resultado(sv, cs, nr) });
  }
  if (!m[2] && req.method === "PUT") {
    if (!ATIVO.includes(sv.status)) throw new HttpError("Só dá para editar um serviço agendado ou em andamento.", 409);
    const b = await lerJson(req, 30000), custos = lerCustos(b.custos);
    const atuais = await custosDe(db, id), pagos = atuais.filter(c => c.pago), enviados = new Set(custos.filter(c => c.id).map(c => c.id));
    for (const c of custos) if (c.id && !atuais.some(a => a.id === c.id)) throw new HttpError("Custo não encontrado.");
    let cli = { id: sv.cliente_id, nome: sv.cliente_nome, whatsapp: sv.cliente_whatsapp };
    if (b.cliente_id && sv.origem !== "orcamento") { const c = await db.prepare("SELECT id,nome,whatsapp FROM clientes WHERE id=? AND negocio_id=?").bind(String(b.cliente_id), neg).first(); if (!c) throw new HttpError("Cliente não encontrado."); cli = c; }
    const valor = sv.origem === "orcamento" ? sv.valor_combinado_centavos : inteiro(b.valor_combinado_centavos ?? sv.valor_combinado_centavos, 0, MAX, "Valor");   // o valor do orçamento aprovado não muda
    await db.batch([
      db.prepare("UPDATE servicos SET titulo=?,cliente_id=?,cliente_nome=?,cliente_whatsapp=?,valor_combinado_centavos=?,data_prevista=?,observacoes=?,atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND negocio_id=? AND status IN ('agendado','andamento')")
        .bind(sv.origem === "orcamento" ? sv.titulo : texto(b.titulo, 100, true, "O que será feito"), cli.id, cli.nome, cli.whatsapp, valor, b.data_prevista ? dataIso(b.data_prevista, "Data prevista") : null, texto(b.observacoes, 500), id, neg),
      // linhas de custo ainda não pagas: o que saiu da lista some; as pagas ficam sempre (já viraram saída no caixa)
      ...atuais.filter(c => !c.pago && !enviados.has(c.id)).map(c => db.prepare("DELETE FROM servico_custos WHERE id=? AND servico_id=? AND pago=0").bind(c.id, id)),
      ...custos.filter(c => c.id && !pagos.some(x => x.id === c.id)).map((c, n) => db.prepare("UPDATE servico_custos SET descricao=?,categoria=?,previsto_centavos=? WHERE id=? AND servico_id=? AND pago=0").bind(c.descricao, c.categoria, c.previsto, c.id, id)),
      ...custos.filter(c => !c.id).map((c, n) => db.prepare("INSERT INTO servico_custos(id,servico_id,negocio_id,ordem,descricao,categoria,previsto_centavos) VALUES(?,?,?,?,?,?,?)").bind(uuid(), id, neg, 100 + n, c.descricao, c.categoria, c.previsto)),
    ]);
    return json({ ok: true });
  }
  if (req.method !== "POST") throw new HttpError("Método não permitido.", 405);

  if (acao === "iniciar") {
    const r = await db.prepare("UPDATE servicos SET status='andamento',iniciado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now'),atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND negocio_id=? AND status='agendado'").bind(id, neg).run();
    if (!r.meta?.changes) throw new HttpError("Este serviço não está agendado.", 409);
    return json({ ok: true });
  }
  if (acao === "cancelar") {
    const motivo = texto((await lerJson(req)).motivo, 200, true, "Motivo");
    const r = await db.prepare("UPDATE servicos SET status='cancelado',motivo=?,atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND negocio_id=? AND status IN ('agendado','andamento')").bind(motivo, id, neg).run();
    if (!r.meta?.changes) throw new HttpError("Só dá para cancelar um serviço agendado ou em andamento.", 409);
    return json({ ok: true });                                                        // despesas já pagas continuam no caixa (viram perda no relatório)
  }
  if (acao === "notas") {
    if (!ATIVO.includes(sv.status)) throw new HttpError("O serviço já terminou.", 409);
    const t = texto((await lerJson(req)).texto, 500, true, "Anotação");
    await db.prepare("INSERT INTO servico_notas(id,servico_id,negocio_id,texto) VALUES(?,?,?,?)").bind(uuid(), id, neg, t).run();
    return json({ ok: true }, 201);
  }
  if (acao === "custos") {                                                            // pagar uma despesa durante o serviço: vira saída no caixa
    if (!ATIVO.includes(sv.status)) throw new HttpError("O serviço já terminou.", 409);
    if (!m[3]) {                                                                      // lançar um custo novo na hora (já pago ou ainda a pagar)
      const b = await lerJson(req), desc = texto(b.descricao, 100, true, "O que foi"), cat = catSaida(b.categoria), v = inteiro(b.real_centavos, 1, MAX, "Valor"), pago = b.pago !== false;
      if ((await custosDe(db, id)).length >= 40) throw new HttpError("No máximo 40 linhas de custo.");
      const cid = uuid(), lid = pago ? uuid() : null, data = pago ? dataCaixa(b.data) : null, fp = pago ? forma(b.forma) : null;
      await db.batch([db.prepare("INSERT INTO servico_custos(id,servico_id,negocio_id,ordem,descricao,categoria,previsto_centavos,real_centavos,pago,lancamento_id) VALUES(?,?,?,(SELECT COALESCE(MAX(ordem),-1)+1 FROM servico_custos WHERE servico_id=?),?,?,0,?,?,?)").bind(cid, id, neg, id, desc, cat, v, pago ? 1 : 0, lid),
        ...(pago ? [db.prepare("INSERT INTO lancamentos(id,negocio_id,tipo,valor_centavos,data,descricao,categoria,forma) VALUES(?,?, 'saida',?,?,?,?,?)").bind(lid, neg, v, data, `${sv.codigo}: ${desc}`.slice(0, 100), cat, fp)] : [])]);
      return json({ ok: true, id: cid }, 201);
    }
    const c = (await custosDe(db, id)).find(x => x.id === m[3]);
    if (!c) throw new HttpError("Custo não encontrado.", 404);
    if (c.pago) throw new HttpError("Esta despesa já foi paga.", 409);
    const b = await lerJson(req), real = inteiro(b.real_centavos, 1, MAX, "Valor pago"), data = dataCaixa(b.data), lid = uuid();
    const r = await db.batch([
      db.prepare("UPDATE servico_custos SET real_centavos=?,pago=1,lancamento_id=? WHERE id=? AND servico_id=? AND pago=0").bind(real, lid, c.id, id),
      db.prepare("INSERT INTO lancamentos(id,negocio_id,tipo,valor_centavos,data,descricao,categoria,forma) SELECT ?,?, 'saida',?,?,?,?,? WHERE EXISTS (SELECT 1 FROM servico_custos WHERE id=? AND lancamento_id=?)").bind(lid, neg, real, data, `${sv.codigo}: ${c.descricao}`.slice(0, 100), c.categoria, forma(b.forma), c.id, lid),
    ]);
    if (!r[0].meta?.changes) throw new HttpError("Esta despesa já foi paga.", 409);
    return json({ ok: true, lancamento_id: lid });
  }
  if (acao === "concluir") {
    if (!ATIVO.includes(sv.status)) throw new HttpError("Este serviço já foi concluído ou cancelado.", 409);
    const b = await lerJson(req, 30000), final = inteiro(b.valor_final_centavos, 0, MAX, "Valor faturado"), data = dataCaixa(b.data);
    const recebido = inteiro(b.recebido_centavos ?? 0, 0, MAX, "Valor recebido"); if (recebido > final) throw new HttpError("O valor recebido não pode ser maior que o faturado.");
    const resto = final - recebido, parcelas = inteiro(b.parcelas ?? 1, 1, 60, "Parcelas"); let venc = null;
    if (resto > 0) { venc = dataIso(b.vencimento, "Vencimento do que falta receber"); if (resto < parcelas) throw new HttpError("Valor pequeno demais para esse número de parcelas."); }
    const atuais = await custosDe(db, id), reais = new Map((Array.isArray(b.custos) ? b.custos : []).map(c => [String(c?.id), c]));
    const novos = (Array.isArray(b.custos) ? b.custos : []).filter(c => !c?.id && c?.descricao);
    const stm = [], gastos = []; let vencPagar = null;
    for (const c of atuais) {
      if (c.pago) { gastos.push(c.real_centavos); continue; }
      const x = reais.get(c.id); if (!x) throw new HttpError(`Informe o valor real de "${c.descricao}" (pode ser 0).`);
      const real = inteiro(x.real_centavos, 0, MAX, `Custo "${c.descricao}"`); gastos.push(real);
      if (real > 0 && x.pago === false) { vencPagar = dataIso(b.vencimento_custos, "Vencimento das despesas a pagar"); stm.push({ tipo: "pagar", c, real }); }
      else if (real > 0) stm.push({ tipo: "pago", c, real });
      else stm.push({ tipo: "zero", c });
    }
    for (const n of novos) { const real = inteiro(n.real_centavos, 0, MAX, "Novo custo"); if (!real) continue; gastos.push(real);
      const c = { id: uuid(), descricao: texto(n.descricao, 100, true, "Custo"), categoria: catSaida(n.categoria), novo: true };
      if (n.pago === false) { vencPagar = dataIso(b.vencimento_custos, "Vencimento das despesas a pagar"); stm.push({ tipo: "pagar", c, real }); } else stm.push({ tipo: "pago", c, real }); }
    // reivindica o serviço (um clique duplo não conclui duas vezes); só depois grava o resto
    const claim = await db.prepare("UPDATE servicos SET status='concluido',valor_final_centavos=?,concluido_em=?,atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND negocio_id=? AND status IN ('agendado','andamento')").bind(final, data, id, neg).run();
    if (!claim.meta?.changes) throw new HttpError("Este serviço já foi concluído ou cancelado.", 409);
    const ops = [];
    for (const x of stm) {
      const { c, real } = x, lid = x.tipo === "pago" ? uuid() : null;
      if (c.novo) ops.push(db.prepare("INSERT INTO servico_custos(id,servico_id,negocio_id,ordem,descricao,categoria,previsto_centavos,real_centavos,pago,lancamento_id) VALUES(?,?,?,?,?,?,0,?,?,?)").bind(c.id, id, neg, 200 + ops.length, c.descricao, c.categoria, real, lid ? 1 : 0, lid));
      else ops.push(db.prepare("UPDATE servico_custos SET real_centavos=?,pago=?,lancamento_id=? WHERE id=? AND servico_id=?").bind(x.tipo === "zero" ? 0 : real, lid ? 1 : 0, lid, c.id, id));
      if (x.tipo === "pago") ops.push(db.prepare("INSERT INTO lancamentos(id,negocio_id,tipo,valor_centavos,data,descricao,categoria,forma) VALUES(?,?,'saida',?,?,?,?,?)").bind(lid, neg, real, data, `${sv.codigo}: ${c.descricao}`.slice(0, 100), c.categoria, forma(b.forma_custos || b.forma)));
      if (x.tipo === "pagar") ops.push(db.prepare("INSERT INTO contas(id,negocio_id,tipo,descricao,categoria,valor_centavos,vencimento,grupo_id,servico_id) VALUES(?,?,'pagar',?,?,?,?,?,?)").bind(uuid(), neg, `${sv.codigo}: ${c.descricao}`.slice(0, 100), c.categoria, real, vencPagar, uuid(), id));
    }
    const base = { cli: [sv.cliente_id, sv.cliente_nome, sv.cliente_whatsapp], desc: `${sv.codigo}: ${sv.titulo}`.slice(0, 100) };
    if (recebido > 0) ops.push(db.prepare("INSERT INTO lancamentos(id,negocio_id,tipo,valor_centavos,data,descricao,categoria,forma) VALUES(?,?,'entrada',?,?,?,?,?)").bind(uuid(), neg, recebido, data, base.desc, "Serviços", forma(b.forma)));
    if (resto > 0) { const grupo = uuid(); dividirParcelas(resto, parcelas).forEach((v, i) => ops.push(db.prepare("INSERT INTO contas(id,negocio_id,tipo,descricao,categoria,cliente_id,cliente_nome,cliente_whatsapp,valor_centavos,vencimento,grupo_id,parcela_n,parcela_total,orcamento_id,servico_id) VALUES(?,?,'receber',?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(uuid(), neg, base.desc, "Serviços", ...base.cli, v, somarMeses(venc, i), grupo, i + 1, parcelas, sv.orcamento_id, id))); }
    try { if (ops.length) await db.batch(ops); }
    catch (e) { await db.prepare("UPDATE servicos SET status=?,valor_final_centavos=NULL,concluido_em=NULL WHERE id=? AND negocio_id=?").bind(sv.status, id, neg).run(); throw e; }   // falhou: desfaz a reivindicação
    await db.prepare("UPDATE agenda_eventos SET status='concluido' WHERE servico_id=? AND negocio_id=? AND status='agendado'").bind(id, neg).run();   // o compromisso da agenda acompanha
    const novo = { ...sv, status: "concluido", valor_final_centavos: final }, real = gastos.reduce((t, v) => t + v, 0), previsto = atuais.reduce((t, c) => t + c.previsto_centavos, 0);
    return json({ ok: true, lucro_real: lucro(final, sv.imposto_bp, real), deixou_de_ganhar: deixouDeGanhar({ combinado: sv.valor_combinado_centavos, final, previsto, real, naoRecebido: resto }) });
  }
  throw new HttpError("Não encontrado.", 404);
}
