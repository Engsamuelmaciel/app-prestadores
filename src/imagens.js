import { json, HttpError, lerJson, texto, whatsapp, token } from "./util.js";
import { limparImagem } from "./imagem.js";
import { sanear, MAX_BLOCOS } from "../public/vitrine-modelo.js";

const MAX_PAGINA = 5 * 1024 * 1024, MAX_PEDIDO = 3 * 1024 * 1024, QUOTA_PAGINA = 60;
const ID = /^[a-f0-9]{32}$/;
const uuid = () => crypto.randomUUID();
const MIME = { jpeg: "image/jpeg", png: "image/png" };

async function receber(req, max) {
  const cl = Number(req.headers.get("content-length") || 0);
  if (cl > max) throw new HttpError("A foto é grande demais.", 413);
  const u = new Uint8Array(await req.arrayBuffer());
  if (!u.length) throw new HttpError("Nenhuma foto recebida.");
  if (u.length > max) throw new HttpError("A foto é grande demais.", 413);
  try { return limparImagem(u); } catch (e) { throw new HttpError(e.message); }
}
async function guardar(env, neg, uso, img, pedidoId = null) {
  const id = token().slice(0, 32);
  await env.FOTOS.put(`${neg}/${id}`, img.bytes, { httpMetadata: { contentType: MIME[img.tipo] } });
  await env.DB.prepare("INSERT INTO imagens(id,negocio_id,uso,tipo,bytes,pedido_id) VALUES(?,?,?,?,?,?)").bind(id, neg, uso, img.tipo, img.bytes.length, pedidoId).run();
  return id;
}
async function servir(env, neg, id, tipo, privado) {
  const o = await env.FOTOS.get(`${neg}/${id}`);
  if (!o) throw new HttpError("Imagem não encontrada.", 404);
  return new Response(o.body, { headers: { "Content-Type": MIME[tipo], "X-Content-Type-Options": "nosniff",
    "Cache-Control": privado ? "private, max-age=3600" : "public, max-age=31536000, immutable" } });
}

// apaga imagens da página que não estão em nenhuma versão (rascunho/publicado) — chamada ao publicar
export async function limparOrfas(env, neg) {
  const v = await env.DB.prepare("SELECT rascunho, publicado FROM vitrines WHERE negocio_id=?").bind(neg).first();
  if (!v) return;
  const texto_ = (v.rascunho || "") + (v.publicado || "");
  const corte = new Date(Date.now() - 3600_000).toISOString();
  const r = await env.DB.prepare("SELECT id FROM imagens WHERE negocio_id=? AND uso='pagina' AND criado_em<?").bind(neg, corte).all();
  const sobras = r.results.map(x => x.id).filter(id => !texto_.includes(id));
  for (const id of sobras) {
    await env.FOTOS.delete(`${neg}/${id}`);
    await env.DB.prepare("DELETE FROM imagens WHERE id=? AND negocio_id=?").bind(id, neg).run();
  }
}

// ---- públicas ----
export async function imagemPublica(env, id) {
  if (!ID.test(id)) throw new HttpError("Imagem não encontrada.", 404);
  const r = await env.DB.prepare("SELECT negocio_id, tipo FROM imagens WHERE id=? AND uso='pagina'").bind(id).first();
  if (!r) throw new HttpError("Imagem não encontrada.", 404);
  return servir(env, r.negocio_id, id, r.tipo, false);
}
async function negocioDoSlug(db, slug) {
  const r = await db.prepare("SELECT v.negocio_id FROM vitrines v JOIN negocios n ON n.id=v.negocio_id WHERE v.slug=? AND v.publicado IS NOT NULL AND n.status!='pausado'").bind(slug).first();
  if (!r) throw new HttpError("Página não encontrada.", 404);
  return r.negocio_id;
}
export async function fotoPedidoPublica(req, env, slug, lim) {
  const neg = await negocioDoSlug(env.DB, slug), c = lim.ip(req);
  if (await lim.bloqueado(env.DB, ["pf:" + c], 12) || await lim.bloqueado(env.DB, ["pfn:" + neg], 200)) throw new HttpError("Muitas fotos enviadas. Tente de novo em alguns minutos.", 429);
  await lim.registrar(env.DB, ["pf:" + c, "pfn:" + neg]);
  const img = await receber(req, MAX_PEDIDO);
  return json({ ok: true, id: await guardar(env, neg, "pedido", img) }, 201);
}
export async function pedidoPublico(req, env, slug, lim) {
  const db = env.DB, neg = await negocioDoSlug(db, slug), c = lim.ip(req);
  const b = await lerJson(req, 4000);
  if (b.site) return json({ ok: true });                              // campo-isca: só robô preenche
  if (await lim.bloqueado(db, ["pp:" + c], 6) || await lim.bloqueado(db, ["ppn:" + neg], 60)) throw new HttpError("Muitos pedidos enviados. Tente de novo em alguns minutos.", 429);
  const nome = texto(b.nome, 80, true, "Nome"), descricao = texto(b.descricao, 1000, true, "Descrição");
  const wa = whatsapp(b.whatsapp); if (!wa) throw new HttpError("WhatsApp: informe DDD e número.");
  const chave = String(b.chave ?? ""); if (!/^[A-Za-z0-9-]{8,64}$/.test(chave)) throw new HttpError("Pedido inválido. Recarregue a página.");
  const ja = await db.prepare("SELECT id FROM pedidos_orcamento WHERE negocio_id=? AND chave=?").bind(neg, chave).first();
  if (ja) return json({ ok: true, id: ja.id });                        // reenvio: não duplica
  const fotos = Array.isArray(b.fotos) ? [...new Set(b.fotos)].slice(0, 3) : [];
  for (const f of fotos) {
    if (!ID.test(f) || !(await db.prepare("SELECT 1 x FROM imagens WHERE id=? AND negocio_id=? AND uso='pedido' AND pedido_id IS NULL").bind(f, neg).first())) throw new HttpError("Uma das fotos não é válida. Envie de novo.");
  }
  await lim.registrar(db, ["pp:" + c, "ppn:" + neg]);
  const id = uuid();
  await db.batch([
    db.prepare("INSERT INTO pedidos_orcamento(id,negocio_id,nome,whatsapp,descricao,chave) VALUES(?,?,?,?,?,?)").bind(id, neg, nome, wa, descricao, chave),
    ...fotos.map(f => db.prepare("UPDATE imagens SET pedido_id=? WHERE id=? AND negocio_id=?").bind(id, f, neg)),
  ]);
  return json({ ok: true, id }, 201);
}

// vira cliente (uma vez só) e marca o pedido como convertido
export async function converterEmCliente(db, neg, ped) {
  if (ped.cliente_id) return ped.cliente_id;
  const cid = uuid();
  await db.batch([
    db.prepare("INSERT INTO clientes(id,negocio_id,nome,whatsapp,observacoes) VALUES(?,?,?,?,?)").bind(cid, neg, ped.nome, ped.whatsapp, ("Pedido de orçamento: " + ped.descricao).slice(0, 500)),
    db.prepare("UPDATE pedidos_orcamento SET status='convertido', cliente_id=?, atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND negocio_id=?").bind(cid, ped.id, neg),
  ]);
  return cid;
}

// ---- fotos do serviço (privadas; só vão para a página se o prestador escolher) ----
const FOTOS_POR_SERVICO = 40;
export async function rotasFotosServico(req, env, s, p, url) {
  const db = env.DB, neg = s.negocio_id; let m;
  if ((m = /^\/api\/servicos\/([0-9a-f-]{36})\/fotos$/.exec(p))) {
    const sv = await db.prepare("SELECT id FROM servicos WHERE id=? AND negocio_id=?").bind(m[1], neg).first();
    if (!sv) throw new HttpError("Serviço não encontrado.", 404);
    if (req.method === "GET") {
      const r = await db.prepare("SELECT id,momento,copia_id,criado_em FROM imagens WHERE negocio_id=? AND uso='servico' AND servico_id=? ORDER BY criado_em").bind(neg, sv.id).all();
      return json({ itens: r.results.map(x => ({ id: x.id, momento: x.momento, na_pagina: !!x.copia_id })) });
    }
    if (req.method === "POST") {
      const momento = url.searchParams.get("momento"); if (!["antes", "durante", "depois"].includes(momento)) throw new HttpError("Diga se a foto é antes, durante ou depois.");
      const n = await db.prepare("SELECT COUNT(*) n FROM imagens WHERE negocio_id=? AND uso='servico' AND servico_id=?").bind(neg, sv.id).first();
      if (n.n >= FOTOS_POR_SERVICO) throw new HttpError(`Limite de ${FOTOS_POR_SERVICO} fotos por serviço.`, 409);
      const img = await receber(req, MAX_PAGINA), id = await guardar(env, neg, "servico", img);
      await db.prepare("UPDATE imagens SET servico_id=?, momento=? WHERE id=? AND negocio_id=?").bind(sv.id, momento, id, neg).run();
      return json({ ok: true, id }, 201);
    }
  }
  if ((m = /^\/api\/servicos\/fotos\/([a-f0-9]{32})$/.exec(p)) && req.method === "GET") {
    const r = await db.prepare("SELECT tipo FROM imagens WHERE id=? AND negocio_id=? AND uso='servico'").bind(m[1], neg).first();
    if (!r) throw new HttpError("Imagem não encontrada.", 404);
    return servir(env, neg, m[1], r.tipo, true);
  }
  if ((m = /^\/api\/servicos\/fotos\/([a-f0-9]{32})\/pagina$/.exec(p)) && req.method === "POST") {
    const f = await db.prepare("SELECT * FROM imagens WHERE id=? AND negocio_id=? AND uso='servico'").bind(m[1], neg).first();
    if (!f) throw new HttpError("Imagem não encontrada.", 404);
    if (f.copia_id) throw new HttpError("Esta foto já está na sua página.", 409);
    const legenda = texto((await lerJson(req)).legenda, 80, false, "Legenda");
    const v = await db.prepare("SELECT rascunho FROM vitrines WHERE negocio_id=?").bind(neg).first();
    if (!v) throw new HttpError("Crie a sua página primeiro (Mais › Minha página).", 409);
    const cfg = JSON.parse(v.rascunho); let gal = cfg.blocos.find(b => b.tipo === "galeria");
    if (!gal) { if (cfg.blocos.length >= MAX_BLOCOS) throw new HttpError("A página já tem o máximo de blocos."); gal = { tipo: "galeria", titulo: "Trabalhos realizados", itens: [] }; const i = cfg.blocos.findIndex(b => b.tipo === "pedido"); cfg.blocos.splice(i < 0 ? cfg.blocos.length : i, 0, gal); }
    if ((gal.itens || []).length >= 12) throw new HttpError("A galeria da página já tem 12 fotos. Remova alguma no editor da página.", 409);
    const cp = await env.FOTOS.get(`${neg}/${f.id}`); if (!cp) throw new HttpError("Imagem não encontrada.", 404);
    const bytes = new Uint8Array(await new Response(cp.body).arrayBuffer()), novo = token().slice(0, 32);
    await env.FOTOS.put(`${neg}/${novo}`, bytes, { httpMetadata: { contentType: MIME[f.tipo] } });
    await db.prepare("INSERT INTO imagens(id,negocio_id,uso,tipo,bytes) VALUES(?,?,'pagina',?,?)").bind(novo, neg, f.tipo, bytes.length).run();
    (gal.itens ||= []).push({ imagem: novo, legenda });
    let limpo; try { limpo = sanear(cfg); } catch (e) { throw new HttpError(e.message); }
    await db.batch([db.prepare("UPDATE vitrines SET rascunho=?, atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE negocio_id=?").bind(JSON.stringify(limpo), neg),
      db.prepare("UPDATE imagens SET copia_id=? WHERE id=? AND negocio_id=?").bind(novo, f.id, neg)]);
    return json({ ok: true });
  }
  throw new HttpError("Não encontrado.", 404);
}

// ---- do prestador (sessão válida; tudo filtrado por negocio_id) ----
export async function rotasImagens(req, env, s, p, url) {
  const db = env.DB, neg = s.negocio_id;
  if (p === "/api/imagens" && req.method === "POST") {
    const n = await db.prepare("SELECT COUNT(*) n FROM imagens WHERE negocio_id=? AND uso='pagina'").bind(neg).first();
    if (n.n >= QUOTA_PAGINA) throw new HttpError("Limite de fotos da página atingido. Publique a página para liberar as que não usa mais.", 409);
    const img = await receber(req, MAX_PAGINA);
    return json({ ok: true, id: await guardar(env, neg, "pagina", img) }, 201);
  }
  if (p === "/api/pedidos" && req.method === "POST") {                  // pedido que chegou por fora (WhatsApp, telefone): o prestador registra
    const b = await lerJson(req), nome = texto(b.nome, 80, true, "Nome"), zap = whatsapp(b.whatsapp), desc = texto(b.descricao, 1000, true, "O que o cliente pediu");
    if (!zap) throw new HttpError("Informe o WhatsApp do cliente para poder responder.");
    const id = uuid();
    await db.prepare("INSERT INTO pedidos_orcamento(id,negocio_id,nome,whatsapp,descricao,status,chave) VALUES(?,?,?,?,?,'visto',?)").bind(id, neg, nome, zap, desc, "manual:" + id).run();
    return json({ ok: true, id }, 201);
  }
  if (p === "/api/pedidos" && req.method === "GET") {
    const so = url.searchParams.get("status") === "novo";
    const r = await db.prepare(`SELECT id,nome,whatsapp,descricao,status,cliente_id,criado_em FROM pedidos_orcamento
      WHERE negocio_id=? ${so ? "AND status='novo'" : ""} ORDER BY criado_em DESC LIMIT 100`).bind(neg).all();
    const f = await db.prepare("SELECT id,pedido_id FROM imagens WHERE negocio_id=? AND uso='pedido' AND pedido_id IS NOT NULL ORDER BY criado_em LIMIT 600").bind(neg).all();
    const novos = await db.prepare("SELECT COUNT(*) n FROM pedidos_orcamento WHERE negocio_id=? AND status='novo'").bind(neg).first();
    return json({ novos: novos.n, itens: r.results.map(x => ({ ...x, fotos: f.results.filter(y => y.pedido_id === x.id).map(y => y.id) })) });
  }
  let m;
  if ((m = /^\/api\/pedidos\/img\/([a-f0-9]{32})$/.exec(p)) && req.method === "GET") {
    const r = await db.prepare("SELECT tipo FROM imagens WHERE id=? AND negocio_id=? AND uso='pedido'").bind(m[1], neg).first();
    if (!r) throw new HttpError("Imagem não encontrada.", 404);
    return servir(env, neg, m[1], r.tipo, true);
  }
  if ((m = /^\/api\/pedidos\/([0-9a-f-]{36})$/.exec(p)) && req.method === "PUT") {
    const b = await lerJson(req);
    if (!["novo", "visto", "descartado"].includes(b.status)) throw new HttpError("Situação inválida.");
    const r = await db.prepare("UPDATE pedidos_orcamento SET status=?, atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND negocio_id=? AND status!='convertido'").bind(b.status, m[1], neg).run();
    if (!r.meta?.changes) throw new HttpError("Pedido não encontrado.", 404);
    return json({ ok: true });
  }
  if ((m = /^\/api\/pedidos\/([0-9a-f-]{36})\/cliente$/.exec(p)) && req.method === "POST") {
    const ped = await db.prepare("SELECT * FROM pedidos_orcamento WHERE id=? AND negocio_id=?").bind(m[1], neg).first();
    if (!ped) throw new HttpError("Pedido não encontrado.", 404);
    if (ped.cliente_id) return json({ ok: true, id: ped.cliente_id });
    return json({ ok: true, id: await converterEmCliente(db, neg, ped) }, 201);
  }
  throw new HttpError("Não encontrado.", 404);
}
