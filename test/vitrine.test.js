import test from "node:test";
import assert from "node:assert/strict";
import { ambiente } from "./ambiente.js";
import { MODELOS } from "../public/vitrine-modelo.js";

const cfgBase = (extra = {}) => { const c = MODELOS.find(m => m.id === "eletricista").fazer(); c.perfil.whatsapp = "(11) 98888-7777"; return { ...c, ...extra }; };
const salvar = (a, s, slug, config) => a.chamar("/api/vitrine", { metodo: "PUT", sessao: s, corpo: { slug, config } });

test("vitrine: rascunho não aparece ao público até publicar; publicado mostra só o publicado", async () => {
  const a = ambiente(), s = await a.criarConta("v1@teste.com", "Elétrica do Zé");
  const g = await a.chamar("/api/vitrine", { sessao: s });
  assert.equal(g.dados.rascunho, null); assert.equal(g.dados.sugestao, "eletrica-do-ze");
  assert.equal((await salvar(a, s, "ze-eletrica", cfgBase())).status, 200);
  assert.equal((await a.chamar("/api/p/ze-eletrica")).status, 404);
  assert.equal((await a.chamar("/api/vitrine/publicar", { metodo: "POST", sessao: s, corpo: {} })).status, 200);
  const pub = await a.chamar("/api/p/ze-eletrica");
  assert.equal(pub.status, 200); assert.equal(pub.dados.config.perfil.whatsapp, "11988887777");
  const c2 = cfgBase(); c2.perfil.slogan = "NOVO TEXTO";
  await salvar(a, s, "ze-eletrica", c2);
  assert.notEqual((await a.chamar("/api/p/ze-eletrica")).dados.config.perfil.slogan, "NOVO TEXTO");
  assert.equal((await a.chamar("/api/vitrine", { sessao: s })).dados.alterado, true);
  await a.chamar("/api/vitrine/despublicar", { metodo: "POST", sessao: s, corpo: {} });
  assert.equal((await a.chamar("/api/p/ze-eletrica")).status, 404);
});

test("vitrine: endereço único, reservado e formato", async () => {
  const a = ambiente(), A = await a.criarConta("a@v.com"), B = await a.criarConta("b@v.com");
  assert.equal((await salvar(a, A, "meu-nome", cfgBase())).status, 200);
  assert.equal((await salvar(a, B, "meu-nome", cfgBase())).status, 409);
  assert.equal((await salvar(a, B, "api", cfgBase())).status, 400);
  assert.equal((await salvar(a, B, "Meu Nome!", cfgBase())).status, 400);
  assert.equal((await salvar(a, B, "ab", cfgBase())).status, 400);
});

test("vitrine: isolamento — um negócio não lê nem publica a página do outro", async () => {
  const a = ambiente(), A = await a.criarConta("a2@v.com"), B = await a.criarConta("b2@v.com");
  await salvar(a, A, "so-do-a", cfgBase());
  assert.equal((await a.chamar("/api/vitrine", { sessao: B })).dados.rascunho, null);
  assert.equal((await a.chamar("/api/vitrine/publicar", { metodo: "POST", sessao: B, corpo: {} })).status, 400);
  assert.equal((await a.chamar("/api/p/so-do-a")).status, 404);   // B não publicou nada do A
  assert.equal((await a.chamar("/api/vitrine", { metodo: "PUT", corpo: { slug: "xx1", config: cfgBase() } })).status, 401);
});

test("vitrine: conteúdo é saneado (limites, tipos, urls) e exige WhatsApp para publicar", async () => {
  const a = ambiente(), s = await a.criarConta("c@v.com");
  const c = cfgBase();
  c.blocos.push({ tipo: "links", titulo: "L", itens: [{ rotulo: "ruim", url: "javascript:alert(1)" }, { rotulo: "bom", url: "https://exemplo.com/x" }] });
  c.blocos.push({ tipo: "inexistente" });
  assert.equal((await salvar(a, s, "san-1", c)).status, 400);
  c.blocos.pop();
  c.blocos[0].titulo = "<img src=x onerror=alert(1)>" + "a".repeat(200);
  assert.equal((await salvar(a, s, "san-1", c)).status, 200);
  const r = (await a.chamar("/api/vitrine", { sessao: s })).dados.rascunho;
  const links = r.blocos.find(b => b.tipo === "links");
  assert.deepEqual(links.itens.map(i => i.rotulo), ["bom"]);
  assert.ok(r.blocos[0].titulo.length <= 60);
  const sem = cfgBase(); sem.perfil.whatsapp = "";
  await salvar(a, s, "san-1", sem);
  assert.equal((await a.chamar("/api/vitrine/publicar", { metodo: "POST", sessao: s, corpo: {} })).status, 400);
  const mau = cfgBase(); mau.perfil.whatsapp = "123";
  assert.equal((await salvar(a, s, "san-1", mau)).status, 400);
  const muitos = cfgBase(); muitos.blocos = Array.from({ length: 21 }, () => ({ tipo: "divisor" }));
  assert.equal((await salvar(a, s, "san-1", muitos)).status, 400);
});

test("vitrine: página pública /v/slug põe título e prévia escapados; pausada some", async () => {
  const a = ambiente(), s = await a.criarConta("d@v.com");
  a.env.ASSETS = { fetch: async () => new Response("<title><!--TITULO--></title><head><!--META--></head>", { headers: { "content-type": "text/html" } }) };
  const c = cfgBase(); c.perfil.nome = 'Zé "<script>x</script>"';
  await salvar(a, s, "pag-xss", c); await a.chamar("/api/vitrine/publicar", { metodo: "POST", sessao: s, corpo: {} });
  const r = await a.chamar("/v/pag-xss");
  assert.equal(r.status, 200);
  assert.ok(!r.dados.includes("<script>x"), "nome não pode virar HTML");
  assert.match(r.dados, /og:title/); assert.match(r.dados, /&lt;script&gt;/);
  assert.equal((await a.chamar("/v/nao-existe")).status, 404);
  a.db.prepare("UPDATE negocios SET status='pausado'").run();
  assert.equal((await a.chamar("/v/pag-xss")).status, 404);
  assert.equal((await a.chamar("/api/p/pag-xss")).status, 404);
});
