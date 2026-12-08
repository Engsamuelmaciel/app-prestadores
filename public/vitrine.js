import { renderVitrine } from "/vitrine-render.js";
const alvo = document.getElementById("vt");
const slug = location.pathname.split("/").filter(Boolean).pop();
document.body.style.margin = "0";
try {
  const r = await fetch("/api/p/" + encodeURIComponent(slug));
  if (!r.ok) throw new Error();
  renderVitrine((await r.json()).config, alvo, { slug });
} catch {
  alvo.textContent = "Esta página não está disponível.";
  alvo.style.cssText = "padding:48px 22px;text-align:center;font-family:system-ui,sans-serif";
}
