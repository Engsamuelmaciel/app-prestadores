// Lançar falando: toque no microfone (ou digite) e o app preenche o lançamento para você conferir. Só salva quando você toca em registrar.
// Quem transforma a fala em texto é o navegador do aparelho; o app só recebe o TEXTO, nunca o áudio.
import { interpretarFala } from "/voz-parser.js";
import { formatarReais } from "/dinheiro.js";

const hojeMais = d => new Date(Date.now() - 3 * 3600e3 + d * 86400e3).toISOString().slice(0, 10);
export const vozDisponivel = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);
const ERROS = { "not-allowed": "O microfone está bloqueado. Libere o microfone para este app nas configurações do navegador, ou digite abaixo.", "service-not-allowed": "O microfone está bloqueado. Libere nas configurações do navegador, ou digite abaixo.",
  "no-speech": "Não ouvi nada. Toque no microfone e fale de novo.", "audio-capture": "Não achei o microfone neste aparelho. Digite abaixo.", network: "Sem internet para reconhecer a fala. Digite abaixo." };

// Caixa com microfone + texto. Quando entende, chama aoEntender(resultado) para a tela preencher o que for dela.
export function entradaDeFala(cx, aoEntender) {
  const { h } = cx; let rec = null;
  const msg = h("p", { class: "muted", role: "status", "aria-live": "polite" }), caixa = h("textarea", { class: "entrada", rows: 2, maxlength: 300, placeholder: "Ex.: gastei 85 de material no pix", "aria-label": "O que aconteceu" });
  const entender = t => { const r = interpretarFala(t); if (!r.tipo) { msg.textContent = "Diga ou digite o que aconteceu. Exemplo: “gastei 85 de material”."; return; } msg.textContent = ""; aoEntender(r); };
  const mic = h("button", { type: "button", class: "btn bloco voz-mic", hidden: !vozDisponivel() }, h("span", { class: "ic ic-mic", "aria-hidden": "true" }), h("span", { class: "voz-rot", text: "Toque e fale" }));
  const rotulo = () => { mic.querySelector(".voz-rot").textContent = rec ? "Parar" : "Toque e fale"; mic.classList.toggle("gravando", !!rec); };
  mic.addEventListener("click", () => {
    if (rec) { try { rec.stop(); } catch { /* já parou */ } return; }
    const R = window.SpeechRecognition || window.webkitSpeechRecognition; let final = "";
    try {
      rec = new R(); rec.lang = "pt-BR"; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
      rec.onresult = ev => { let parcial = ""; for (let i = ev.resultIndex; i < ev.results.length; i++) { const t = ev.results[i][0].transcript; if (ev.results[i].isFinal) final += t + " "; else parcial += t; } msg.textContent = `Ouvindo: “${(final + parcial).trim()}”`; };
      rec.onerror = ev => { msg.textContent = ERROS[ev.error] || "Não consegui ouvir. Digite abaixo."; };
      rec.onend = () => { rec = null; rotulo(); if (final.trim()) { caixa.value = final.trim(); entender(final.trim()); } };
      rec.start(); msg.textContent = "Fale agora…"; rotulo();
    } catch { rec = null; rotulo(); msg.textContent = "Não consegui ligar o microfone. Digite abaixo."; }
  });
  const ok = h("button", { type: "button", class: "btn sec bloco", text: "Entender o que digitei", onclick: () => entender(caixa.value) });
  return h("div", { class: "voz" }, mic, vozDisponivel() ? null : h("p", { class: "muted", text: "Este navegador não tem microfone para o app. Digite a frase abaixo." }), caixa, ok, msg);
}

const EXEMPLOS = ["Gastei 85 de material", "Paguei 40 reais de almoço no pix", "Recebi 350 do cliente em dinheiro", "Coloquei 120 de gasolina ontem"];
export async function lancarFalando(cx) {
  const { h, folha, api } = cx, res = h("div", { class: "voz-res" });
  let atend = []; try { atend = (await api("/servicos?status=andamento")).itens; } catch { /* sem atendimento: só caixa */ }
  const mostrar = r => {
    const ent = r.tipo === "entrada", sel = h("select", { class: "entrada", "aria-label": "Onde lançar" }, atend.map(a => h("option", { value: a.id, text: `Custo do serviço: ${a.titulo}` })), h("option", { value: "", text: "Só no caixa (não é de um serviço)" }));
    sel.value = !ent && atend.length && r.noServico ? atend[0].id : "";
    const linha = (t, v) => h("div", { class: "rc-par" }, h("span", { text: t }), h("b", { text: v }));
    const dia = r.diasAtras ? hojeMais(-r.diasAtras).split("-").reverse().join("/") : "hoje";
    res.replaceChildren(h("section", { class: "card voz-conf" }, h("h2", { text: "Entendi assim. Confira:" }), h("p", { class: "muted", text: `“${r.texto}”` }),
      linha("Tipo", ent ? "Entrada (recebi)" : "Saída (gastei)"), linha("Valor", r.valorCentavos ? formatarReais(r.valorCentavos) : "não entendi"), linha("Categoria", r.categoria || "escolha na próxima tela"), linha("Forma", r.forma || "escolha na próxima tela"), linha("Dia", dia),
      r.avisos.length ? h("p", { class: "erro", role: "note", text: r.avisos.join(" ") }) : null,
      !ent && atend.length ? h("div", { class: "campo" }, h("label", { text: "Onde lançar" }), sel) : null,
      h("button", { class: "btn bloco", type: "button", text: "Conferir e registrar", onclick: () => { d.close(); const pre = { valor_centavos: r.valorCentavos || undefined, descricao: r.descricao, categoria: r.categoria, forma: r.forma, data: r.diasAtras ? hojeMais(-r.diasAtras) : undefined }; if (sel.value && !ent) return cx.custoNoServico(sel.value, pre); cx.lancar(r.tipo, { valor_centavos: r.valorCentavos || undefined, descricao: r.descricao, categoria: r.categoria, forma: r.forma, data: r.diasAtras ? hojeMais(-r.diasAtras) : undefined }); } }),
      h("button", { class: "btn link", type: "button", text: ent ? "Não, eu gastei esse dinheiro" : "Não, eu recebi esse dinheiro", onclick: () => mostrar({ ...r, tipo: ent ? "saida" : "entrada", categoria: "" }) })));
  };
  const d = folha("Lançar falando", h("div", { class: "form" }, h("p", { class: "muted", text: "Fale ou digite o que aconteceu. O app preenche e você confere antes de registrar." }), entradaDeFala(cx, mostrar),
    h("div", { class: "voz-ex" }, EXEMPLOS.map(e => h("button", { class: "btn link", type: "button", text: `“${e}”`, onclick: () => { const r = interpretarFala(e); mostrar(r); } }))), res));
}
