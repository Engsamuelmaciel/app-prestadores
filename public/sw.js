// Guarda só a "casca" do app para abrir rápido e sem rede. Dados (/api) nunca ficam em cache.
const VERSAO = "app-v21";
const CASCA = ["/", "/index.html", "/app.js", "/orcamentos.js", "/financeiro.js", "/agenda.js", "/inicio.js", "/servicos.js", "/voz.js", "/pix.js", "/mei.js", "/recebimento.js", "/hora.js", "/voz-parser.js", "/servico-modelo.js", "/financeiro-modelo.js", "/dinheiro.js", "/style.css", "/vitrine.css", "/vitrine-modelo.js", "/vitrine-render.js", "/editor.js", "/imagem.js", "/manifest.json", "/icons/icon.svg"];
self.addEventListener("install", e => { e.waitUntil(caches.open(VERSAO).then(c => c.addAll(CASCA)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  // rede primeiro (sempre a versão nova); sem rede, usa a cópia guardada
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(VERSAO).then(x => x.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request).then(r => r || caches.match("/index.html"))));
});
