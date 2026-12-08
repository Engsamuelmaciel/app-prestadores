import worker from "../src/index.js";
import { criarBanco } from "./d1-local.js";
import { criarR2 } from "./r2-local.js";

export const SENHA = "Senha-Forte-123";
let n = 0;
export function ambiente() {
  const db = criarBanco();
  const env = { DB: db, FOTOS: criarR2(), MODO_TESTE: "1", ASSETS: { fetch: async () => new Response("estatico") } };
  const base = "https://app.teste";
  // sessão = {cookie, csrf}; ip distinto por padrão para o limite de taxa não atrapalhar outros testes
  async function chamar(caminho, { metodo = "GET", corpo, sessao, ip = "10.0.0." + (++n % 250), origem } = {}) {
    const h = { "cf-connecting-ip": ip };
    if (corpo !== undefined) h["content-type"] = "application/json";
    if (sessao?.cookie) h.cookie = sessao.cookie;
    if (sessao?.csrf) h["x-csrf"] = sessao.csrf;
    if (origem) h.origin = origem;
    const r = await worker.fetch(new Request(base + caminho, { method: metodo, headers: h, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), env);
    const txt = await r.text();
    let dados; try { dados = JSON.parse(txt); } catch { dados = txt; }
    return { status: r.status, dados, cookie: (r.headers.get("set-cookie") || "").split(";")[0], headers: r.headers };
  }
  async function criarConta(emailConta, nome = "Negócio " + emailConta) {
    const r = await chamar("/api/cadastro", { metodo: "POST", corpo: { email: emailConta, senha: SENHA, nome_negocio: nome } });
    return { status: r.status, cookie: r.cookie, csrf: r.dados.csrf };
  }
  return { env, db, chamar, criarConta };
}
