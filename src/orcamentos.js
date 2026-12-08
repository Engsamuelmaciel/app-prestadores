import { recebimentoPublico } from "./recebimento.js";
import { json, HttpError, lerJson, texto, inteiro, whatsapp, token, sha256, hojeBR, dataIso } from "./util.js";
import { converterEmCliente } from "./imagens.js";

const uuid = () => crypto.randomUUID();
const MAX_ITENS = 40, MAX_VALOR = 99_999_999_99;
const linhaTotal = (qtd, unit) => Math.round(qtd * unit / 100);
const efetivo = (o) => (o.status === "enviado" && o.validade < hojeBR() ? "expirado" : o.status);

function lerItens(v) {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > MAX_ITENS) throw new HttpError(`No máximo ${MAX_ITENS} itens.`);
  return v.map((i, n) => ({
    descricao: texto(i?.descricao, 120, true, `Item ${n + 1}`),
    qtd_centi: inteiro(i?.qtd_centi, 1, 1_000_000, `Item ${n + 1}: quantidade`),
    valor_unit_centavos: inteiro(i?.valor_unit_centavos, 0, MAX_VALOR, `Item ${n + 1}: valor`),
  }));
}
const somar = (itens) => itens.reduce((a, i) => a + linhaTotal(i.qtd_centi, i.valor_unit_centavos), 0);

async function dadosOrc(db, neg, b) {
  const titulo = texto(b.titulo, 100, true, "Título");
  const itens = lerItens(b.itens), subtotal = somar(itens);
  const desconto = inteiro(b.desconto_centavos ?? 0, 0, MAX_VALOR, "Desconto");
  if (desconto > subtotal) throw new HttpError("O desconto não pode ser maior que o total dos itens.");
  const validade = dataIso(b.validade, "Validade");
  if (validade < hojeBR() || validade > hojeBR(365)) throw new HttpError("Validade: escolha uma data de hoje até 1 ano.");
  let cliente = { id: null, nome: texto(b.cliente_nome, 80, false), whatsapp: whatsapp(b.cliente_whatsapp) };
  if (b.cliente_id) {
    const c = await db.prepare("SELECT id,nome,whatsapp FROM clientes WHERE id=? AND negocio_id=?").bind(String(b.cliente_id), neg).first();
    if (!c) throw new HttpError("Cliente não encontrado.");
    cliente = { id: c.id, nome: c.nome, whatsapp: c.whatsapp };
  }
  return { titulo, itens, desconto, total: subtotal - desconto, validade, cliente,
    observacoes: texto(b.observacoes, 1000), condicoes: texto(b.condicoes, 500),
    custo: inteiro(b.custo_centavos ?? 0, 0, MAX_VALOR, "Custo"), imposto: inteiro(b.imposto_bp ?? 0, 0, 9999, "Imposto") };
}
async function proximoCodigo(db, neg) {
  const ano = hojeBR().slice(0, 4);
  const r = await db.prepare("SELECT COUNT(*) n FROM orcamentos WHERE negocio_id=? AND codigo LIKE ?").bind(neg, `ORC-${ano}-%`).first();
  return `ORC-${ano}-${String(r.n + 1).padStart(4, "0")}`;
}
async function gravarNovo(db, neg, d, extra = {}) {
  for (let t = 0; t < 4; t++) {
    const id = uuid(), codigo = await proximoCodigo(db, neg);
    try {
      await db.batch([
        db.prepare(`INSERT INTO orcamentos(id,negocio_id,codigo,versao,anterior_id,cliente_id,cliente_nome,cliente_whatsapp,titulo,desconto_centavos,total_centavos,custo_centavos,imposto_bp,validade,observacoes,condicoes,pedido_id)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id, neg, codigo, extra.versao || 1, extra.anterior || null, d.cliente.id, d.cliente.nome, d.cliente.whatsapp, d.titulo, d.desconto, d.total, d.custo, d.imposto, d.validade, d.observacoes, d.condicoes, extra.pedido || null),
        ...d.itens.map((i, n) => db.prepare("INSERT INTO orcamento_itens(id,orcamento_id,negocio_id,ordem,descricao,qtd_centi,valor_unit_centavos) VALUES(?,?,?,?,?,?,?)").bind(uuid(), id, neg, n, i.descricao, i.qtd_centi, i.valor_unit_centavos)),
      ]);
      return { id, codigo };
    } catch (e) { if (t === 3 || !/UNIQUE/i.test(String(e?.message))) throw e; }
  }
}
async function itensDe(db, id) {
  return (await db.prepare("SELECT descricao,qtd_centi,valor_unit_centavos FROM orcamento_itens WHERE orcamento_id=? ORDER BY ordem").bind(id).all()).results
    .map(i => ({ ...i, total_centavos: linhaTotal(i.qtd_centi, i.valor_unit_centavos) }));
}
const publico = (o) => { const { token_hash, negocio_id, ...r } = o; return { ...r, status_efetivo: efetivo(o) }; };

// ---- do prestador ----
export async function rotasOrcamentos(req, db, s, p, url) {
  const neg = s.negocio_id;
  if (p === "/api/orcamentos" && req.method === "GET") {
    const st = url.searchParams.get("status") || "";
    const r = await db.prepare("SELECT * FROM orcamentos WHERE negocio_id=? ORDER BY criado_em DESC LIMIT 300").bind(neg).all();
    let itens = r.results.map(publico);
    if (st) itens = itens.filter(o => o.status_efetivo === st);
    return json({ itens: itens.map(({ observacoes, condicoes, ...o }) => o) });
  }
  if (p === "/api/orcamentos" && req.method === "POST") {
    const b = await lerJson(req, 20000);
    if (b.pedido_id) {                                           // um toque: pedido da vitrine -> cliente + orçamento em rascunho
      const ped = await db.prepare("SELECT * FROM pedidos_orcamento WHERE id=? AND negocio_id=?").bind(String(b.pedido_id), neg).first();
      if (!ped) throw new HttpError("Pedido não encontrado.", 404);
      const ja = await db.prepare("SELECT id FROM orcamentos WHERE negocio_id=? AND pedido_id=?").bind(neg, ped.id).first();
      if (ja) return json({ ok: true, id: ja.id });
      const cid = await converterEmCliente(db, neg, ped);
      const d = await dadosOrc(db, neg, { titulo: ped.descricao.replace(/\s+/g, " ").slice(0, 100), cliente_id: cid, itens: [], validade: hojeBR(15) });
      const g = await gravarNovo(db, neg, d, { pedido: ped.id });
      return json({ ok: true, ...g }, 201);
    }
    return json({ ok: true, ...(await gravarNovo(db, neg, await dadosOrc(db, neg, b))) }, 201);
  }
  let m;
  if (!(m = /^\/api\/orcamentos\/([0-9a-f-]{36})(?:\/(enviar|versao|resposta))?$/.exec(p))) throw new HttpError("Não encontrado.", 404);
  const [, id, acao] = m;
  const o = await db.prepare("SELECT * FROM orcamentos WHERE id=? AND negocio_id=?").bind(id, neg).first();
  if (!o) throw new HttpError("Orçamento não encontrado.", 404);
  if (!acao && req.method === "GET") {
    const cb = await db.prepare("SELECT COUNT(*) n FROM contas WHERE negocio_id=? AND orcamento_id=? AND status<>'cancelada'").bind(neg, id).first();
    return json({ ...publico(o), itens: await itensDe(db, id), subtotal_centavos: o.total_centavos + o.desconto_centavos, cobrancas: cb.n });
  }
  if (!acao && req.method === "PUT") {
    if (o.status !== "rascunho") throw new HttpError("Este orçamento já foi enviado. Crie uma nova versão para alterar.", 409);
    const d = await dadosOrc(db, neg, await lerJson(req, 20000));
    await db.batch([
      db.prepare(`UPDATE orcamentos SET cliente_id=?,cliente_nome=?,cliente_whatsapp=?,titulo=?,desconto_centavos=?,total_centavos=?,custo_centavos=?,imposto_bp=?,validade=?,observacoes=?,condicoes=?,atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id=? AND negocio_id=? AND status='rascunho'`).bind(d.cliente.id, d.cliente.nome, d.cliente.whatsapp, d.titulo, d.desconto, d.total, d.custo, d.imposto, d.validade, d.observacoes, d.condicoes, id, neg),
      db.prepare("DELETE FROM orcamento_itens WHERE orcamento_id=? AND negocio_id=?").bind(id, neg),   // só as linhas do rascunho; o orçamento nunca é apagado
      ...d.itens.map((i, n) => db.prepare("INSERT INTO orcamento_itens(id,orcamento_id,negocio_id,ordem,descricao,qtd_centi,valor_unit_centavos) VALUES(?,?,?,?,?,?,?)").bind(uuid(), id, neg, n, i.descricao, i.qtd_centi, i.valor_unit_centavos)),
    ]);
    return json({ ok: true });
  }
  if (acao === "enviar" && req.method === "POST") {
    if (!["rascunho", "enviado"].includes(o.status)) throw new HttpError("Este orçamento já foi respondido.", 409);
    const itens = await itensDe(db, id);
    if (!itens.length || o.total_centavos <= 0) throw new HttpError("Inclua pelo menos um item com valor antes de enviar.");
    if (o.validade < hojeBR()) throw new HttpError("A validade já passou. Crie uma nova versão com nova validade.");
    const t = token();
    await db.prepare("UPDATE orcamentos SET status='enviado', token_hash=?, enviado_em=COALESCE(enviado_em,strftime('%Y-%m-%dT%H:%M:%fZ','now')), atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND negocio_id=?")
      .bind(await sha256(t), id, neg).run();
    return json({ ok: true, caminho: "/o/" + t });             // o código só aparece agora; gerar de novo invalida o anterior
  }
  if (acao === "versao" && req.method === "POST") {
    const itens = await itensDe(db, id);
    const d = await dadosOrc(db, neg, { ...o, cliente_id: o.cliente_id, cliente_nome: o.cliente_nome, cliente_whatsapp: o.cliente_whatsapp, itens, desconto_centavos: o.desconto_centavos, custo_centavos: o.custo_centavos, imposto_bp: o.imposto_bp, validade: o.validade < hojeBR() ? hojeBR(15) : o.validade });
    const mx = await db.prepare("SELECT MAX(versao) v FROM orcamentos WHERE negocio_id=? AND (id=? OR anterior_id=?)").bind(neg, id, id).first();
    return json({ ok: true, ...(await gravarNovo(db, neg, d, { versao: (mx.v || o.versao) + 1, anterior: id, pedido: o.pedido_id })) }, 201);
  }
  if (acao === "resposta" && req.method === "POST") {                     // cliente respondeu por fora (WhatsApp)
    const b = await lerJson(req);
    if (!["aprovado", "recusado"].includes(b.status)) throw new HttpError("Situação inválida.");
    if (!["rascunho", "enviado"].includes(o.status) || efetivo(o) === "expirado") throw new HttpError("Este orçamento não pode mais ser respondido.", 409);
    await db.prepare("UPDATE orcamentos SET status=?, respondido_em=strftime('%Y-%m-%dT%H:%M:%fZ','now'), resposta_por='prestador', atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND negocio_id=? AND status IN ('rascunho','enviado')").bind(b.status, id, neg).run();
    return json({ ok: true });
  }
  throw new HttpError("Método não permitido.", 405);
}

// ---- do cliente (link com código; só enxerga aquele orçamento) ----
async function porToken(db, t) {
  if (!/^[a-f0-9]{64}$/.test(t)) throw new HttpError("Orçamento não encontrado.", 404);
  const o = await db.prepare("SELECT * FROM orcamentos WHERE token_hash=?").bind(await sha256(t)).first();
  if (!o) throw new HttpError("Orçamento não encontrado.", 404);
  return o;
}
export async function orcamentoPublico(db, t) {
  const o = await porToken(db, t);
  const v = await db.prepare("SELECT publicado, rascunho FROM vitrines WHERE negocio_id=?").bind(o.negocio_id).first();
  const perfil = v ? JSON.parse(v.publicado || v.rascunho).perfil : {};
  const n = await db.prepare("SELECT nome FROM negocios WHERE id=?").bind(o.negocio_id).first();
  const itens = await itensDe(db, o.id);
  return json({ codigo: o.codigo, versao: o.versao, titulo: o.titulo, cliente_nome: o.cliente_nome, itens, desconto_centavos: o.desconto_centavos,
    subtotal_centavos: o.total_centavos + o.desconto_centavos, total_centavos: o.total_centavos, validade: o.validade, observacoes: o.observacoes, condicoes: o.condicoes,
    status: efetivo(o), respondido_em: o.respondido_em, pagamento: ["enviado", "aprovado"].includes(efetivo(o)) ? await recebimentoPublico(db, o.negocio_id) : null, negocio: { nome: perfil.nome || n.nome, whatsapp: perfil.whatsapp || "", logo: perfil.logo || "" } },
    200, { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
}
export async function responderPublico(req, env, t, lim) {
  const db = env.DB, c = lim.ip(req);
  if (await lim.bloqueado(db, ["or:" + c], 30)) throw new HttpError("Muitas tentativas. Tente de novo em alguns minutos.", 429);
  await lim.registrar(db, ["or:" + c]);
  const o = await porToken(db, t), b = await lerJson(req);
  const novo = { aprovar: "aprovado", recusar: "recusado" }[b.acao];
  if (!novo) throw new HttpError("Ação inválida.");
  if (o.status === novo) return json({ ok: true, status: novo });                              // repetiu a mesma resposta: não muda nada
  if (o.status !== "enviado") throw new HttpError("Este orçamento já foi respondido.", 409);
  if (efetivo(o) === "expirado") throw new HttpError("Este orçamento venceu. Peça um novo ao prestador.", 410);
  const r = await db.prepare("UPDATE orcamentos SET status=?, respondido_em=strftime('%Y-%m-%dT%H:%M:%fZ','now'), resposta_por='cliente', atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND status='enviado'").bind(novo, o.id).run();
  if (!r.meta?.changes) throw new HttpError("Este orçamento já foi respondido.", 409);       // outra resposta chegou primeiro
  return json({ ok: true, status: novo });
}
