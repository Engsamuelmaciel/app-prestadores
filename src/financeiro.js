import { json, HttpError, lerJson, texto, inteiro, whatsapp, hojeBR, dataIso } from "./util.js";
import { CATEGORIAS, FORMAS, dividirParcelas, somarMeses } from "../public/financeiro-modelo.js";

const uuid = () => crypto.randomUUID();
const MAX = 99_999_999_99;
export const SQL_ENT = "SUM(CASE WHEN tipo='entrada' AND estorno_de IS NULL THEN valor_centavos WHEN tipo='saida' AND estorno_de IS NOT NULL THEN -valor_centavos ELSE 0 END)";
export const SQL_SAI = "SUM(CASE WHEN tipo='saida' AND estorno_de IS NULL THEN valor_centavos WHEN tipo='entrada' AND estorno_de IS NOT NULL THEN -valor_centavos ELSE 0 END)";

const categoria = (tipoLanc, v) => {
  const c = texto(v, 40, false);
  if (c && !CATEGORIAS[tipoLanc].includes(c)) throw new HttpError("Categoria inválida.");
  return c;
};
const forma = v => { const f = String(v || "outro"); if (!FORMAS[f]) throw new HttpError("Forma de pagamento inválida."); return f; };
const dataCaixa = (v) => { const d = dataIso(v, "Data"); if (d > hojeBR()) throw new HttpError("Data: o caixa só registra o que já aconteceu (até hoje)."); if (d < hojeBR(-1830)) throw new HttpError("Data: muito antiga."); return d; };
const mesIso = (v) => { const m = String(v || hojeBR().slice(0, 7)); if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw new HttpError("Mês inválido."); return m; };
const fimDoMes = (m) => { const [a, n] = m.split("-").map(Number); return `${m}-${String(new Date(Date.UTC(a, n, 0)).getUTCDate()).padStart(2, "0")}`; };
function periodo(url) {
  const m = mesIso(url.searchParams.get("mes"));
  const de = url.searchParams.get("de") ? dataIso(url.searchParams.get("de"), "De") : `${m}-01`;
  const ate = url.searchParams.get("ate") ? dataIso(url.searchParams.get("ate"), "Até") : fimDoMes(m);
  if (ate < de) throw new HttpError("O período está invertido.");
  if ((Date.parse(ate) - Date.parse(de)) / 86400000 > 366) throw new HttpError("Escolha um período de até 366 dias.");
  return { de, ate };
}
const situacao = (c) => (c.status === "aberta" && c.vencimento < hojeBR() ? "atrasada" : c.status);
const publicaConta = (c) => { const { negocio_id, ...r } = c; return { ...r, situacao: situacao(c) }; };

export async function rotasFinanceiro(req, db, s, p, url) {
  const neg = s.negocio_id, hoje = hojeBR();

  // ---------- caixa ----------
  if (p === "/api/lancamentos" && req.method === "GET") {
    const { de, ate } = periodo(url), t = url.searchParams.get("tipo"), q = url.searchParams.get("q") || "";
    let sql = "SELECT * FROM lancamentos WHERE negocio_id=? AND data BETWEEN ? AND ?"; const b = [neg, de, ate];
    if (t === "entrada" || t === "saida") { sql += " AND tipo=?"; b.push(t); }
    if (q) { sql += " AND descricao LIKE ? ESCAPE '\\'"; b.push("%" + q.replace(/[\\%_]/g, "\\$&") + "%"); }
    const r = await db.prepare(sql + " ORDER BY data DESC, criado_em DESC LIMIT 500").bind(...b).all();
    const estornados = new Set((await db.prepare("SELECT estorno_de FROM lancamentos WHERE negocio_id=? AND estorno_de IS NOT NULL").bind(neg).all()).results.map(x => x.estorno_de));
    return json({ itens: r.results.map(({ negocio_id, ...l }) => ({ ...l, estornado: estornados.has(l.id) })) });
  }
  if (p === "/api/lancamentos" && req.method === "POST") {
    const b = await lerJson(req);
    if (!["entrada", "saida"].includes(b.tipo)) throw new HttpError("Escolha entrada ou saída.");
    const id = uuid();
    await db.prepare("INSERT INTO lancamentos(id,negocio_id,tipo,valor_centavos,data,descricao,categoria,forma) VALUES(?,?,?,?,?,?,?,?)")
      .bind(id, neg, b.tipo, inteiro(b.valor_centavos, 1, MAX, "Valor"), dataCaixa(b.data), texto(b.descricao, 100, true, "Descrição"), categoria(b.tipo, b.categoria), forma(b.forma)).run();
    return json({ ok: true, id }, 201);
  }
  let m;
  if ((m = /^\/api\/lancamentos\/([0-9a-f-]{36})\/estornar$/.exec(p)) && req.method === "POST") {
    const b = await lerJson(req), motivo = texto(b.motivo, 200, true, "Motivo");
    const l = await db.prepare("SELECT * FROM lancamentos WHERE id=? AND negocio_id=?").bind(m[1], neg).first();
    if (!l) throw new HttpError("Lançamento não encontrado.", 404);
    if (l.estorno_de) throw new HttpError("Um estorno não pode ser estornado. Registre um novo lançamento.", 409);
    const eid = uuid();
    try {
      await db.batch([
        db.prepare("INSERT INTO lancamentos(id,negocio_id,tipo,valor_centavos,data,descricao,categoria,forma,conta_id,estorno_de,motivo) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
          .bind(eid, neg, l.tipo === "entrada" ? "saida" : "entrada", l.valor_centavos, l.data, "Estorno: " + l.descricao.slice(0, 90), l.categoria, l.forma, l.conta_id, l.id, motivo),
        // a conta volta a ficar aberta, para poder ser paga de novo (só se ainda estiver como paga)
        db.prepare("UPDATE contas SET status='aberta', pago_em=NULL WHERE id=? AND negocio_id=? AND status='paga'").bind(l.conta_id, neg),
      ]);
    } catch (e) { if (/UNIQUE/i.test(String(e?.message))) throw new HttpError("Este lançamento já foi estornado.", 409); throw e; }
    return json({ ok: true, id: eid });
  }

  // ---------- contas a pagar / receber ----------
  if (p === "/api/contas" && req.method === "GET") {
    const tipo = url.searchParams.get("tipo"), sit = url.searchParams.get("situacao") || "", q = url.searchParams.get("q") || "";
    let sql = "SELECT * FROM contas WHERE negocio_id=?"; const b = [neg];
    if (tipo === "receber" || tipo === "pagar") { sql += " AND tipo=?"; b.push(tipo); }
    if (sit === "aberta") sql += " AND status='aberta'";
    else if (sit === "atrasada") { sql += " AND status='aberta' AND vencimento<?"; b.push(hoje); }
    else if (sit === "paga" || sit === "cancelada") { sql += " AND status=?"; b.push(sit); }
    if (q) { sql += " AND (descricao LIKE ? ESCAPE '\\' OR cliente_nome LIKE ? ESCAPE '\\')"; const l = "%" + q.replace(/[\\%_]/g, "\\$&") + "%"; b.push(l, l); }
    const r = await db.prepare(sql + (sit === "paga" ? " ORDER BY pago_em DESC" : " ORDER BY vencimento ASC") + ", parcela_n LIMIT 300").bind(...b).all();
    return json({ itens: r.results.map(publicaConta) });
  }
  if (p === "/api/contas" && req.method === "POST") {
    const b = await lerJson(req);
    let tipo = b.tipo, desc, total, cli = { id: null, nome: "", whatsapp: "" }, orc = null;
    if (b.orcamento_id) {                                          // cobrança a partir de um orçamento aprovado
      orc = await db.prepare("SELECT * FROM orcamentos WHERE id=? AND negocio_id=?").bind(String(b.orcamento_id), neg).first();
      if (!orc) throw new HttpError("Orçamento não encontrado.", 404);
      if (orc.status !== "aprovado") throw new HttpError("Só dá para cobrar um orçamento aprovado.", 409);
      const ja = await db.prepare("SELECT COUNT(*) n FROM contas WHERE negocio_id=? AND orcamento_id=? AND status<>'cancelada'").bind(neg, orc.id).first();
      if (ja.n) throw new HttpError("Este orçamento já tem cobranças geradas. Cancele as antigas para gerar de novo.", 409);
      tipo = "receber"; desc = texto(b.descricao, 100, false) || orc.titulo; total = orc.total_centavos;
      cli = { id: orc.cliente_id, nome: orc.cliente_nome, whatsapp: orc.cliente_whatsapp };
    } else {
      if (!["receber", "pagar"].includes(tipo)) throw new HttpError("Escolha a receber ou a pagar.");
      desc = texto(b.descricao, 100, true, "Descrição"); total = inteiro(b.valor_centavos, 1, MAX, "Valor");
      if (b.cliente_id) {
        const c = await db.prepare("SELECT id,nome,whatsapp FROM clientes WHERE id=? AND negocio_id=?").bind(String(b.cliente_id), neg).first();
        if (!c) throw new HttpError("Cliente não encontrado.");
        cli = c;
      }
    }
    const n = inteiro(b.parcelas ?? 1, 1, 60, "Parcelas"), venc = dataIso(b.vencimento, "Vencimento");
    if (venc < hojeBR(-365) || venc > hojeBR(365 * 5)) throw new HttpError("Vencimento: escolha uma data próxima (de 1 ano atrás a 5 anos).");
    if (total < n) throw new HttpError("Valor pequeno demais para esse número de parcelas.");
    const cat = categoria(tipo === "receber" ? "entrada" : "saida", b.categoria), grupo = uuid(), vals = dividirParcelas(total, n);
    await db.batch(vals.map((v, i) => db.prepare("INSERT INTO contas(id,negocio_id,tipo,descricao,categoria,cliente_id,cliente_nome,cliente_whatsapp,valor_centavos,vencimento,grupo_id,parcela_n,parcela_total,orcamento_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(uuid(), neg, tipo, desc, cat, cli.id, cli.nome, cli.whatsapp, v, somarMeses(venc, i), grupo, i + 1, n, orc?.id ?? null)));
    return json({ ok: true, grupo_id: grupo, parcelas: n }, 201);
  }
  if ((m = /^\/api\/contas\/([0-9a-f-]{36})\/(baixar|cancelar)$/.exec(p)) && req.method === "POST") {
    const c = await db.prepare("SELECT * FROM contas WHERE id=? AND negocio_id=?").bind(m[1], neg).first();
    if (!c) throw new HttpError("Conta não encontrada.", 404);
    const b = await lerJson(req);
    if (m[2] === "cancelar") {
      const motivo = texto(b.motivo, 200, true, "Motivo");
      const r = await db.prepare("UPDATE contas SET status='cancelada', cancelado_motivo=? WHERE id=? AND negocio_id=? AND status='aberta'").bind(motivo, c.id, neg).run();
      if (!r.meta?.changes) throw new HttpError("Só dá para cancelar uma conta em aberto.", 409);
      return json({ ok: true });
    }
    const data = dataCaixa(b.data ?? hoje), f = forma(b.forma), lid = uuid();
    // um lote só: grava o dinheiro no caixa E marca a conta como paga; se a conta já não estiver aberta, nada acontece
    const r = await db.batch([
      db.prepare(`INSERT INTO lancamentos(id,negocio_id,tipo,valor_centavos,data,descricao,categoria,forma,conta_id)
        SELECT ?,negocio_id,CASE tipo WHEN 'receber' THEN 'entrada' ELSE 'saida' END,valor_centavos,?,
          descricao||CASE WHEN parcela_total>1 THEN ' ('||parcela_n||'/'||parcela_total||')' ELSE '' END,categoria,?,id
        FROM contas WHERE id=? AND negocio_id=? AND status='aberta'`).bind(lid, data, f, c.id, neg),
      db.prepare("UPDATE contas SET status='paga', pago_em=? WHERE id=? AND negocio_id=? AND status='aberta'").bind(data, c.id, neg),
    ]);
    if (!r[0].meta?.changes) throw new HttpError("Esta conta já foi paga ou cancelada.", 409);
    return json({ ok: true, lancamento_id: lid });
  }

  // ---------- painel e relatório ----------
  if (p === "/api/financeiro/painel" && req.method === "GET") {
    const mes = mesIso(url.searchParams.get("mes")), de = `${mes}-01`, ate = fimDoMes(mes);
    const saldo = await db.prepare("SELECT COALESCE(SUM(CASE tipo WHEN 'entrada' THEN valor_centavos ELSE -valor_centavos END),0) v FROM lancamentos WHERE negocio_id=?").bind(neg).first();
    const mm = await db.prepare(`SELECT COALESCE(${SQL_ENT},0) ent, COALESCE(${SQL_SAI},0) sai FROM lancamentos WHERE negocio_id=? AND data BETWEEN ? AND ?`).bind(neg, de, ate).first();
    const cont = (await db.prepare(`SELECT tipo, COALESCE(SUM(valor_centavos),0) total, COUNT(*) qtd,
        COALESCE(SUM(CASE WHEN vencimento<? THEN valor_centavos ELSE 0 END),0) atrasado, COALESCE(SUM(CASE WHEN vencimento<? THEN 1 ELSE 0 END),0) qtd_atrasada
        FROM contas WHERE negocio_id=? AND status='aberta' GROUP BY tipo`).bind(hoje, hoje, neg).all()).results;
    const pega = (t) => cont.find(x => x.tipo === t) || { total: 0, qtd: 0, atrasado: 0, qtd_atrasada: 0 };
    const prox = (await db.prepare("SELECT * FROM contas WHERE negocio_id=? AND status='aberta' AND vencimento<=? ORDER BY vencimento ASC LIMIT 8").bind(neg, hojeBR(7)).all()).results.map(publicaConta);
    const cats = (await db.prepare(`SELECT categoria, COALESCE(${SQL_ENT},0) ent, COALESCE(${SQL_SAI},0) sai FROM lancamentos WHERE negocio_id=? AND data BETWEEN ? AND ? GROUP BY categoria`).bind(neg, de, ate).all()).results;
    const ini = (() => { const [a, n] = mes.split("-").map(Number), t = a * 12 + (n - 1) - 5; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}-01`; })();
    const ser = (await db.prepare(`SELECT substr(data,1,7) mes, COALESCE(${SQL_ENT},0) ent, COALESCE(${SQL_SAI},0) sai FROM lancamentos WHERE negocio_id=? AND data BETWEEN ? AND ? GROUP BY substr(data,1,7)`).bind(neg, ini, ate).all()).results;
    return json({ mes, saldo_centavos: saldo.v, entradas_centavos: mm.ent, saidas_centavos: mm.sai, resultado_centavos: mm.ent - mm.sai, receber: pega("receber"), pagar: pega("pagar"), proximos: prox,
      categorias: { entrada: cats.filter(c => c.ent).map(c => ({ categoria: c.categoria || "Sem categoria", valor_centavos: c.ent })).sort((a, b) => b.valor_centavos - a.valor_centavos),
        saida: cats.filter(c => c.sai).map(c => ({ categoria: c.categoria || "Sem categoria", valor_centavos: c.sai })).sort((a, b) => b.valor_centavos - a.valor_centavos) },
      serie: ser });
  }
  if (p === "/api/financeiro/relatorio" && req.method === "GET") {
    const { de, ate } = periodo(url);
    const t = await db.prepare(`SELECT COALESCE(${SQL_ENT},0) ent, COALESCE(${SQL_SAI},0) sai, COUNT(*) n FROM lancamentos WHERE negocio_id=? AND data BETWEEN ? AND ?`).bind(neg, de, ate).first();
    const f = (await db.prepare(`SELECT forma, COALESCE(${SQL_ENT},0) ent, COALESCE(${SQL_SAI},0) sai FROM lancamentos WHERE negocio_id=? AND data BETWEEN ? AND ? GROUP BY forma`).bind(neg, de, ate).all()).results;
    const c = (await db.prepare(`SELECT categoria, COALESCE(${SQL_ENT},0) ent, COALESCE(${SQL_SAI},0) sai FROM lancamentos WHERE negocio_id=? AND data BETWEEN ? AND ? GROUP BY categoria`).bind(neg, de, ate).all()).results;
    const ab = await db.prepare("SELECT tipo, COALESCE(SUM(valor_centavos),0) v FROM contas WHERE negocio_id=? AND status='aberta' AND vencimento BETWEEN ? AND ? GROUP BY tipo").bind(neg, de, ate).all();
    return json({ de, ate, entradas_centavos: t.ent, saidas_centavos: t.sai, resultado_centavos: t.ent - t.sai, lancamentos: t.n,
      por_forma: f.map(x => ({ forma: x.forma, entradas_centavos: x.ent, saidas_centavos: x.sai })),
      por_categoria: c.map(x => ({ categoria: x.categoria || "Sem categoria", entradas_centavos: x.ent, saidas_centavos: x.sai })),
      a_receber_no_periodo_centavos: ab.results.find(x => x.tipo === "receber")?.v || 0, a_pagar_no_periodo_centavos: ab.results.find(x => x.tipo === "pagar")?.v || 0 });
  }
  if (p === "/api/financeiro/csv" && req.method === "GET") {
    const { de, ate } = periodo(url);
    const r = (await db.prepare("SELECT * FROM lancamentos WHERE negocio_id=? AND data BETWEEN ? AND ? ORDER BY data, criado_em LIMIT 5000").bind(neg, de, ate).all()).results;
    const estornados = new Set(r.filter(x => x.estorno_de).map(x => x.estorno_de));
    // texto que começa com = + - @ vira fórmula no Excel: ganha apóstrofo
    const cel = v => { let t = String(v ?? "").replace(/[\r\n]+/g, " "); if (/^[=+\-@\t]/.test(t)) t = "'" + t; return /[;"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const reais = c => (c / 100).toFixed(2).replace(".", ",");
    const linhas = [["Data", "Tipo", "Valor (R$)", "Categoria", "Forma", "Descrição", "Situação"].join(";"),
      ...r.map(x => [x.data.split("-").reverse().join("/"), x.tipo === "entrada" ? "Entrada" : "Saída", reais(x.valor_centavos), cel(x.categoria), FORMAS[x.forma] || x.forma, cel(x.descricao), x.estorno_de ? "Estorno" : estornados.has(x.id) ? "Estornado" : ""].join(";"))];
    return new Response("﻿" + linhas.join("\r\n") + "\r\n", { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="caixa-${de}-a-${ate}.csv"`, "Cache-Control": "no-store" } });
  }
  throw new HttpError("Não encontrado.", 404);
}
