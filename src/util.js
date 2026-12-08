export const enc = new TextEncoder();
const ITERACOES = 100000;   // teto do PBKDF2 no Workers

export const json = (corpo, status = 200, extra = {}) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extra }
  });

export class HttpError extends Error {
  constructor(msg, status = 400) { super(msg); this.status = status; }
}

export const hex = b => Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, "0")).join("");
export const aleatorio = n => crypto.getRandomValues(new Uint8Array(n));
export const token = () => hex(aleatorio(32));   // 256 bits
export const sha256 = async v => hex(await crypto.subtle.digest("SHA-256", enc.encode(v)));
export const agora = () => Math.floor(Date.now() / 1000);

export function iguais(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function derivar(senha, saltHex) {
  const chave = await crypto.subtle.importKey("raw", enc.encode(senha), "PBKDF2", false, ["deriveBits"]);
  const salt = new Uint8Array(saltHex.match(/../g).map(x => parseInt(x, 16)));
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: ITERACOES, hash: "SHA-256" }, chave, 256));
}
export async function hashSenha(senha) {
  const salt = hex(aleatorio(16));
  return `pbkdf2$${ITERACOES}$${salt}$${await derivar(senha, salt)}`;
}
const FALSO = "pbkdf2$100000$00000000000000000000000000000000$" + "0".repeat(64);
// Com hash vazio gasta o mesmo tempo (e-mail inexistente não se distingue de senha errada).
export async function conferirSenha(senha, codificado) {
  const p = String(codificado || FALSO).split("$");
  if (p.length !== 4 || p[0] !== "pbkdf2" || p[1] !== String(ITERACOES)) return false;
  const ok = iguais(await derivar(senha, p[2]), p[3]);
  return ok && Boolean(codificado);
}

export async function lerJson(req, max = 8192) {
  const t = await req.text();
  if (t.length > max) throw new HttpError("Dados grandes demais.", 413);
  try { const v = JSON.parse(t || "{}"); if (v && typeof v === "object" && !Array.isArray(v)) return v; } catch {}
  throw new HttpError("Dados inválidos.");
}

export const texto = (v, max, obrigatorio = false, rotulo = "Campo") => {
  const t = String(v ?? "").trim().replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  if (obrigatorio && !t) throw new HttpError(`${rotulo}: preencha.`);
  if (t.length > max) throw new HttpError(`${rotulo}: no máximo ${max} caracteres.`);
  return t;
};
export const inteiro = (v, min, max, rotulo) => {
  if (!Number.isInteger(v) || v < min || v > max) throw new HttpError(`${rotulo}: valor inválido.`);
  return v;
};
// WhatsApp brasileiro: DDD 11–99 + 8 dígitos (fixo) ou 9 + 8 dígitos (celular). Aceita +55.
export function whatsapp(v) {
  let d = String(v ?? "").replace(/\D/g, "");
  if (!d) return "";
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  const ok = /^[1-9][1-9]/.test(d) && (d.length === 10 || (d.length === 11 && d[2] === "9"));
  if (!ok) throw new HttpError("WhatsApp: informe DDD e número, por exemplo (11) 91234-5678.");
  return d;
}
export const email = v => {
  const e = String(v ?? "").trim().toLowerCase();
  if (e.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) throw new HttpError("E-mail inválido.");
  return e;
};

// Data de hoje no Brasil (UTC-3, sem horário de verão): evita virar o dia 3 h antes
export const hojeBR = (deslocDias = 0) => new Date(Date.now() - 3 * 3600_000 + deslocDias * 86400_000).toISOString().slice(0, 10);
export const dataIso = (v, rotulo = "Data") => { const t = String(v ?? ""); const d = new Date(t + "T00:00:00Z"); if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || isNaN(d) || d.toISOString().slice(0, 10) !== t) throw new HttpError(`${rotulo}: data inválida.`); return t; };
