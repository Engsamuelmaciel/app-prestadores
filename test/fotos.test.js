import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { ambiente } from "./ambiente.js";
import { MODELOS } from "../public/vitrine-modelo.js";

const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from([0xff, 0xe0, 0, 4, 74, 70]), Buffer.from([0xff, 0xda, 0, 4, 1, 2, 9, 9, 9, 0xff, 0xd9])]);
const subir = async (a, caminho, s) => { const r = await worker.fetch(new Request("https://app.teste" + caminho, { method: "POST", headers: { "content-type": "image/jpeg", cookie: s.cookie, "x-csrf": s.csrf }, body: jpeg() }), a.env); return { status: r.status, dados: await r.json().catch(() => ({})) }; };

test("fotos do serviço: privadas, isoladas, e só vão ao rascunho da página quando o prestador escolhe", async () => {
  const a = ambiente(), s = await a.criarConta("f1@teste.com"), o = await a.criarConta("f2@teste.com");
  const sv = (await a.chamar("/api/servicos", { metodo: "POST", sessao: s, corpo: { titulo: "Pintura", valor_combinado_centavos: 50000 } })).dados.id;
  assert.equal((await subir(a, `/api/servicos/${sv}/fotos?momento=meio`, s)).status, 400);
  const f = await subir(a, `/api/servicos/${sv}/fotos?momento=antes`, s); assert.equal(f.status, 201);
  const l = (await a.chamar(`/api/servicos/${sv}/fotos`, { sessao: s })).dados.itens; assert.equal(l.length, 1); assert.equal(l[0].momento, "antes"); assert.equal(l[0].na_pagina, false);
  assert.equal((await worker.fetch(new Request(`https://app.teste/api/servicos/fotos/${f.dados.id}`, { headers: { cookie: s.cookie } }), a.env)).status, 200);
  assert.equal((await worker.fetch(new Request(`https://app.teste/api/servicos/fotos/${f.dados.id}`, { headers: { cookie: o.cookie } }), a.env)).status, 404);   // outro negócio
  assert.equal((await worker.fetch(new Request(`https://app.teste/api/img/${f.dados.id}`), a.env)).status, 404);                                                 // não é pública
  assert.equal((await subir(a, `/api/servicos/${sv}/fotos?momento=antes`, o)).status, 404);
  const pag = () => a.chamar(`/api/servicos/fotos/${f.dados.id}/pagina`, { metodo: "POST", sessao: s, corpo: { legenda: "Sala pintada" } });
  assert.equal((await pag()).status, 409);                                                                                                                      // sem página ainda
  const c = MODELOS.find(m => m.id === "eletricista").fazer(); c.perfil.whatsapp = "11988887777";
  await a.chamar("/api/vitrine", { metodo: "PUT", sessao: s, corpo: { slug: "pintor-f1", config: c } });
  assert.equal((await pag()).status, 200); assert.equal((await pag()).status, 409);
  const rasc = (await a.chamar("/api/vitrine", { sessao: s })).dados.rascunho, gal = rasc.blocos.find(b => b.tipo === "galeria");
  assert.equal(gal.itens.length, 1); assert.equal(gal.itens[0].legenda, "Sala pintada");
  assert.equal((await worker.fetch(new Request(`https://app.teste/api/img/${gal.itens[0].imagem}`), a.env)).status, 200);                                       // cópia pública (a página só mostra o publicado)
  assert.equal((await a.chamar(`/api/p/pintor-f1`)).status, 404);                                                                                               // não publicou: nada no ar
});
