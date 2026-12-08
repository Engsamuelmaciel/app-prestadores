// Desenha a vitrine a partir do JSON. Usado na página pública e na prévia do editor.
// Só usa textContent (nunca HTML) e cores por variáveis CSS pelo JS, por causa da política de segurança (CSP).
import { resolverTema } from "/vitrine-modelo.js";
import { prepararImagem } from "/imagem.js";

function h(tag, props = {}, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; k.startsWith("on") ? el.addEventListener(k.slice(2), v) : k === "class" ? (el.className = v) : k === "text" ? (el.textContent = v) : el.setAttribute(k, v); }
  el.append(...filhos.flat().filter(Boolean));
  return el;
}
const zap = (fone, msg) => `https://wa.me/55${fone}?text=${encodeURIComponent(msg)}`;
const MSG = "Olá! Vi sua página e quero pedir um orçamento.";

const img = (id, alt = "", cls = "") => h("img", { src: "/api/img/" + id, alt, class: cls, loading: "lazy", decoding: "async" });

// Formulário de pedido de orçamento. Com `slug` envia de verdade; sem (prévia no editor) fica só de mostra.
function formPedido(b, slug) {
  const f = h("form", { class: "vt-form", novalidate: "" });
  const campo = (rot, el) => h("label", { class: "vt-campo" }, h("span", { text: rot }), el);
  const nome = h("input", { name: "nome", maxlength: "80", autocomplete: "name", required: "" });
  const zapI = h("input", { name: "whatsapp", inputmode: "tel", maxlength: "16", autocomplete: "tel", required: "", placeholder: "(11) 91234-5678" });
  const desc = h("textarea", { name: "descricao", maxlength: "1000", rows: "4", required: "", placeholder: "Conte o que você precisa" });
  const isca = h("input", { name: "site", tabindex: "-1", autocomplete: "off", "aria-hidden": "true" });
  const arq = h("input", { type: "file", accept: "image/*", multiple: "", class: "vt-arq" });
  const miniaturas = h("div", { class: "vt-minis" });
  const msg = h("p", { class: "vt-msg", role: "alert", hidden: "" });
  const botao = h("button", { class: "vt-btn", type: "submit", text: b.botao || "Enviar pedido" });
  let fotos = [], chave = crypto.randomUUID();
  const mostrarFotos = () => miniaturas.replaceChildren(...fotos.map((x, i) => h("span", { class: "vt-mini" }, h("img", { src: x.url, alt: "Foto " + (i + 1) }),
    h("button", { type: "button", "aria-label": "Remover foto " + (i + 1), text: "×", onclick: () => { URL.revokeObjectURL(x.url); fotos.splice(i, 1); mostrarFotos(); } }))));
  const erro = (t) => { msg.textContent = t; msg.hidden = !t; };
  f.append(h("div", { class: "vt-isca" }, isca), campo("Seu nome", nome), campo("Seu WhatsApp (com DDD)", zapI), campo("O que você precisa?", desc),
    h("div", { class: "vt-campo" }, h("span", { text: "Fotos (opcional, até 3)" }), arq, miniaturas), msg, botao);
  if (!slug) { botao.disabled = true; f.append(h("p", { class: "vt-peq", text: "Prévia: o formulário funciona na página publicada." })); return f; }
  arq.addEventListener("change", async () => {
    erro("");
    for (const a of [...arq.files]) {
      if (fotos.length >= 3) break;
      try { const blob = await prepararImagem(a, { max: 1280 }); fotos.push({ blob, url: URL.createObjectURL(blob) }); } catch (e) { erro(e.message); }
    }
    arq.value = ""; mostrarFotos();
  });
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); erro("");
    if (!nome.value.trim() || !zapI.value.trim() || !desc.value.trim()) return erro("Preencha seu nome, seu WhatsApp e o que você precisa.");
    botao.disabled = true; botao.textContent = "Enviando…";
    try {
      const ids = [];
      for (const x of fotos) {
        const r = await fetch(`/api/p/${slug}/foto`, { method: "POST", headers: { "content-type": x.blob.type }, body: x.blob });
        const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.erro || "Não consegui enviar uma das fotos.");
        ids.push(d.id);
      }
      const r = await fetch(`/api/p/${slug}/pedido`, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ nome: nome.value, whatsapp: zapI.value, descricao: desc.value, site: isca.value, fotos: ids, chave }) });
      const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.erro || "Não consegui enviar. Tente de novo.");
      f.replaceChildren(h("p", { class: "vt-ok", role: "status", text: "Pedido enviado! Em breve você recebe uma resposta pelo WhatsApp." }));
    } catch (er) { erro(er.message === "Failed to fetch" ? "Sem internet. Confira a conexão e tente de novo." : er.message); botao.disabled = false; botao.textContent = b.botao || "Enviar pedido"; }
  });
  return f;
}

export function renderVitrine(cfg, alvo, { slug } = {}) {
  const t = resolverTema(cfg.tema), { perfil } = cfg;
  const vars = { "--vt-fundo": t.fundo, "--vt-texto": t.texto, "--vt-primaria": t.primaria, "--vt-sobre": t.sobre, "--vt-cartao": t.cartao, "--vt-suave": t.suave, "--vt-borda": t.borda, "--vt-destaque": t.destaque };
  for (const [k, v] of Object.entries(vars)) alvo.style.setProperty(k, v);
  alvo.className = `vt vt-fonte-${cfg.tema.fonte} vt-cartao-${cfg.tema.cartao} vt-grade-${cfg.tema.grade}`;
  const pedir = (txt) => perfil.whatsapp ? h("a", { class: "vt-btn", href: zap(perfil.whatsapp, MSG), target: "_blank", rel: "noopener noreferrer", text: txt || "Pedir orçamento" }) : h("span", { class: "vt-btn vt-btn-off", text: (txt || "Pedir orçamento") + " (informe o WhatsApp)" });
  const sec = (titulo, ...corpo) => h("section", { class: "vt-sec" }, titulo ? h("h2", { text: titulo }) : null, ...corpo);
  const cartoes = (itens, fn) => h("div", { class: "vt-itens" }, itens.map((i) => h("div", { class: "vt-cartao" }, fn(i))));

  const F = {
    capa: (b) => h("header", { class: "vt-capa" + (b.imagem ? " vt-capa-foto" : "") }, b.imagem ? img(b.imagem, "", "vt-capa-fundo") : null, perfil.logo ? img(perfil.logo, perfil.nome || "Logo", "vt-logo") : null, perfil.nome ? h("p", { class: "vt-nome", text: perfil.nome }) : null,
      h("h1", { text: b.titulo || perfil.nome || "Sua página" }), b.subtitulo ? h("p", { class: "vt-sub", text: b.subtitulo }) : null, pedir(b.botao)),
    sobre: (b) => sec(b.titulo, b.imagem ? img(b.imagem, "", "vt-foto") : null, b.texto ? h("p", { class: "vt-texto", text: b.texto }) : null),
    texto: (b) => sec(b.titulo, b.texto ? h("p", { class: "vt-texto", text: b.texto }) : null),
    servicos: (b) => sec(b.titulo, cartoes(b.itens, (i) => [h("div", { class: "vt-linha" }, h("strong", { text: i.nome }), i.preco ? h("span", { class: "vt-preco", text: i.preco }) : null), i.descricao ? h("p", { class: "vt-peq", text: i.descricao }) : null])),
    destaques: (b) => sec(b.titulo, cartoes(b.itens, (i) => [h("strong", { text: i.titulo }), i.texto ? h("p", { class: "vt-peq", text: i.texto }) : null])),
    depoimentos: (b) => sec(b.titulo, cartoes(b.itens, (i) => [h("p", { class: "vt-citacao", text: "“" + i.texto + "”" }), i.nome ? h("p", { class: "vt-peq vt-autor", text: "— " + i.nome }) : null])),
    faq: (b) => sec(b.titulo, h("div", { class: "vt-faq" }, b.itens.map((i) => h("details", {}, h("summary", { text: i.pergunta }), h("p", { class: "vt-texto", text: i.resposta }))))),
    links: (b) => sec(b.titulo, h("div", { class: "vt-links" }, b.itens.map((i) => h("a", { class: "vt-btn vt-btn-sec", href: i.url, target: "_blank", rel: "noopener noreferrer nofollow", text: i.rotulo || i.url })))),
    contato: (b) => sec(b.titulo, b.texto ? h("p", { class: "vt-texto", text: b.texto }) : null,
      b.endereco ? h("p", { class: "vt-info" }, h("strong", { text: "Onde: " }), b.endereco) : null, b.horario ? h("p", { class: "vt-info" }, h("strong", { text: "Horário: " }), b.horario) : null),
    botao: (b) => h("div", { class: "vt-sec vt-centro" }, pedir(b.rotulo)),
    galeria: (b) => b.itens.length ? sec(b.titulo, h("div", { class: "vt-galeria" }, b.itens.map((i) => h("a", { class: "vt-gitem", href: "/api/img/" + i.imagem, target: "_blank", rel: "noopener" }, img(i.imagem, i.legenda), i.legenda ? h("span", { class: "vt-peq", text: i.legenda }) : null)))) : null,
    pedido: (b) => sec(b.titulo, b.texto ? h("p", { class: "vt-texto", text: b.texto }) : null, formPedido(b, slug)),
    divisor: () => h("hr", { class: "vt-div" }),
  };
  const vazio = (b) => ["servicos", "destaques", "depoimentos", "faq", "links"].includes(b.tipo) && !b.itens?.length;
  alvo.replaceChildren(...cfg.blocos.filter((b) => !vazio(b)).map((b) => F[b.tipo]?.(b)).filter(Boolean),
    h("footer", { class: "vt-rodape" }, perfil.instagram ? h("a", { href: "https://instagram.com/" + perfil.instagram, target: "_blank", rel: "noopener noreferrer", text: "@" + perfil.instagram }) : null),
    perfil.whatsapp ? h("a", { class: "vt-flutua", href: zap(perfil.whatsapp, MSG), target: "_blank", rel: "noopener noreferrer", "aria-label": "Pedir orçamento pelo WhatsApp", text: "Pedir orçamento" }) : null);
}
