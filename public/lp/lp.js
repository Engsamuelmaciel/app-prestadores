"use strict";
const $ = (id) => document.getElementById(id);
const base = () => new URL("../", location.href).href; // endereço do app (pasta acima de /lp/)

function aviso(msg) {
  const t = $("toast"); if (!t) return;
  t.textContent = msg; t.classList.add("on");
  setTimeout(() => t.classList.remove("on"), 1800);
}
async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); aviso("Copiado!"); }
  catch { aviso("Não deu para copiar. Segure e copie manualmente."); }
}
const slug = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "campanha";

// Página de divulgação
if ($("u-saida")) {
  const link = () => {
    const u = new URL(base());
    u.searchParams.set("utm_source", $("u-origem").value);
    u.searchParams.set("utm_medium", "divulgacao");
    u.searchParams.set("utm_campaign", slug($("u-campanha").value));
    return u.href;
  };
  const modelos = {
    zap: (l) => `Oi! Conheci um app que ajuda quem trabalha por conta própria a saber quanto cobrar e organizar clientes e serviços. Dá para testar 7 dias grátis: ${l}`,
    status: (l) => `Trabalha por conta própria? Descubra quanto vale a sua hora 👇\n${l}`,
    bio: (l) => `Saiba quanto vale sua hora ⏱️ Teste grátis 👇\n${l}`,
  };
  const atualizar = () => {
    $("u-saida").textContent = link();
    $("t-texto").value = modelos[$("t-modelo").value](link());
    $("t-zap").href = "https://wa.me/?text=" + encodeURIComponent($("t-texto").value);
  };
  ["u-origem", "u-campanha", "t-modelo"].forEach((id) => $(id).addEventListener("input", atualizar));
  $("t-texto").addEventListener("input", () => { $("t-zap").href = "https://wa.me/?text=" + encodeURIComponent($("t-texto").value); });
  $("u-copiar").addEventListener("click", () => copiar(link()));
  $("t-copiar").addEventListener("click", () => copiar($("t-texto").value));
  if (navigator.share) {
    $("u-compartilhar").hidden = false;
    $("u-compartilhar").addEventListener("click", () => navigator.share({ title: "App do Prestador", url: link() }).catch(() => {}));
  }
  atualizar();
}

// Landing: o link do botão leva a origem junto (utm da visita)
const utm = new URLSearchParams(location.search);
if (![...utm.keys()].every((k) => !k.startsWith("utm_"))) {
  document.querySelectorAll("[data-cta]").forEach((a) => {
    const u = new URL(a.href);
    utm.forEach((v, k) => k.startsWith("utm_") && u.searchParams.set(k, v));
    a.href = u.href;
  });
}
