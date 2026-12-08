import { somarMeses } from "../public/financeiro-modelo.js";
import { json, HttpError, lerJson, texto, inteiro, whatsapp, hojeBR, dataIso } from "./util.js";

const uuid = () => crypto.randomUUID();
const MAX = 99_999_999_99;
const minutos = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const hora = (v) => { const t = String(v ?? ""); if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new HttpError("Horário: use o formato 14:30."); return t; };
const publico = ({ negocio_id, ...e }) => e;

async function dadosEvento(db, neg, b) {
  const tipo = b.tipo === "bloqueio" ? "bloqueio" : "servico";
  const data = dataIso(b.data, "Data");
  if (data < hojeBR(-365) || data > hojeBR(730)) throw new HttpError("Data: escolha uma data próxima (de 1 ano atrás a 2 anos).");
  const h = hora(b.hora), dur = inteiro(b.duracao_min, 5, 1440, "Duração");
  if (minutos(h) + dur > 1440) throw new HttpError("O compromisso precisa terminar até a meia-noite. Divida em dois dias.");
  let cli = { id: null, nome: texto(b.cliente_nome, 80, false), whatsapp: whatsapp(b.cliente_whatsapp) };
  if (tipo === "servico" && b.cliente_id) {
    const c = await db.prepare("SELECT id,nome,whatsapp FROM clientes WHERE id=? AND negocio_id=?").bind(String(b.cliente_id), neg).first();
    if (!c) throw new HttpError("Cliente não encontrado.");
    cli = c;
  }
  let orc = null;
  if (tipo === "servico" && b.orcamento_id) {
    orc = await db.prepare("SELECT id FROM orcamentos WHERE id=? AND negocio_id=?").bind(String(b.orcamento_id), neg).first();
    if (!orc) throw new HttpError("Orçamento não encontrado.");
  }
  return { tipo, titulo: texto(b.titulo, 100, true, tipo === "bloqueio" ? "Motivo do bloqueio" : "O que será feito"), cli: tipo === "bloqueio" ? { id: null, nome: "", whatsapp: "" } : cli, orc: orc?.id ?? null,
    data, hora: h, dur, local: texto(b.local, 160), obs: texto(b.observacoes, 500), valor: inteiro(b.valor_centavos ?? 0, 0, MAX, "Valor") };
}
// outros compromissos ativos no mesmo dia que se sobrepõem a [hora, hora+dur)
async function conflitos(db, neg, d, ignorarId) {
  const r = (await db.prepare("SELECT id,titulo,hora,duracao_min,tipo FROM agenda_eventos WHERE negocio_id=? AND data=? AND status IN ('agendado') AND id<>?").bind(neg, d.data, ignorarId || "").all()).results;
  const ini = minutos(d.hora), fim = ini + d.dur;
  return r.filter(e => minutos(e.hora) < fim && minutos(e.hora) + e.duracao_min > ini);
}

export async function rotasAgenda(req, db, s, p, url) {
  const neg = s.negocio_id;
  if (p === "/api/agenda" && req.method === "GET") {
    const de = dataIso(url.searchParams.get("de") || hojeBR(), "De"), ate = dataIso(url.searchParams.get("ate") || de, "Até");
    if (ate < de || (Date.parse(ate) - Date.parse(de)) / 86400000 > 62) throw new HttpError("Escolha um período de até 62 dias.");
    const r = await db.prepare("SELECT * FROM agenda_eventos WHERE negocio_id=? AND data BETWEEN ? AND ? ORDER BY data, hora LIMIT 1000").bind(neg, de, ate).all();
    return json({ itens: r.results.map(publico) });
  }
  if (p === "/api/agenda" && req.method === "POST") {
    const b = await lerJson(req), d = await dadosEvento(db, neg, b);
    const cf = b.ignorar_conflito ? [] : await conflitos(db, neg, d);
    if (cf.length) return json({ erro: "Já existe compromisso nesse horário.", conflitos: cf }, 409);
    const rep = b.repetir && d.tipo === "servico" ? { f: String(b.repetir.frequencia), n: inteiro(b.repetir.vezes, 2, 12, "Quantas vezes") } : null;
    if (rep && !["semanal", "quinzenal", "mensal"].includes(rep.f)) throw new HttpError("Repetição inválida.");
    const datas = rep ? Array.from({ length: rep.n }, (_, i) => rep.f === "mensal" ? somarMeses(d.data, i) : new Date(Date.parse(d.data + "T00:00:00Z") + i * (rep.f === "semanal" ? 7 : 14) * 864e5).toISOString().slice(0, 10)) : [d.data];
    if (rep) for (const x of datas.slice(1)) await dadosEvento(db, neg, { ...b, data: x });          // valida cada data (intervalo permitido)
    if (rep && !b.ignorar_conflito) { for (const x of datas.slice(1)) { const c2 = await conflitos(db, neg, { ...d, data: x }); if (c2.length) return json({ erro: `Já existe compromisso em ${x.split("-").reverse().join("/")} nesse horário.`, conflitos: c2 }, 409); } }
    const grupo = rep ? uuid() : null, ids = datas.map(() => uuid());
    await db.batch(datas.map((x, i) => db.prepare("INSERT INTO agenda_eventos(id,negocio_id,tipo,titulo,cliente_id,cliente_nome,cliente_whatsapp,orcamento_id,data,hora,duracao_min,local,observacoes,valor_centavos,grupo_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(ids[i], neg, d.tipo, d.titulo, d.cli.id, d.cli.nome, d.cli.whatsapp, i ? null : d.orc, x, d.hora, d.dur, d.local, d.obs, d.valor, grupo)));
    return json({ ok: true, id: ids[0], criados: ids.length, grupo_id: grupo }, 201);
  }
  const m = /^\/api\/agenda\/([0-9a-f-]{36})(?:\/(status|serie))?$/.exec(p);
  if (!m) throw new HttpError("Não encontrado.", 404);
  const e = await db.prepare("SELECT * FROM agenda_eventos WHERE id=? AND negocio_id=?").bind(m[1], neg).first();
  if (!e) throw new HttpError("Compromisso não encontrado.", 404);
  if (!m[2] && req.method === "GET") return json(publico(e));
  if (!m[2] && req.method === "PUT") {
    if (e.status !== "agendado") throw new HttpError("Só dá para editar um compromisso agendado. Reabra-o primeiro.", 409);
    const b = await lerJson(req), d = await dadosEvento(db, neg, { ...b, tipo: e.tipo });
    const cf = b.ignorar_conflito ? [] : await conflitos(db, neg, d, e.id);
    if (cf.length) return json({ erro: "Já existe compromisso nesse horário.", conflitos: cf }, 409);
    await db.prepare("UPDATE agenda_eventos SET titulo=?,cliente_id=?,cliente_nome=?,cliente_whatsapp=?,orcamento_id=?,data=?,hora=?,duracao_min=?,local=?,observacoes=?,valor_centavos=?,atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND negocio_id=? AND status='agendado'")
      .bind(d.titulo, d.cli.id, d.cli.nome, d.cli.whatsapp, d.orc, d.data, d.hora, d.dur, d.local, d.obs, d.valor, e.id, neg).run();
    return json({ ok: true });
  }
  if (m[2] === "serie" && req.method === "POST") {                       // cancela este e os próximos da série (só os ainda agendados)
    if (!e.grupo_id) throw new HttpError("Este compromisso não faz parte de uma série.", 409);
    const motivo = texto((await lerJson(req)).motivo, 200, true, "Motivo");
    const r = await db.prepare("UPDATE agenda_eventos SET status='cancelado',motivo=?,atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE negocio_id=? AND grupo_id=? AND status='agendado' AND (data>? OR (data=? AND hora>=?))").bind(motivo, neg, e.grupo_id, e.data, e.data, e.hora).run();
    return json({ ok: true, cancelados: r.meta?.changes || 0 });
  }
  if (m[2] === "status" && req.method === "POST") {
    const b = await lerJson(req), novo = b.status;
    if (!["agendado", "concluido", "faltou", "cancelado"].includes(novo)) throw new HttpError("Situação inválida.");
    if (e.tipo === "bloqueio" && !["agendado", "cancelado"].includes(novo)) throw new HttpError("Bloqueio só pode ser removido (cancelado) ou mantido.");
    const motivo = texto(b.motivo, 200, novo === "cancelado", "Motivo");
    if (novo === e.status) return json({ ok: true });
    // só sai de "agendado" para concluído/faltou/cancelado; e só volta para agendado a partir deles (reabrir)
    const de = novo === "agendado" ? ["concluido", "faltou", "cancelado"] : ["agendado"];
    if (novo === "agendado") {
      const cf = await conflitos(db, neg, { data: e.data, hora: e.hora, dur: e.duracao_min }, e.id);
      if (cf.length && !b.ignorar_conflito) return json({ erro: "Já existe compromisso nesse horário.", conflitos: cf }, 409);
    }
    const r = await db.prepare(`UPDATE agenda_eventos SET status=?,motivo=?,atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND negocio_id=? AND status IN (${de.map(() => "?").join(",")})`).bind(novo, novo === "agendado" ? "" : motivo, e.id, neg, ...de).run();
    if (!r.meta?.changes) throw new HttpError("Este compromisso mudou de situação. Atualize a tela.", 409);
    return json({ ok: true });
  }
  throw new HttpError("Método não permitido.", 405);
}
