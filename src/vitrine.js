import { json, HttpError, lerJson } from "./util.js";
import { limparOrfas } from "./imagens.js";
import { sanear, validarSlug, slugDe } from "../public/vitrine-modelo.js";

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MAX_JSON = 60000;

async function livre(db, slug, negocio) {
  if (validarSlug(slug)) return false;
  const r = await db.prepare("SELECT negocio_id FROM vitrines WHERE slug=?").bind(slug).first();
  return !r || r.negocio_id === negocio;
}
// sugere um endereço livre a partir do nome do negócio (acrescenta número se preciso)
async function sugerir(db, nome, negocio) {
  const b = slugDe(nome).padEnd(3, "x");
  for (let i = 0; i < 50; i++) {
    const s = i ? `${b.slice(0, 27)}-${i + 1}` : b;
    if (await livre(db, s, negocio)) return s;
  }
  return `pagina-${Math.random().toString(36).slice(2, 8)}`;
}
function lerConfig(corpo) {
  let cfg; try { cfg = sanear(corpo); } catch (e) { throw new HttpError(e.message); }
  const txt = JSON.stringify(cfg);
  if (txt.length > MAX_JSON) throw new HttpError("A página ficou grande demais. Remova alguns textos.");
  return txt;
}
const estado = (r, extra = {}) => ({
  slug: r.slug, rascunho: JSON.parse(r.rascunho), no_ar: !!r.publicado, publicado_em: r.publicado_em,
  alterado: !!r.publicado && r.publicado !== r.rascunho, ...extra
});

// rotas do prestador (já autenticado, sempre filtradas por negocio_id da sessão)
export async function rotasVitrine(req, db, s, p, env) {
  const neg = s.negocio_id;
  const atual = () => db.prepare("SELECT * FROM vitrines WHERE negocio_id=?").bind(neg).first();
  if (p === "/api/vitrine" && req.method === "GET") {
    const r = await atual();
    if (r) return json(estado(r));
    const n = await db.prepare("SELECT nome FROM negocios WHERE id=?").bind(neg).first();
    return json({ slug: null, sugestao: await sugerir(db, n.nome, neg), rascunho: null, no_ar: false });
  }
  if (p === "/api/vitrine" && req.method === "PUT") {
    const b = await lerJson(req, 70000);
    const slug = String(b.slug ?? "");
    const erro = validarSlug(slug);
    if (erro) throw new HttpError(erro);
    if (!(await livre(db, slug, neg))) throw new HttpError("Este endereço já está em uso. Escolha outro.", 409);
    const cfg = lerConfig(b.config);
    const ant = await atual();
    // quem já publicou não pode trocar o endereço sem querer: a troca vale e o link antigo deixa de funcionar
    await db.prepare(`INSERT INTO vitrines(negocio_id,slug,rascunho) VALUES(?,?,?)
      ON CONFLICT(negocio_id) DO UPDATE SET slug=excluded.slug, rascunho=excluded.rascunho, atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now')`)
      .bind(neg, slug, cfg).run();
    return json({ ok: true, slug, trocou_endereco: !!ant && ant.slug !== slug && !!ant.publicado });
  }
  if (p === "/api/vitrine/publicar" && req.method === "POST") {
    const r = await atual(); if (!r) throw new HttpError("Salve a página antes de publicar.");
    const n = JSON.parse(r.rascunho).perfil;
    if (!n.whatsapp) throw new HttpError("Informe o WhatsApp em \"Seus dados\" para receber pedidos de orçamento.");
    await db.prepare("UPDATE vitrines SET publicado=rascunho, publicado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE negocio_id=?").bind(neg).run();
    await limparOrfas(env, neg);
    return json({ ok: true, slug: r.slug });
  }
  if (p === "/api/vitrine/despublicar" && req.method === "POST") {
    await db.prepare("UPDATE vitrines SET publicado=NULL, publicado_em=NULL WHERE negocio_id=?").bind(neg).run();
    return json({ ok: true });
  }
  throw new HttpError("Não encontrado.", 404);
}

async function publicada(db, slug) {
  return db.prepare("SELECT v.publicado, n.status FROM vitrines v JOIN negocios n ON n.id=v.negocio_id WHERE v.slug=?").bind(slug).first();
}
const visivel = r => r && r.publicado && r.status !== "pausado";

// dados públicos: só o que foi publicado (nunca o rascunho)
export async function dadosPublicos(db, slug) {
  const r = await publicada(db, slug);
  if (!visivel(r)) throw new HttpError("Página não encontrada.", 404);
  return json({ config: JSON.parse(r.publicado) }, 200, { "Cache-Control": "no-cache" });
}

// página pública /v/{slug}: o HTML recebe título e prévia (WhatsApp/Instagram) já preenchidos
export async function paginaPublica(req, env, slug) {
  const r = await publicada(env.DB, slug);
  const ok = visivel(r);
  const molde = await env.ASSETS.fetch(new Request(new URL("/vitrine.html", req.url)));
  let html = await molde.text();
  let titulo = "Página não encontrada", desc = "";
  if (ok) {
    const c = JSON.parse(r.publicado), capa = c.blocos.find(b => b.tipo === "capa");
    titulo = c.perfil.nome || capa?.titulo || "Orçamento";
    desc = c.perfil.slogan || capa?.subtitulo || "Peça seu orçamento pelo WhatsApp.";
  }
  const meta = ok
    ? `<meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${esc(desc.slice(0, 160))}"><meta property="og:type" content="website"><meta name="description" content="${esc(desc.slice(0, 160))}">`
    : `<meta name="robots" content="noindex">`;
  html = html.replace("<!--TITULO-->", esc(titulo)).replace("<!--META-->", meta);
  const h = new Headers(molde.headers);
  h.set("Content-Type", "text/html; charset=utf-8"); h.set("Cache-Control", "no-cache"); h.delete("Content-Length"); h.delete("Content-Encoding"); h.delete("ETag");
  return new Response(html, { status: ok ? 200 : 404, headers: h });
}
