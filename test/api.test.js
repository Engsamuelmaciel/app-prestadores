import test from "node:test";
import assert from "node:assert/strict";
import { ambiente, SENHA } from "./ambiente.js";

const post = (a, caminho, corpo, sessao, extra = {}) => a.chamar(caminho, { metodo: "POST", corpo, sessao, ...extra });
const put = (a, caminho, corpo, sessao) => a.chamar(caminho, { metodo: "PUT", corpo, sessao });

test("cadastro cria conta, sessão HttpOnly/Secure e parâmetros zerados", async () => {
  const a = ambiente();
  const r = await post(a, "/api/cadastro", { email: "Ana@Teste.com", senha: SENHA, nome_negocio: "Ana Elétrica" });
  assert.equal(r.status, 201);
  const cookie = r.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /Secure/); assert.match(cookie, /SameSite=Strict/);
  const eu = await a.chamar("/api/eu", { sessao: { cookie: r.cookie, csrf: r.dados.csrf } });
  assert.equal(eu.status, 200);
  assert.equal(eu.dados.email, "ana@teste.com");
  assert.equal(eu.dados.parametros.configurado, 0);
  assert.equal(eu.dados.negocio.status, "teste");
  const cats = await a.chamar("/api/categorias", { sessao: { cookie: r.cookie, csrf: r.dados.csrf } });
  assert.ok(cats.dados.itens.length >= 10);
  // senha nunca guardada em texto puro
  const u = a.db.raw.prepare("SELECT senha_hash FROM usuarios").get();
  assert.match(u.senha_hash, /^pbkdf2\$100000\$/); assert.ok(!u.senha_hash.includes(SENHA));
});

test("cadastro recusa senha curta, e-mail ruim e e-mail repetido", async () => {
  const a = ambiente();
  assert.equal((await post(a, "/api/cadastro", { email: "x@y.com", senha: "curta", nome_negocio: "X" })).status, 400);
  assert.equal((await post(a, "/api/cadastro", { email: "sem-arroba", senha: SENHA, nome_negocio: "X" })).status, 400);
  assert.equal((await a.criarConta("dup@teste.com")).status, 201);
  assert.equal((await post(a, "/api/cadastro", { email: "DUP@teste.com", senha: SENHA, nome_negocio: "Y" })).status, 409);
});

test("login: mensagem igual para e-mail inexistente e senha errada; limite de 5 tentativas", async () => {
  const a = ambiente();
  await a.criarConta("joao@teste.com");
  const ip = "9.9.9.9";
  const errada = await post(a, "/api/entrar", { email: "joao@teste.com", senha: "errada-errada" }, null, { ip });
  const inexist = await post(a, "/api/entrar", { email: "ninguem@teste.com", senha: "errada-errada" }, null, { ip });
  assert.equal(errada.status, 401); assert.equal(inexist.status, 401);
  assert.deepEqual(errada.dados, inexist.dados);
  for (let i = 0; i < 4; i++) await post(a, "/api/entrar", { email: "joao@teste.com", senha: "errada-errada" }, null, { ip: "7.7.7." + i });
  // 5 erros acumulados no e-mail: agora nem a senha certa entra
  const bloq = await post(a, "/api/entrar", { email: "joao@teste.com", senha: SENHA }, null, { ip: "8.8.8.8" });
  assert.equal(bloq.status, 429);
});

test("login certo abre sessão e sair encerra", async () => {
  const a = ambiente();
  await a.criarConta("maria@teste.com");
  const r = await post(a, "/api/entrar", { email: "maria@teste.com", senha: SENHA });
  assert.equal(r.status, 200);
  const s = { cookie: r.cookie, csrf: r.dados.csrf };
  assert.equal((await a.chamar("/api/eu", { sessao: s })).status, 200);
  assert.equal((await post(a, "/api/sair", {}, s)).status, 200);
  assert.equal((await a.chamar("/api/eu", { sessao: s })).status, 401);
});

test("sem sessão: 401; escrita sem token CSRF: 403; origem de outro site: 403", async () => {
  const a = ambiente();
  const s = await a.criarConta("csrf@teste.com");
  assert.equal((await a.chamar("/api/clientes")).status, 401);
  assert.equal((await post(a, "/api/clientes", { nome: "Z" }, { cookie: s.cookie })).status, 403);
  assert.equal((await post(a, "/api/clientes", { nome: "Z" }, { cookie: s.cookie, csrf: "x".repeat(64) })).status, 403);
  assert.equal((await post(a, "/api/clientes", { nome: "Z" }, s, { origem: "https://mal.com" })).status, 403);
  assert.equal((await post(a, "/api/clientes", { nome: "Z" }, s, { origem: "https://app.teste" })).status, 201);
});

test("recuperação de senha: token de uso único, resposta igual, derruba sessões", async () => {
  const a = ambiente();
  const s = await a.criarConta("rec@teste.com");
  const ok = await post(a, "/api/recuperar", { email: "rec@teste.com" });
  const nao = await post(a, "/api/recuperar", { email: "nao@teste.com" });
  assert.equal(ok.dados.mensagem, nao.dados.mensagem);
  assert.ok(ok.dados.token_teste && !nao.dados.token_teste);
  const t = ok.dados.token_teste;
  assert.ok(!JSON.stringify(a.db.raw.prepare("SELECT * FROM recuperacao_senha").all()).includes(t), "token só guardado como hash");
  assert.equal((await post(a, "/api/redefinir", { token: t, senha: "curta" })).status, 400);
  assert.equal((await post(a, "/api/redefinir", { token: t, senha: "Outra-Senha-456" })).status, 200);
  assert.equal((await post(a, "/api/redefinir", { token: t, senha: "Outra-Senha-789" })).status, 410);
  assert.equal((await a.chamar("/api/eu", { sessao: s })).status, 401);
  assert.equal((await post(a, "/api/entrar", { email: "rec@teste.com", senha: "Outra-Senha-456" })).status, 200);
  a.db.raw.exec("UPDATE recuperacao_senha SET usado=0, expira_em=1");
  assert.equal((await post(a, "/api/redefinir", { token: t, senha: "Outra-Senha-000" })).status, 410, "token vencido");
});

test("parâmetros: valida e exige imposto + margem < 100 %", async () => {
  const a = ambiente();
  const s = await a.criarConta("par@teste.com");
  const ok = { ganho_mensal_centavos: 500000, horas_mes: 100, imposto_bp: 600, margem_bp: 2000 };
  assert.equal((await put(a, "/api/parametros", ok, s)).status, 200);
  const eu = await a.chamar("/api/eu", { sessao: s });
  assert.deepEqual(eu.dados.parametros, { ...ok, configurado: 1, formas_pagamento: "pix,dinheiro,cartao", parcelas_max: 1, contador_nome: "", contador_email: "", contador_whatsapp: "" });
  for (const ruim of [{ imposto_bp: 6000, margem_bp: 4000 }, { horas_mes: 0 }, { horas_mes: 745 }, { ganho_mensal_centavos: -1 }, { ganho_mensal_centavos: 10.5 }, { imposto_bp: -1 }])
    assert.equal((await put(a, "/api/parametros", { ...ok, ...ruim }, s)).status, 400, JSON.stringify(ruim));
});

test("clientes: criar, validar WhatsApp, buscar, editar, arquivar", async () => {
  const a = ambiente();
  const s = await a.criarConta("cli@teste.com");
  const novo = await post(a, "/api/clientes", { nome: "José da Silva", whatsapp: "+55 (11) 91234-5678", endereco: "Rua A, 1" }, s);
  assert.equal(novo.status, 201);
  await post(a, "/api/clientes", { nome: "Ana Souza", whatsapp: "(21) 3333-4444" }, s);
  assert.equal((await post(a, "/api/clientes", { nome: "Ruim", whatsapp: "123" }, s)).status, 400);
  assert.equal((await post(a, "/api/clientes", { nome: "  " }, s)).status, 400);
  const lista = await a.chamar("/api/clientes", { sessao: s });
  assert.deepEqual(lista.dados.itens.map(c => c.nome), ["Ana Souza", "José da Silva"]);
  assert.equal(lista.dados.itens[1].whatsapp, "11912345678");
  assert.equal((await a.chamar("/api/clientes?q=jos", { sessao: s })).dados.itens.length, 1);
  assert.equal((await a.chamar("/api/clientes?q=9123", { sessao: s })).dados.itens.length, 1);
  assert.equal((await a.chamar("/api/clientes?q=%25", { sessao: s })).dados.itens.length, 0, "% é texto, não curinga");
  assert.equal((await put(a, `/api/clientes/${novo.dados.id}`, { nome: "José S.", whatsapp: "11912345678", ativo: false }, s)).status, 200);
  assert.equal((await a.chamar("/api/clientes", { sessao: s })).dados.itens.length, 1);
  assert.equal((await a.chamar("/api/clientes?arquivados=1", { sessao: s })).dados.itens[0].nome, "José S.");
});

test("catálogo: criar, validar centavos, editar, arquivar", async () => {
  const a = ambiente();
  const s = await a.criarConta("cat@teste.com");
  const n = await post(a, "/api/catalogo", { nome: "Troca de tomada", preco_centavos: 8000, duracao_min: 45, custo_estimado_centavos: 1500, categoria: "Elétrica" }, s);
  assert.equal(n.status, 201);
  for (const ruim of [{ preco_centavos: 80.5 }, { preco_centavos: -1 }, { preco_centavos: "80" }, { nome: "" }, { duracao_min: 2000 }])
    assert.equal((await post(a, "/api/catalogo", { nome: "X", preco_centavos: 100, ...ruim }, s)).status, 400, JSON.stringify(ruim));
  assert.equal((await put(a, `/api/catalogo/${n.dados.id}`, { nome: "Troca de tomada", preco_centavos: 9000, ativo: false }, s)).status, 200);
  assert.equal((await a.chamar("/api/catalogo", { sessao: s })).dados.itens.length, 0);
  assert.equal((await a.chamar("/api/catalogo?arquivados=1", { sessao: s })).dados.itens[0].preco_centavos, 9000);
});

test("ISOLAMENTO: o negócio A não lê nem altera dados do B", async () => {
  const a = ambiente();
  const A = await a.criarConta("a@teste.com"), B = await a.criarConta("b@teste.com");
  const cliA = (await post(a, "/api/clientes", { nome: "Cliente do A" }, A)).dados.id;
  const srvA = (await post(a, "/api/catalogo", { nome: "Serviço do A", preco_centavos: 1000 }, A)).dados.id;
  await post(a, "/api/clientes", { nome: "Cliente do B" }, B);
  await post(a, "/api/categorias", { tipo: "entrada", nome: "Só do A" }, A);

  assert.deepEqual((await a.chamar("/api/clientes", { sessao: B })).dados.itens.map(c => c.nome), ["Cliente do B"]);
  assert.equal((await a.chamar("/api/catalogo", { sessao: B })).dados.itens.length, 0);
  assert.ok(!(await a.chamar("/api/categorias", { sessao: B })).dados.itens.some(c => c.nome === "Só do A"));
  assert.equal((await a.chamar("/api/clientes?q=A", { sessao: B })).dados.itens.some(c => c.nome === "Cliente do A"), false);
  // B tenta alterar registros do A pelo id
  assert.equal((await put(a, `/api/clientes/${cliA}`, { nome: "Invadido" }, B)).status, 404);
  assert.equal((await put(a, `/api/catalogo/${srvA}`, { nome: "Invadido", preco_centavos: 1 }, B)).status, 404);
  // e o A segue intacto
  assert.equal((await a.chamar("/api/clientes", { sessao: A })).dados.itens[0].nome, "Cliente do A");
  assert.equal((await a.chamar("/api/catalogo", { sessao: A })).dados.itens[0].nome, "Serviço do A");
  // parâmetros de B não mexem nos de A
  await put(a, "/api/parametros", { ganho_mensal_centavos: 100000, horas_mes: 10, imposto_bp: 0, margem_bp: 0 }, B);
  assert.equal((await a.chamar("/api/eu", { sessao: A })).dados.parametros.configurado, 0);
});

test("toda tabela de dados do prestador tem negocio_id", async () => {
  const a = ambiente();
  for (const t of ["usuarios", "sessoes", "parametros", "clientes", "categorias", "catalogo_servicos"]) {
    const cols = a.db.raw.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name);
    assert.ok(cols.includes("negocio_id"), t);
  }
});

test("erros internos não vazam detalhes", async () => {
  const a = ambiente();
  const s = await a.criarConta("err@teste.com");
  a.db.raw.exec("DROP TABLE clientes");
  const r = await a.chamar("/api/clientes", { sessao: s });
  assert.equal(r.status, 500); assert.equal(r.dados.erro, "Algo deu errado. Tente de novo.");
});

test("contador: salva contato, valida e-mail e whatsapp", async () => {
  const a = ambiente();
  const r = await post(a, "/api/cadastro", { email: "c@teste.com", senha: SENHA, nome_negocio: "C" });
  const s = { cookie: r.cookie, csrf: r.dados.csrf };
  assert.equal((await put(a, "/api/parametros/contador", { nome: "Contabilidade Fictícia", email: "contador@exemplo.com", whatsapp: "(11) 91234-5678" }, s)).status, 200);
  const p = (await a.chamar("/api/eu", { sessao: s })).dados.parametros;
  assert.equal(p.contador_email, "contador@exemplo.com"); assert.equal(p.contador_whatsapp, "11912345678");
  assert.equal((await put(a, "/api/parametros/contador", { nome: "X", email: "sem-arroba", whatsapp: "" }, s)).status, 400);
  assert.equal((await put(a, "/api/parametros/contador", { nome: "X", email: "", whatsapp: "123" }, s)).status, 400);
});
