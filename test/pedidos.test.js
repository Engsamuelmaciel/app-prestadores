import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import worker from "../src/index.js";
import { ambiente } from "./ambiente.js";
import { MODELOS } from "../public/vitrine-modelo.js";
import { limparImagem } from "../src/imagem.js";

const crc = Buffer.alloc(4);
const chunk = (t, d = Buffer.alloc(0)) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); return Buffer.concat([l, Buffer.from(t), d, crc]); };
const png = (extra = []) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])), ...extra, chunk("IDAT", zlib.deflateSync(Buffer.from([0, 0, 0, 0]))), chunk("IEND")]);
const jpeg = (comExif = true) => Buffer.concat([Buffer.from([0xff, 0xd8]),
  comExif ? Buffer.concat([Buffer.from([0xff, 0xe1, 0, 21]), Buffer.from("Exif\0\0GPS-SECRETO!!")]) : Buffer.alloc(0),
  Buffer.from([0xff, 0xe0, 0, 4, 74, 70]), Buffer.from([0xff, 0xda, 0, 4, 1, 2, 9, 9, 9, 0xff, 0xd9])]);

async function subir(a, caminho, corpo, { sessao, tipo = "image/jpeg", ip } = {}) {
  const h = { "content-type": tipo, "cf-connecting-ip": ip || "9.9.9." + Math.floor(Math.random() * 250) };
  if (sessao?.cookie) h.cookie = sessao.cookie; if (sessao?.csrf) h["x-csrf"] = sessao.csrf;
  const r = await worker.fetch(new Request("https://app.teste" + caminho, { method: "POST", headers: h, body: corpo }), a.env);
  return { status: r.status, dados: await r.json().catch(() => ({})) };
}
async function pagina(a, s, slug) {
  const c = MODELOS.find(m => m.id === "eletricista").fazer(); c.perfil.whatsapp = "11988887777";
  await a.chamar("/api/vitrine", { metodo: "PUT", sessao: s, corpo: { slug, config: c } });
  await a.chamar("/api/vitrine/publicar", { metodo: "POST", sessao: s, corpo: {} });
}
const pedido = (a, slug, extra = {}, ip) => a.chamar(`/api/p/${slug}/pedido`, { metodo: "POST", ip, corpo: { nome: "Maria", whatsapp: "(21) 98888-7777", descricao: "Trocar chuveiro", chave: "chave-" + Math.random().toString(36).slice(2, 12), ...extra } });

test("imagem: tipo vem do conteúdo e metadados (EXIF/GPS, textos) são removidos", () => {
  const j = limparImagem(jpeg()); assert.equal(j.tipo, "jpeg");
  assert.ok(!Buffer.from(j.bytes).includes("GPS-SECRETO") && !Buffer.from(j.bytes).includes("Exif"));
  assert.ok(Buffer.from(j.bytes).includes("JF") && j.bytes[0] === 0xff && j.bytes.at(-1) === 0xd9);
  const p = limparImagem(png([chunk("tEXt", Buffer.from("Autor\0Zé GPS-SECRETO")), chunk("eXIf", Buffer.from("GPS-SECRETO"))]));
  assert.equal(p.tipo, "png"); assert.ok(!Buffer.from(p.bytes).includes("GPS-SECRETO") && !Buffer.from(p.bytes).includes("tEXt"));
  assert.throws(() => limparImagem(Buffer.from("<svg onload=alert(1)>")), /JPG ou PNG/);
  assert.throws(() => limparImagem(Buffer.from("GIF89a" + "x".repeat(40))), /JPG ou PNG/);
  assert.throws(() => limparImagem(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]), Buffer.alloc(30)])), /corrompida/);
});

test("imagens da página: envio exige login, vira link público e some se ficar sem uso ao publicar", async () => {
  const a = ambiente(), s = await a.criarConta("i1@teste.com");
  assert.equal((await subir(a, "/api/imagens", jpeg())).status, 401);
  assert.equal((await subir(a, "/api/imagens", Buffer.from("texto qualquer"), { sessao: s })).status, 400);
  const up = await subir(a, "/api/imagens", jpeg(), { sessao: s });
  assert.equal(up.status, 201); assert.match(up.dados.id, /^[a-f0-9]{32}$/);
  const g = await worker.fetch(new Request("https://app.teste/api/img/" + up.dados.id), a.env);
  assert.equal(g.status, 200); assert.equal(g.headers.get("content-type"), "image/jpeg");
  assert.equal((await a.chamar("/api/img/" + "0".repeat(32))).status, 404);
  // usada na página e publicada: continua
  const c = MODELOS[0].fazer(); c.perfil.whatsapp = "11988887777"; c.perfil.logo = up.dados.id;
  await a.chamar("/api/vitrine", { metodo: "PUT", sessao: s, corpo: { slug: "com-logo", config: c } });
  await a.chamar("/api/vitrine/publicar", { metodo: "POST", sessao: s, corpo: {} });
  assert.equal((await a.chamar("/api/p/com-logo")).dados.config.perfil.logo, up.dados.id);
  // foto enviada e nunca usada: o limpador só remove as com mais de 1 hora
  const solta = (await subir(a, "/api/imagens", png(), { sessao: s })).dados.id;
  a.db.prepare("UPDATE imagens SET criado_em='2020-01-01T00:00:00.000Z'").run();
  await a.chamar("/api/vitrine/publicar", { metodo: "POST", sessao: s, corpo: {} });
  assert.equal((await worker.fetch(new Request("https://app.teste/api/img/" + solta), a.env)).status, 404);
  assert.equal((await worker.fetch(new Request("https://app.teste/api/img/" + up.dados.id), a.env)).status, 200);
});

test("pedido de orçamento: grava, não duplica, valida, isca de robô e limite de taxa", async () => {
  const a = ambiente(), s = await a.criarConta("p1@teste.com");
  assert.equal((await pedido(a, "ainda-nao")).status, 404);                    // página inexistente
  await pagina(a, s, "pedidos-1");
  const chave = "chave-fixa-0001";
  const r1 = await pedido(a, "pedidos-1", { chave }), r2 = await pedido(a, "pedidos-1", { chave });
  assert.equal(r1.status, 201); assert.equal(r2.dados.id, r1.dados.id);
  assert.equal((await a.chamar("/api/pedidos", { sessao: s })).dados.itens.length, 1);
  assert.equal((await pedido(a, "pedidos-1", { whatsapp: "123" })).status, 400);
  assert.equal((await pedido(a, "pedidos-1", { nome: "" })).status, 400);
  assert.equal((await pedido(a, "pedidos-1", { descricao: "x".repeat(1001) })).status, 400);
  assert.equal((await pedido(a, "pedidos-1", { site: "http://spam" })).dados.ok, true);   // isca: finge sucesso, não grava
  assert.equal((await a.chamar("/api/pedidos", { sessao: s })).dados.itens.length, 1);
  const ip = "5.5.5.5"; let ultimo;
  for (let i = 0; i < 8; i++) ultimo = await pedido(a, "pedidos-1", {}, ip);
  assert.equal(ultimo.status, 429);
});

test("pedido com fotos: só fotos do próprio negócio; dono vê, outro negócio não; vira cliente", async () => {
  const a = ambiente(), A = await a.criarConta("pa@teste.com"), B = await a.criarConta("pb@teste.com");
  await pagina(a, A, "loja-a"); await pagina(a, B, "loja-b");
  const f1 = (await subir(a, "/api/p/loja-a/foto", jpeg())).dados.id, fB = (await subir(a, "/api/p/loja-b/foto", jpeg())).dados.id;
  assert.equal((await subir(a, "/api/p/loja-a/foto", Buffer.from("nao e foto"))).status, 400);
  assert.equal((await pedido(a, "loja-a", { fotos: [fB] })).status, 400);        // foto de outra loja
  const ok = await pedido(a, "loja-a", { fotos: [f1] }); assert.equal(ok.status, 201);
  assert.equal((await pedido(a, "loja-a", { fotos: [f1] })).status, 400);        // foto já usada
  const lista = (await a.chamar("/api/pedidos", { sessao: A })).dados;
  assert.deepEqual(lista.itens[0].fotos, [f1]); assert.equal(lista.novos, 1);
  const ver = async (s, id) => (await worker.fetch(new Request("https://app.teste/api/pedidos/img/" + id, { headers: { cookie: s.cookie } }), a.env)).status;
  assert.equal(await ver(A, f1), 200); assert.equal(await ver(B, f1), 404);
  assert.equal((await worker.fetch(new Request("https://app.teste/api/img/" + f1), a.env)).status, 404);   // foto de pedido nunca é pública
  const id = lista.itens[0].id;
  assert.equal((await a.chamar("/api/pedidos/" + id, { metodo: "PUT", sessao: B, corpo: { status: "visto" } })).status, 404);
  assert.equal((await a.chamar("/api/pedidos/" + id, { metodo: "PUT", sessao: A, corpo: { status: "visto" } })).status, 200);
  assert.equal((await a.chamar("/api/pedidos/" + id + "/cliente", { metodo: "POST", sessao: B, corpo: {} })).status, 404);
  assert.equal((await a.chamar("/api/pedidos/" + id + "/cliente", { metodo: "POST", sessao: A, corpo: {} })).status, 201);
  assert.equal((await a.chamar("/api/clientes", { sessao: A })).dados.itens[0].nome, "Maria");
  assert.equal((await a.chamar("/api/pedidos", { sessao: A })).dados.itens[0].status, "convertido");
  assert.equal((await a.chamar("/api/eu", { sessao: A })).dados.pedidos_novos, 0);
});
