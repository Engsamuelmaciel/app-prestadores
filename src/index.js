import { rotasVitrine, dadosPublicos, paginaPublica } from "./vitrine.js";
import { rotasServicos } from "./servicos.js";
import { rotaInicio } from "./inicio.js";
import { rotasAgenda } from "./agenda.js";
import { rotasFinanceiro } from "./financeiro.js";
import { rotasRecebimento, lerRecebimento } from "./recebimento.js";
import { rotasOrcamentos, orcamentoPublico, responderPublico } from "./orcamentos.js";
import { rotasImagens, rotasFotosServico, imagemPublica, fotoPedidoPublica, pedidoPublico } from "./imagens.js";
import { json, HttpError, lerJson, texto, inteiro, whatsapp, email, hashSenha, conferirSenha, token, sha256, agora, iguais, hojeBR } from "./util.js";

const SESSAO_S = 7 * 86400, JANELA_S = 15 * 60, MAX_TENTATIVAS = 5, RECUPERACAO_S = 30 * 60;
const MSG_LOGIN = "E-mail ou senha incorretos.";
const CATEGORIAS_PADRAO = {
  entrada: ["Serviços", "Outras entradas"],
  saida: ["Material", "Transporte", "Ferramentas", "Impostos", "Outras saídas"],
  despesa_servico: ["Material", "Deslocamento", "Ajudante", "Outros custos"]
};
const uuid = () => crypto.randomUUID();
const ip = req => req.headers.get("cf-connecting-ip") || "0";

// ---- limite de taxa (tabela tentativas) ----
async function bloqueado(db, chaves, max = MAX_TENTATIVAS) {
  const desde = agora() - JANELA_S;
  for (const c of chaves) {
    const r = await db.prepare("SELECT COUNT(*) n FROM tentativas WHERE chave=? AND quando>?").bind(c, desde).first();
    if (r.n >= max) return true;
  }
  return false;
}
const registrar = (db, chaves) =>
  db.batch(chaves.map(c => db.prepare("INSERT INTO tentativas(chave,quando) VALUES(?,?)").bind(c, agora())));

// ---- sessão ----
function cookieSessao(valor, segundos) {
  return `sid=${valor}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${segundos}`;
}
async function abrirSessao(db, usuario) {
  const t = token(), csrf = token();
  await db.prepare("INSERT INTO sessoes(token_hash,usuario_id,negocio_id,csrf,expira_em) VALUES(?,?,?,?,?)")
    .bind(await sha256(t), usuario.id, usuario.negocio_id, csrf, agora() + SESSAO_S).run();
  return { cookie: cookieSessao(t, SESSAO_S), csrf };
}
async function sessaoDe(db, req) {
  const m = /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.get("cookie") || "");
  if (!m) return null;
  const s = await db.prepare("SELECT s.*, u.email FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id WHERE s.token_hash=? AND s.expira_em>?")
    .bind(await sha256(m[1]), agora()).first();
  return s ? { ...s, token_hash: s.token_hash } : null;
}

// ---- rotas públicas ----
async function cadastro(req, env) {
  const db = env.DB, c = ip(req);
  if (await bloqueado(db, ["c:" + c], 10)) throw new HttpError("Muitas tentativas. Tente de novo em alguns minutos.", 429);
  await registrar(db, ["c:" + c]);
  const b = await lerJson(req);
  const mail = email(b.email), nome = texto(b.nome_negocio, 80, true, "Nome do negócio");
  const senha = String(b.senha ?? "");
  if (senha.length < 10 || senha.length > 200) throw new HttpError("A senha precisa ter pelo menos 10 caracteres.");
  if (await db.prepare("SELECT 1 x FROM usuarios WHERE email=?").bind(mail).first()) throw new HttpError("Este e-mail já tem cadastro. Entre ou recupere a senha.", 409);
  const neg = uuid(), usr = uuid();
  const fimTeste = new Date(Date.now() + 7 * 86400000).toISOString();
  const cat = Object.entries(CATEGORIAS_PADRAO).flatMap(([tipo, nomes]) =>
    nomes.map(n => db.prepare("INSERT INTO categorias(id,negocio_id,tipo,nome) VALUES(?,?,?,?)").bind(uuid(), neg, tipo, n)));
  await db.batch([
    db.prepare("INSERT INTO negocios(id,nome,fim_teste) VALUES(?,?,?)").bind(neg, nome, fimTeste),
    db.prepare("INSERT INTO usuarios(id,negocio_id,email,senha_hash) VALUES(?,?,?,?)").bind(usr, neg, mail, await hashSenha(senha)),
    db.prepare("INSERT INTO parametros(negocio_id) VALUES(?)").bind(neg),
    ...cat
  ]);
  const s = await abrirSessao(db, { id: usr, negocio_id: neg });
  return json({ ok: true, csrf: s.csrf }, 201, { "Set-Cookie": s.cookie });
}

async function entrar(req, env) {
  const db = env.DB, b = await lerJson(req);
  const mail = String(b.email ?? "").trim().toLowerCase();
  const chaves = ["e:" + await sha256(mail), "i:" + ip(req)];
  if (await bloqueado(db, chaves)) throw new HttpError("Muitas tentativas. Aguarde 15 minutos e tente de novo.", 429);
  const u = await db.prepare("SELECT id, negocio_id, senha_hash FROM usuarios WHERE email=?").bind(mail).first();
  if (!(await conferirSenha(String(b.senha ?? ""), u?.senha_hash))) {
    await registrar(db, chaves);
    throw new HttpError(MSG_LOGIN, 401);   // igual para e-mail inexistente e senha errada
  }
  await db.prepare("DELETE FROM tentativas WHERE chave=?").bind(chaves[0]).run();
  const s = await abrirSessao(db, u);
  return json({ ok: true, csrf: s.csrf }, 200, { "Set-Cookie": s.cookie });
}

// O envio do e-mail depende de provedor ainda não escolhido. Em MODO_TESTE o token volta na resposta, só para os testes.
async function recuperar(req, env) {
  const db = env.DB, chaves = ["r:" + ip(req)];
  if (await bloqueado(db, chaves)) throw new HttpError("Muitas tentativas. Aguarde alguns minutos.", 429);
  await registrar(db, chaves);
  const b = await lerJson(req);
  const u = await db.prepare("SELECT id FROM usuarios WHERE email=?").bind(String(b.email ?? "").trim().toLowerCase()).first();
  const resposta = { ok: true, mensagem: "Se este e-mail tiver cadastro, enviaremos o link para criar uma nova senha." };
  if (u) {
    const t = token();
    await db.prepare("INSERT INTO recuperacao_senha(token_hash,usuario_id,expira_em) VALUES(?,?,?)").bind(await sha256(t), u.id, agora() + RECUPERACAO_S).run();
    if (env.MODO_TESTE === "1") resposta.token_teste = t;
  }
  return json(resposta);
}
async function redefinir(req, env) {
  const db = env.DB, b = await lerJson(req), senha = String(b.senha ?? "");
  if (senha.length < 10 || senha.length > 200) throw new HttpError("A senha precisa ter pelo menos 10 caracteres.");
  const h = await sha256(String(b.token ?? ""));
  const r = await db.prepare("SELECT usuario_id FROM recuperacao_senha WHERE token_hash=? AND usado=0 AND expira_em>?").bind(h, agora()).first();
  if (!r) throw new HttpError("Este link venceu ou já foi usado. Peça um novo.", 410);
  await db.batch([
    db.prepare("UPDATE recuperacao_senha SET usado=1 WHERE token_hash=?").bind(h),
    db.prepare("UPDATE usuarios SET senha_hash=? WHERE id=?").bind(await hashSenha(senha), r.usuario_id),
    db.prepare("DELETE FROM sessoes WHERE usuario_id=?").bind(r.usuario_id)
  ]);
  return json({ ok: true });
}

// ---- rotas do prestador (sempre filtradas por negocio_id da sessão) ----
async function eu(db, s) {
  const n = await db.prepare("SELECT nome, status, fim_teste FROM negocios WHERE id=?").bind(s.negocio_id).first();
  const p = await db.prepare("SELECT ganho_mensal_centavos, horas_mes, imposto_bp, margem_bp, configurado, formas_pagamento, parcelas_max, contador_nome, contador_email, contador_whatsapp FROM parametros WHERE negocio_id=?").bind(s.negocio_id).first();
  const ped = await db.prepare("SELECT COUNT(*) n FROM pedidos_orcamento WHERE negocio_id=? AND status='novo'").bind(s.negocio_id).first();
  const v = await db.prepare("SELECT publicado FROM vitrines WHERE negocio_id=?").bind(s.negocio_id).first();
  const { negocio_id: _n, atualizado_em: _a, ...rec } = await lerRecebimento(db, s.negocio_id);
  return json({ email: s.email, recebimento: rec, negocio: { ...n, pagina_publicada: !!v?.publicado }, parametros: p, csrf: s.csrf, pedidos_novos: ped.n });
}

const FORMAS_ACEITAS = ["pix", "dinheiro", "cartao", "transferencia", "boleto"];
async function salvarPagamento(req, db, s) {                                           // como o prestador recebe (aparece no orçamento)
  const b = await lerJson(req), f = Array.isArray(b.formas) ? [...new Set(b.formas.map(String))] : [];
  if (!f.length || f.some(x => !FORMAS_ACEITAS.includes(x))) throw new HttpError("Escolha pelo menos uma forma de pagamento.");
  const par = inteiro(b.parcelas_max ?? 1, 1, 12, "Parcelas");
  await db.prepare("UPDATE parametros SET formas_pagamento=?, parcelas_max=? WHERE negocio_id=?").bind(FORMAS_ACEITAS.filter(x => f.includes(x)).join(","), par, s.negocio_id).run();
  return json({ ok: true });
}
async function salvarContador(req, db, s) {                                           // contato do contador (e-mail e/ou WhatsApp)
  const b = await lerJson(req), em = String(b.email ?? "").trim() ? email(b.email) : "", wa = whatsapp(b.whatsapp);
  await db.prepare("UPDATE parametros SET contador_nome=?, contador_email=?, contador_whatsapp=? WHERE negocio_id=?").bind(texto(b.nome, 80, false, "Nome"), em, wa, s.negocio_id).run();
  return json({ ok: true });
}
async function salvarParametros(req, db, s) {
  const b = await lerJson(req);
  const ganho = inteiro(b.ganho_mensal_centavos, 0, 99_999_999_99, "Ganho mensal desejado");
  const horas = inteiro(b.horas_mes, 1, 744, "Horas produtivas por mês");
  const imposto = inteiro(b.imposto_bp, 0, 9999, "Imposto");
  const margem = inteiro(b.margem_bp, 0, 9999, "Margem");
  if (imposto + margem >= 10000) throw new HttpError("Imposto e margem somados precisam ficar abaixo de 100 %.");
  await db.prepare("UPDATE parametros SET ganho_mensal_centavos=?, horas_mes=?, imposto_bp=?, margem_bp=?, configurado=1, atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE negocio_id=?")
    .bind(ganho, horas, imposto, margem, s.negocio_id).run();
  return json({ ok: true });
}

function dadosCliente(b) {
  return [texto(b.nome, 80, true, "Nome"), whatsapp(b.whatsapp), texto(b.endereco, 160, false, "Endereço"), texto(b.observacoes, 500, false, "Observações")];
}
const buscaLike = q => "%" + q.replace(/[\\%_]/g, m => "\\" + m) + "%";

async function clientes(req, db, s, id, url) {
  if (req.method === "GET" && !id) {
    const q = texto(url.searchParams.get("q"), 60), arq = url.searchParams.get("arquivados") === "1" ? 0 : 1;
    const like = buscaLike(q), dig = buscaLike(q.replace(/\D/g, "") || "\u0001");
    const r = await db.prepare(`SELECT id,nome,whatsapp,endereco,observacoes,ativo FROM clientes WHERE negocio_id=? AND ativo=?
      AND (?='' OR nome LIKE ? ESCAPE '\\' OR whatsapp LIKE ? ESCAPE '\\') ORDER BY nome COLLATE NOCASE LIMIT 300`).bind(s.negocio_id, arq, q, like, dig).all();
    return json({ itens: r.results });
  }
  if (req.method === "GET" && id && url.pathname.endsWith("/ficha")) {                // tudo do cliente numa chamada: histórico e totais
    const neg = s.negocio_id, hoje = hojeBR();
    const c = await db.prepare("SELECT id,nome,whatsapp,endereco,observacoes,ativo,criado_em FROM clientes WHERE id=? AND negocio_id=?").bind(id, neg).first();
    if (!c) throw new HttpError("Cliente não encontrado.", 404);
    const [sv, orc, ag, tot, rec] = await Promise.all([
      db.prepare("SELECT id,codigo,titulo,status,valor_combinado_centavos,valor_final_centavos,data_prevista,concluido_em FROM servicos WHERE negocio_id=? AND cliente_id=? ORDER BY criado_em DESC LIMIT 50").bind(neg, id).all(),
      db.prepare("SELECT id,codigo,titulo,status,total_centavos,validade FROM orcamentos WHERE negocio_id=? AND cliente_id=? ORDER BY criado_em DESC LIMIT 50").bind(neg, id).all(),
      db.prepare("SELECT id,titulo,data,hora FROM agenda_eventos WHERE negocio_id=? AND cliente_id=? AND status='agendado' AND data>=? ORDER BY data,hora LIMIT 10").bind(neg, id, hoje).all(),
      db.prepare("SELECT COUNT(*) n, COALESCE(SUM(valor_final_centavos),0) faturado FROM servicos WHERE negocio_id=? AND cliente_id=? AND status='concluido'").bind(neg, id).first(),
      db.prepare("SELECT COUNT(*) n, COALESCE(SUM(valor_centavos),0) total FROM contas WHERE negocio_id=? AND cliente_id=? AND tipo='receber' AND status='aberta'").bind(neg, id).first(),
    ]);
    return json({ cliente: c, servicos: sv.results, orcamentos: orc.results, proximos: ag.results, servicos_concluidos: tot.n, faturado_centavos: tot.faturado, a_receber_centavos: rec.total });
  }
  if (req.method === "POST" && !id) {
    const [nome, wa, end, obs] = dadosCliente(await lerJson(req));
    const novo = uuid();
    await db.prepare("INSERT INTO clientes(id,negocio_id,nome,whatsapp,endereco,observacoes) VALUES(?,?,?,?,?,?)").bind(novo, s.negocio_id, nome, wa, end, obs).run();
    return json({ ok: true, id: novo }, 201);
  }
  if (id && req.method === "PUT") {
    const b = await lerJson(req), [nome, wa, end, obs] = dadosCliente(b);
    const ativo = b.ativo === false || b.ativo === 0 ? 0 : 1;
    const r = await db.prepare("UPDATE clientes SET nome=?,whatsapp=?,endereco=?,observacoes=?,ativo=?,atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND negocio_id=?")
      .bind(nome, wa, end, obs, ativo, id, s.negocio_id).run();
    if (!r.meta.changes) throw new HttpError("Cliente não encontrado.", 404);
    return json({ ok: true });
  }
  throw new HttpError("Não encontrado.", 404);
}

function dadosServico(b) {
  const preco = inteiro(b.preco_centavos, 0, 99_999_999_99, "Preço");
  const custo = inteiro(b.custo_estimado_centavos ?? 0, 0, 99_999_999_99, "Custo estimado");
  const dur = inteiro(b.duracao_min ?? 0, 0, 1440, "Duração");
  return [texto(b.nome, 80, true, "Nome"), preco, dur, custo, texto(b.categoria, 40, false, "Categoria"), b.visivel_vitrine === false || b.visivel_vitrine === 0 ? 0 : 1];
}
async function catalogo(req, db, s, id, url) {
  if (req.method === "GET" && !id) {
    const arq = url.searchParams.get("arquivados") === "1" ? 0 : 1;
    const r = await db.prepare("SELECT id,nome,preco_centavos,duracao_min,custo_estimado_centavos,categoria,visivel_vitrine,ativo FROM catalogo_servicos WHERE negocio_id=? AND ativo=? ORDER BY nome COLLATE NOCASE LIMIT 300")
      .bind(s.negocio_id, arq).all();
    return json({ itens: r.results });
  }
  if (req.method === "POST" && !id) {
    const [nome, preco, dur, custo, cat, vit] = dadosServico(await lerJson(req));
    const novo = uuid();
    await db.prepare("INSERT INTO catalogo_servicos(id,negocio_id,nome,preco_centavos,duracao_min,custo_estimado_centavos,categoria,visivel_vitrine) VALUES(?,?,?,?,?,?,?,?)")
      .bind(novo, s.negocio_id, nome, preco, dur, custo, cat, vit).run();
    return json({ ok: true, id: novo }, 201);
  }
  if (id && req.method === "PUT") {
    const b = await lerJson(req), [nome, preco, dur, custo, cat, vit] = dadosServico(b);
    const ativo = b.ativo === false || b.ativo === 0 ? 0 : 1;
    const r = await db.prepare("UPDATE catalogo_servicos SET nome=?,preco_centavos=?,duracao_min=?,custo_estimado_centavos=?,categoria=?,visivel_vitrine=?,ativo=?,atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND negocio_id=?")
      .bind(nome, preco, dur, custo, cat, vit, ativo, id, s.negocio_id).run();
    if (!r.meta.changes) throw new HttpError("Serviço não encontrado.", 404);
    return json({ ok: true });
  }
  throw new HttpError("Não encontrado.", 404);
}

async function categorias(req, db, s) {
  if (req.method === "GET") {
    const r = await db.prepare("SELECT id,tipo,nome FROM categorias WHERE negocio_id=? ORDER BY tipo, nome COLLATE NOCASE").bind(s.negocio_id).all();
    return json({ itens: r.results });
  }
  if (req.method === "POST") {
    const b = await lerJson(req), tipo = String(b.tipo);
    if (!(tipo in CATEGORIAS_PADRAO)) throw new HttpError("Tipo de categoria inválido.");
    const nome = texto(b.nome, 40, true, "Nome");
    const novo = uuid();
    try { await db.prepare("INSERT INTO categorias(id,negocio_id,tipo,nome) VALUES(?,?,?,?)").bind(novo, s.negocio_id, tipo, nome).run(); }
    catch { throw new HttpError("Esta categoria já existe.", 409); }
    return json({ ok: true, id: novo }, 201);
  }
  throw new HttpError("Não encontrado.", 404);
}

const PUBLICAS = { "/api/cadastro": cadastro, "/api/entrar": entrar, "/api/recuperar": recuperar, "/api/redefinir": redefinir };

export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname;
    let v;
    if (req.method === "GET" && (v = /^\/v\/([a-z0-9-]{3,30})\/?$/.exec(p))) return paginaPublica(req, env, v[1]);
    if (req.method === "GET" && /^\/o\/[a-f0-9]{64}$/.test(p)) {
      const r = await env.ASSETS.fetch(new Request(new URL("/orcamento.html", req.url)));
      return new Response(r.body, { status: r.status, headers: { ...Object.fromEntries(r.headers), "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
    }
    if (!p.startsWith("/api/")) return env.ASSETS.fetch(req);
    try {
      const escrita = !["GET", "HEAD"].includes(req.method);
      // pedidos de escrita só do próprio site (defesa extra além do SameSite e do token CSRF)
      const origem = req.headers.get("origin");
      if (escrita && origem && origem !== url.origin) throw new HttpError("Origem não permitida.", 403);

      if (req.method === "GET" && (v = /^\/api\/p\/([a-z0-9-]{3,30})$/.exec(p))) return await dadosPublicos(env.DB, v[1]);
      const lim = { bloqueado, registrar, ip };
      if (req.method === "GET" && (v = /^\/api\/img\/([a-f0-9]{32})$/.exec(p))) return await imagemPublica(env, v[1]);
      if (req.method === "POST" && (v = /^\/api\/p\/([a-z0-9-]{3,30})\/(foto|pedido)$/.exec(p))) return await (v[2] === "foto" ? fotoPedidoPublica : pedidoPublico)(req, env, v[1], lim);
      if (req.method === "GET" && (v = /^\/api\/o\/([a-f0-9]{64})$/.exec(p))) return await orcamentoPublico(env.DB, v[1]);
      if (req.method === "POST" && (v = /^\/api\/o\/([a-f0-9]{64})\/responder$/.exec(p))) return await responderPublico(req, env, v[1], lim);
      if (PUBLICAS[p]) {
        if (req.method !== "POST") throw new HttpError("Método não permitido.", 405);
        return await PUBLICAS[p](req, env);
      }
      const s = await sessaoDe(env.DB, req);
      if (!s) throw new HttpError("Entre para continuar.", 401);
      if (escrita && !iguais(req.headers.get("x-csrf") || "", s.csrf)) throw new HttpError("Sessão inválida. Recarregue a página.", 403);

      const db = env.DB;
      if (p === "/api/sair" && req.method === "POST") {
        await db.prepare("DELETE FROM sessoes WHERE token_hash=?").bind(s.token_hash).run();
        return json({ ok: true }, 200, { "Set-Cookie": cookieSessao("", 0) });
      }
      if (p === "/api/eu" && req.method === "GET") return await eu(db, s);
      if (p === "/api/parametros/contador" && req.method === "PUT") return await salvarContador(req, db, s);
      if (p === "/api/parametros/pagamento" && req.method === "PUT") return await salvarPagamento(req, db, s);
      if (p === "/api/parametros" && req.method === "PUT") return await salvarParametros(req, db, s);
      let m;
      if ((m = /^\/api\/clientes(?:\/([0-9a-f-]{36})(?:\/ficha)?)?$/.exec(p))) return await clientes(req, db, s, m[1], url);
      if ((m = /^\/api\/catalogo(?:\/([0-9a-f-]{36}))?$/.exec(p))) return await catalogo(req, db, s, m[1], url);
      if (p.startsWith("/api/vitrine")) return await rotasVitrine(req, db, s, p, env);
      if (p.startsWith("/api/orcamentos")) return await rotasOrcamentos(req, db, s, p, url);
      if (/^\/api\/servicos\/(fotos\/|[0-9a-f-]{36}\/fotos$)/.test(p)) return await rotasFotosServico(req, env, s, p, url);
      if (p === "/api/servicos" || p.startsWith("/api/servicos/")) return await rotasServicos(req, db, s, p, url);
      if (p === "/api/inicio" && req.method === "GET") return await rotaInicio(db, s);
      if (p === "/api/agenda" || p.startsWith("/api/agenda/")) return await rotasAgenda(req, db, s, p, url);
      if (p === "/api/recebimento" || p === "/api/mei") return await rotasRecebimento(req, db, s, p);
      if (/^\/api\/(lancamentos|contas|financeiro)(\/|$)/.test(p)) return await rotasFinanceiro(req, db, s, p, url);
      if (p === "/api/imagens" || p.startsWith("/api/pedidos")) return await rotasImagens(req, env, s, p, url);
      if (p === "/api/categorias") return await categorias(req, db, s);
      throw new HttpError("Não encontrado.", 404);
    } catch (e) {
      if (e instanceof HttpError) return json({ erro: e.message }, e.status);
      console.error("erro interno:", e?.name);   // sem dados pessoais no log
      return json({ erro: "Algo deu errado. Tente de novo." }, 500);
    }
  }
};
