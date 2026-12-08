// Servidor LOCAL só para ver as telas no navegador: API + arquivos de public/, banco SQLite em memória, mesma política de segurança do _headers.
// Uso: node test/servidor-local.mjs [porta]
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import worker from "../src/index.js";
import { criarBanco } from "./d1-local.js";
import { criarR2 } from "./r2-local.js";

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const porta = Number(process.argv[2]) || 8788;
const env = { DB: criarBanco(), FOTOS: criarR2(), MODO_TESTE: "1" };
env.ASSETS = { fetch: async req => estatico(new URL(req.url).pathname) };

const cab = {};
for (const l of readFileSync(join(PUBLIC, "_headers"), "utf8").split("\n")) {
  const m = l.match(/^\s+([A-Za-z-]+):\s*(.+)$/);
  if (m && m[1] !== "Cache-Control") cab[m[1]] = m[2];
}
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
function estatico(caminho) {
  let f = join(PUBLIC, decodeURIComponent(caminho));
  if (existsSync(f) && statSync(f).isDirectory() && existsSync(join(f, "index.html"))) f = join(f, "index.html");
  if (!f.startsWith(PUBLIC) || !existsSync(f) || statSync(f).isDirectory()) f = join(PUBLIC, "index.html");
  return new Response(readFileSync(f), { headers: { "Content-Type": TIPOS[extname(f)] || "application/octet-stream", ...cab } });
}
http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${porta}`);
  const corpo = ["GET", "HEAD"].includes(req.method) ? undefined : await new Promise(ok => { const p = []; req.on("data", c => p.push(c)); req.on("end", () => ok(Buffer.concat(p))); });
  const r = await worker.fetch(new Request(url, { method: req.method, headers: { ...req.headers, "cf-connecting-ip": "10.0.0.9" }, body: corpo }), env);
  const h = Object.fromEntries(r.headers);
  // o navegador local usa http: sem o atributo Secure o cookie vale em localhost
  if (h["set-cookie"]) h["set-cookie"] = h["set-cookie"].replace("; Secure", "");
  if (!url.pathname.startsWith("/api")) Object.assign(h, cab);
  res.writeHead(r.status, h);
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(porta, () => console.log(`http://localhost:${porta}`));
