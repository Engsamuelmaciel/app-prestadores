// Página do cliente: só mostra o orçamento do link e deixa aprovar/recusar. Tudo vira texto (textContent), nunca HTML.
import { formatarReais } from "/dinheiro.js";
const raiz = document.getElementById("oc");
const token = (location.pathname.match(/^\/o\/([a-f0-9]{64})$/) || [])[1];
function h(tag, props = {}, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; if (k === "class") el.className = v; else if (k === "text") el.textContent = v; else if (k.startsWith("on")) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? "" : v); }
  el.append(...filhos.flat().filter(Boolean)); return el;
}
const data = iso => iso.split("-").reverse().join("/");
const qtd = c => (c / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const ROTULO = { enviado: "Aguardando sua resposta", aprovado: "Aprovado", recusado: "Recusado", expirado: "Vencido" };

async function chamar(caminho, corpo) {
  let r;
  try { r = await fetch("/api/o/" + token + caminho, { method: corpo ? "POST" : "GET", headers: corpo ? { "content-type": "application/json" } : {}, body: corpo ? JSON.stringify(corpo) : undefined }); }
  catch { throw new Error("Sem internet. Confira a conexão e tente de novo."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.erro || "Não foi possível concluir."); e.status = r.status; throw e; }
  return d;
}

function desenhar(o) {
  document.title = `Orçamento ${o.codigo} · ${o.negocio.nome}`;
  const erro = h("div", { class: "oc-erro", role: "alert", hidden: true });
  const responder = async (acao, botao) => {
    botao.disabled = true; erro.hidden = true;
    try { await chamar("/responder", { acao }); o.status = acao === "aprovar" ? "aprovado" : "recusado"; desenhar(o); }
    catch (e) { if (e.status === 409 || e.status === 410) { try { desenhar(await chamar("")); return; } catch {} } erro.textContent = e.message; erro.hidden = false; botao.disabled = false; }
  };
  const aprovar = h("button", { class: "oc-btn p", type: "button", text: "Aprovar orçamento" }), recusar = h("button", { class: "oc-btn", type: "button", text: "Não quero" });
  aprovar.addEventListener("click", () => responder("aprovar", aprovar)); recusar.addEventListener("click", () => responder("recusar", recusar));
  const wa = o.negocio.whatsapp && h("a", { class: "oc-btn", href: "https://wa.me/55" + o.negocio.whatsapp + "?text=" + encodeURIComponent(`Olá! Sobre o orçamento ${o.codigo}:`), target: "_blank", rel: "noopener noreferrer", text: "Falar no WhatsApp" });
  const msg = { aprovado: "Obrigado! Avisamos o prestador que você aprovou.", recusado: "Tudo bem. Se mudar de ideia, fale com o prestador.", expirado: "Este orçamento venceu. Peça um novo ao prestador." }[o.status];
  raiz.replaceChildren(...[
    h("div", { class: "oc-topo" }, o.negocio.logo ? h("img", { class: "oc-logo", src: "/api/img/" + o.negocio.logo, alt: "" }) : null, h("div", {}, h("b", { text: o.negocio.nome }), h("span", { text: `Orçamento ${o.codigo}${o.versao > 1 ? " · versão " + o.versao : ""}` }))),
    h("section", { class: "oc-card" },
      h("span", { class: "oc-selo " + o.status, text: ROTULO[o.status] || o.status }),
      h("h1", { text: o.titulo }),
      o.cliente_nome ? h("p", { class: "oc-meta", text: "Para " + o.cliente_nome }) : null,
      h("p", { class: "oc-meta", text: "Válido até " + data(o.validade) }),
      h("ul", { class: "oc-itens" }, o.itens.map(i => h("li", {}, h("div", {}, i.descricao, h("small", { text: `${qtd(i.qtd_centi)} × ${formatarReais(i.valor_unit_centavos)}` })), h("span", { class: "v", text: formatarReais(i.total_centavos) })))),
      o.desconto_centavos ? [h("div", { class: "oc-lin" }, h("span", { text: "Subtotal" }), h("span", { text: formatarReais(o.subtotal_centavos) })), h("div", { class: "oc-lin" }, h("span", { text: "Desconto" }), h("span", { text: "− " + formatarReais(o.desconto_centavos) }))] : null,
      h("div", { class: "oc-total" }, h("span", { text: "Total" }), h("span", { text: formatarReais(o.total_centavos) }))),
    o.observacoes ? h("section", { class: "oc-card" }, h("div", { class: "oc-sub", text: "Observações" }), h("p", { class: "oc-txt", text: o.observacoes })) : null,
    o.condicoes ? h("section", { class: "oc-card" }, h("div", { class: "oc-sub", text: "Condições" }), h("p", { class: "oc-txt", text: o.condicoes })) : null,
    h("div", { class: "oc-acoes" }, o.status === "enviado" ? [aprovar, recusar] : h("p", { class: "oc-card", text: msg }), wa, erro,
      h("button", { class: "oc-btn nao-imp", type: "button", text: "Imprimir / salvar PDF", onclick: () => window.print() })),
    h("p", { class: "oc-rodape" }, "Gerado pelo App do Prestador")].filter(Boolean));
}
(async () => {
  if (!token) return raiz.replaceChildren(h("div", { class: "oc-erro", text: "Link inválido." }));
  try { desenhar(await chamar("")); }
  catch (e) { raiz.replaceChildren(h("div", { class: "oc-erro", role: "alert", text: e.status === 404 ? "Orçamento não encontrado. O link pode ter sido substituído por um mais novo — peça o link atual ao prestador." : e.message })); }
})();
