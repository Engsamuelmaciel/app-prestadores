// Desenha a vitrine a partir do JSON. Usado na página pública e na prévia do editor.
// Só usa textContent (nunca HTML) e cores por variáveis CSS pelo JS, por causa da política de segurança (CSP).
import { resolverTema } from "/vitrine-modelo.js";

function h(tag, props = {}, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; k === "class" ? (el.className = v) : k === "text" ? (el.textContent = v) : el.setAttribute(k, v); }
  el.append(...filhos.flat().filter(Boolean));
  return el;
}
const zap = (fone, msg) => `https://wa.me/55${fone}?text=${encodeURIComponent(msg)}`;
const MSG = "Olá! Vi sua página e quero pedir um orçamento.";

export function renderVitrine(cfg, alvo) {
  const t = resolverTema(cfg.tema), { perfil } = cfg;
  const vars = { "--vt-fundo": t.fundo, "--vt-texto": t.texto, "--vt-primaria": t.primaria, "--vt-sobre": t.sobre, "--vt-cartao": t.cartao, "--vt-suave": t.suave, "--vt-borda": t.borda, "--vt-destaque": t.destaque };
  for (const [k, v] of Object.entries(vars)) alvo.style.setProperty(k, v);
  alvo.className = `vt vt-fonte-${cfg.tema.fonte} vt-cartao-${cfg.tema.cartao} vt-grade-${cfg.tema.grade}`;
  const pedir = (txt) => perfil.whatsapp ? h("a", { class: "vt-btn", href: zap(perfil.whatsapp, MSG), target: "_blank", rel: "noopener noreferrer", text: txt || "Pedir orçamento" }) : h("span", { class: "vt-btn vt-btn-off", text: (txt || "Pedir orçamento") + " (informe o WhatsApp)" });
  const sec = (titulo, ...corpo) => h("section", { class: "vt-sec" }, titulo ? h("h2", { text: titulo }) : null, ...corpo);
  const cartoes = (itens, fn) => h("div", { class: "vt-itens" }, itens.map((i) => h("div", { class: "vt-cartao" }, fn(i))));

  const F = {
    capa: (b) => h("header", { class: "vt-capa" }, perfil.nome ? h("p", { class: "vt-nome", text: perfil.nome }) : null,
      h("h1", { text: b.titulo || perfil.nome || "Sua página" }), b.subtitulo ? h("p", { class: "vt-sub", text: b.subtitulo }) : null, pedir(b.botao)),
    sobre: (b) => sec(b.titulo, b.texto ? h("p", { class: "vt-texto", text: b.texto }) : null),
    texto: (b) => sec(b.titulo, b.texto ? h("p", { class: "vt-texto", text: b.texto }) : null),
    servicos: (b) => sec(b.titulo, cartoes(b.itens, (i) => [h("div", { class: "vt-linha" }, h("strong", { text: i.nome }), i.preco ? h("span", { class: "vt-preco", text: i.preco }) : null), i.descricao ? h("p", { class: "vt-peq", text: i.descricao }) : null])),
    destaques: (b) => sec(b.titulo, cartoes(b.itens, (i) => [h("strong", { text: i.titulo }), i.texto ? h("p", { class: "vt-peq", text: i.texto }) : null])),
    depoimentos: (b) => sec(b.titulo, cartoes(b.itens, (i) => [h("p", { class: "vt-citacao", text: "“" + i.texto + "”" }), i.nome ? h("p", { class: "vt-peq vt-autor", text: "— " + i.nome }) : null])),
    faq: (b) => sec(b.titulo, h("div", { class: "vt-faq" }, b.itens.map((i) => h("details", {}, h("summary", { text: i.pergunta }), h("p", { class: "vt-texto", text: i.resposta }))))),
    links: (b) => sec(b.titulo, h("div", { class: "vt-links" }, b.itens.map((i) => h("a", { class: "vt-btn vt-btn-sec", href: i.url, target: "_blank", rel: "noopener noreferrer nofollow", text: i.rotulo || i.url })))),
    contato: (b) => sec(b.titulo, b.texto ? h("p", { class: "vt-texto", text: b.texto }) : null,
      b.endereco ? h("p", { class: "vt-info" }, h("strong", { text: "Onde: " }), b.endereco) : null, b.horario ? h("p", { class: "vt-info" }, h("strong", { text: "Horário: " }), b.horario) : null),
    botao: (b) => h("div", { class: "vt-sec vt-centro" }, pedir(b.rotulo)),
    divisor: () => h("hr", { class: "vt-div" }),
  };
  alvo.replaceChildren(...cfg.blocos.map((b) => F[b.tipo]?.(b)).filter(Boolean),
    h("footer", { class: "vt-rodape" }, perfil.instagram ? h("a", { href: "https://instagram.com/" + perfil.instagram, target: "_blank", rel: "noopener noreferrer", text: "@" + perfil.instagram }) : null),
    perfil.whatsapp ? h("a", { class: "vt-flutua", href: zap(perfil.whatsapp, MSG), target: "_blank", rel: "noopener noreferrer", "aria-label": "Pedir orçamento pelo WhatsApp", text: "Pedir orçamento" }) : null);
}
