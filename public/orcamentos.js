// Calculadora de serviço e orçamentos. Carregado só quando a pessoa abre essas telas.
import { paraCentavos, paraBp, valorHora, formatarReais, formatarPct, reaisParaCampo, paraMinutos, formatarHoras, calcular, lucroDoPreco, veredito, variacoes } from "/dinheiro.js";

const dataBr = iso => iso.split("-").reverse().join("/");
const hojeMais = d => new Date(Date.now() - 3 * 3600e3 + d * 86400e3).toISOString().slice(0, 10);   // data de Brasília
const qtdTxt = c => (c / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const ROTULO = { rascunho: "Rascunho", enviado: "Enviado", aprovado: "Aprovado", recusado: "Recusado", expirado: "Vencido" };
const selo = s => ({ class: "selo st-" + s, text: ROTULO[s] || s });

// Barra com o que compõe o preço (SVG: a política de segurança não aceita style no HTML).
function composicao(h, preco, partes, horas) {
  const ps = partes.filter(([, v]) => v > 0), soma = ps.reduce((t, [, v]) => t + v, 0) || 1, NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 100 8"); svg.setAttribute("class", "oc-barra"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "De que é feito o preço");
  let x = 0; for (const [, v, c] of ps) { const w = v / soma * 100, r = document.createElementNS(NS, "rect"); r.setAttribute("x", String(x)); r.setAttribute("y", "0"); r.setAttribute("width", String(w)); r.setAttribute("height", "8"); r.setAttribute("class", c); svg.append(r); x += w; }
  return h("div", { class: "oc-comp" }, h("div", { class: "oc-sub", text: `De que é feito o preço de ${formatarReais(preco)}` }), svg,
    h("ul", { class: "oc-leg" }, ps.map(([t, v, c]) => h("li", {}, h("i", { class: c, "aria-hidden": "true" }), h("span", { text: t === "Sua hora" ? `${t} (${horas})` : t }), h("b", { text: formatarReais(v) })))));
}

// ============ Calculadora ============
export function montarCalculadora(cx) {
  const { h, ic, campo, eu } = cx, p = eu.parametros;
  const vh = valorHora(p.ganho_mensal_centavos, p.horas_mes);
  const intro = h("section", { class: "card oc-intro" }, h("h2", { text: "Quanto cobrar para ter lucro?" }), h("p", { class: "muted", text: "Soma a sua hora, os custos, o imposto e a margem." }),
    h("ol", { class: "oc-passos" }, h("li", { text: "Informe as horas e os custos" }), h("li", { text: "Veja o preço sugerido" }), h("li", { text: "Crie o orçamento já com esse valor" })));
  const outros = h("div", { class: "linhas" });
  const linhaOutro = () => { const l = h("div", { class: "linha-item" }, h("input", { class: "entrada ko-d", "aria-label": "O que é este custo", placeholder: "Ex.: Ajudante", maxlength: 60 }),
    h("div", { class: "li-n dois" }, h("input", { class: "entrada ko-v", "aria-label": "Valor do custo em reais", inputmode: "decimal", placeholder: "0,00" }), h("button", { class: "btn sec mini", type: "button", "aria-label": "Remover custo", onclick: () => { l.remove(); atualizar(); } }, ic("x")))); return l; };
  const somaOutros = () => { let t = 0; for (const l of outros.children) { const v = l.querySelector(".ko-v").value.trim(); if (!v) continue; const c = paraCentavos(v); if (c == null) return null; t += c; } return t; };
  const f = h("form", { class: "form", novalidate: true },
    vh ? null : h("div", { class: "erro", text: "Você ainda não definiu o valor da sua hora. Sem isso ela não entra no preço." }),
    h("div", { class: "card hora-card" }, h("div", {}, h("span", { class: "rotulo-peq", text: "Sua hora vale" }), h("b", { text: vh ? formatarReais(vh) : "não definida" }), h("small", { class: "muted", text: `imposto ${formatarPct(p.imposto_bp)}` })),
      h("button", { class: "btn sec mini", type: "button", text: vh ? "Recalcular minha hora" : "Descobrir minha hora", onclick: () => cx.descobrirHora() })),
    h("div", { class: "grade2" }, campo("Horas de trabalho", "k-h", { inputmode: "decimal", placeholder: "2 ou 2,5" }),
      campo("Margem de lucro (%)", "k-mg", { inputmode: "decimal", value: String(p.margem_bp / 100).replace(".", ","), placeholder: "20" })),
    h("div", { class: "grade2" },
      campo("Materiais", "k-m", { inputmode: "decimal", prefixo: "R$", placeholder: "0,00" }),
      campo("Deslocamento", "k-d", { inputmode: "decimal", prefixo: "R$", placeholder: "0,00" })),
    h("div", { class: "campo" }, h("span", { class: "rotulo-peq", text: "Outros custos" }), outros,
      h("button", { class: "btn sec", type: "button", onclick: () => { outros.append(linhaOutro()); outros.lastChild.querySelector("input").focus(); } }, ic("plus"), "Apontar outro custo"),
      h("small", { class: "muted", text: "Ex.: ajudante, aluguel de ferramenta, estacionamento, taxa. Cada um entra na conta." })),
    campo("Preço que vou cobrar (opcional)", "k-p", { inputmode: "decimal", prefixo: "R$", placeholder: "Vazio = ver o sugerido" }));
  const res = h("section", { class: "card calc-res", "aria-live": "polite" });
  const criar = h("button", { class: "btn bloco", type: "button" }, ic("plus"), "Criar orçamento com esse valor");
  const val = id => f.querySelector("#" + id).value;   // o formulário ainda não está na página na 1ª conta
  const num = id => { const t = val(id).trim(); return t ? paraCentavos(t) : 0; };
  let ultimo = null;
  const atualizar = () => {
    if (!val("k-h").trim()) { ultimo = null; criar.hidden = true; return res.replaceChildren(h("p", { class: "muted", text: "Preencha as horas e os custos para ver o preço." })); }
    const mg = paraBp(val("k-mg")), min = paraMinutos(val("k-h")), mat = num("k-m"), des = num("k-d"), out = somaOutros(), pr = val("k-p").trim() ? paraCentavos(val("k-p")) : null;
    if (mg == null || mg + p.imposto_bp >= 10000) { ultimo = null; criar.hidden = true; return res.replaceChildren(h("p", { class: "muted", text: "Margem: use um número como 20 ou 12,5 (imposto + margem abaixo de 100 %)." })); }
    if (min == null || mat == null || des == null || out == null || pr === undefined || (val("k-p").trim() && pr == null)) { ultimo = null; return res.replaceChildren(h("p", { class: "muted", text: "Confira os números digitados: use valores como 2,5 ou 80,00." })), criar.hidden = true; }
    const e = { valorHoraC: vh, minutos: min, materiais: mat, deslocamento: des, outros: out, impostoBp: p.imposto_bp, margemBp: mg };
    const r = calcular(e);
    if (r.bloqueado) { ultimo = null; criar.hidden = true; return res.replaceChildren(h("p", { class: "erro", text: r.bloqueado })); }
    if (!r.custo) { ultimo = null; criar.hidden = true; return res.replaceChildren(h("p", { class: "muted", text: "Preencha as horas e os custos para ver o preço." })); }
    const preco = pr || r.sugerido, v = veredito(preco, r.minimo, r.sugerido), l = lucroDoPreco(preco, r.custo, p.imposto_bp);
    ultimo = { e, r, preco };
    criar.hidden = false;
    const TXT = { verde: ["Preço bom", "Cobre os custos, o imposto e a sua margem."], amarelo: ["Preço apertado", "Cobre os custos e o imposto, mas fica abaixo da margem que você quer."], vermelho: ["Você perde dinheiro", "Esse preço não cobre os custos e o imposto. Aumente o preço ou reduza custos."] }[v];
    const linhas = variacoes(e, preco);
    const mel = linhas.length && ["horas", "materiais", "preco"].map(c => [c, linhas.find(x => x.campo === c && x.rotulo === (c === "preco" ? "mais" : "menos"))]).filter(([, x]) => x && x.delta);
    const nome = { horas: "Se levar 10 % menos horas", materiais: "Se gastar 10 % menos de material", preco: "Se cobrar 10 % a mais" };
    res.replaceChildren(
      h("div", { class: "veredito " + v }, h("b", { text: (v === "verde" ? "✔ " : v === "amarelo" ? "⚠ " : "✖ ") + TXT[0] }), h("span", { text: TXT[1] })),
      h("div", { class: "calc-grade" },
        h("div", {}, h("span", { class: "rotulo-peq", text: "Custo total" }), h("b", { text: formatarReais(r.custo) })),
        h("div", {}, h("span", { class: "rotulo-peq", text: "Preço mínimo" }), h("b", { text: formatarReais(r.minimo) })),
        h("div", {}, h("span", { class: "rotulo-peq", text: "Preço sugerido" }), h("b", { text: formatarReais(r.sugerido) }))),
      h("p", { text: `Cobrando ${formatarReais(preco)}: sobram ${formatarReais(l.lucro)} (${formatarPct(l.margemBp)}) depois de imposto${p.imposto_bp ? " de " + formatarReais(l.imposto) : ""} e custos.` }),
      composicao(h, preco, [["Sua hora", r.maoDeObra, "c1"], ["Materiais", mat, "c2"], ["Deslocamento", des, "c3"], ["Outros", out, "c4"], ["Imposto", l.imposto, "c5"], ["Sobra para você", Math.max(0, l.lucro), "c6"]], formatarHoras(min)),
      mel && mel.length ? h("div", {}, h("div", { class: "oc-sub", text: "Onde melhorar" }), h("ul", { class: "passos" }, mel.map(([c, x]) => h("li", {}, h("span", { text: `${nome[c]}: ${x.delta > 0 ? "+" : "−"}${formatarReais(Math.abs(x.delta))} de lucro` }))))) : null);
  };
  f.addEventListener("input", atualizar);
  criar.addEventListener("click", () => ultimo && cx.novoOrcamento({
    titulo: "", custo_centavos: ultimo.r.custo, imposto_bp: p.imposto_bp,
    itens: [{ descricao: "Serviço", qtd_centi: 100, valor_unit_centavos: ultimo.preco }] }));
  atualizar();
  return [intro, f, res, criar];
}

// ============ Orçamentos ============
const diasAte = iso => Math.round((new Date(iso + "T00:00:00Z") - new Date(hojeMais(0) + "T00:00:00Z")) / 86400000);
const FILTROS = [["", "Todos"], ["rascunho", "Rascunhos"], ["enviado", "Enviados"], ["aprovado", "Aprovados"], ["recusado", "Recusados"], ["expirado", "Vencidos"]];
export async function montarOrcamentos(cx) {
  const { h, ic, api } = cx, est = cx.estado;
  est.filtroOrc ||= ""; const lista = h("div", { class: "lista lista-orc" }), kpis = h("div", { class: "oc-kpis" }), chips = h("div", { class: "chips", role: "group", "aria-label": "Filtrar por situação" });
  const intro = h("section", { class: "card oc-intro" }, h("h2", { text: "O que é um orçamento?" }),
    h("p", { class: "muted", text: "É a proposta de preço que você manda para o cliente. Ele vê e aprova pelo celular. Aprovado, você cobra, agenda e acompanha o lucro do serviço." }),
    h("ol", { class: "oc-passos" }, h("li", { text: "Crie" }), h("li", { text: "Envie o link" }), h("li", { text: "Cliente aprova" }), h("li", { text: "Vira serviço e cobrança" })),
    h("div", { class: "grade2" }, h("button", { class: "btn bloco", type: "button", onclick: () => cx.novoOrcamento() }, ic("plus"), "Novo orçamento"),
      h("button", { class: "btn sec bloco", type: "button", onclick: () => { cx.estado.abaMais = "calculadora"; cx.irPara("calculadora"); } }, ic("calc"), "Calcular preço")));
  const carregar = async () => {
    let todos; try { todos = (await api("/orcamentos")).itens; } catch (e) { return lista.replaceChildren(h("div", { class: "erro", text: e.message })); }
    const por = st => todos.filter(o => o.status_efetivo === st), soma = l => l.reduce((t, o) => t + o.total_centavos, 0), mes = hojeMais(0).slice(0, 7);
    const aguard = por("enviado"), aprMes = por("aprovado").filter(o => (o.respondido_em || o.atualizado_em || o.criado_em || "").slice(0, 7) === mes), decididos = por("aprovado").length + por("recusado").length;
    const kpi = (t, v, sub, cls) => h("div", { class: "card mini-card oc-kpi " + (cls || "") }, h("span", { class: "rotulo-peq", text: t }), h("b", { text: v }), h("small", { text: sub }));
    kpis.replaceChildren(kpi("Aguardando resposta", formatarReais(soma(aguard)), `${aguard.length} orçamento${aguard.length === 1 ? "" : "s"}`, "azul"), kpi("Aprovados no mês", formatarReais(soma(aprMes)), `${aprMes.length} fechado${aprMes.length === 1 ? "" : "s"}`, "verde"),
      kpi("Taxa de aprovação", decididos ? Math.round(por("aprovado").length * 100 / decididos) + " %" : "—", decididos ? `${por("aprovado").length} de ${decididos} respondidos` : "ainda sem respostas"), kpi("Rascunhos", String(por("rascunho").length), "ainda não enviados"));
    chips.replaceChildren(...FILTROS.map(([v, t]) => h("button", { type: "button", class: "chip", "aria-pressed": String(est.filtroOrc === v), onclick: () => { est.filtroOrc = v; carregar(); } }, t, h("span", { class: "chip-n", text: String(v ? por(v).length : todos.length) }))));
    const itens = est.filtroOrc ? por(est.filtroOrc) : todos;
    if (!itens.length) return lista.replaceChildren(h("div", { class: "vazio card" }, ic("doc"), h("h2", { text: todos.length ? "Nenhum orçamento nesta situação" : "Nenhum orçamento ainda" }),
      h("p", { text: todos.length ? "Escolha outra situação acima para ver os demais." : "Crie o primeiro: dá para começar do seu catálogo ou de um serviço avulso." }), todos.length ? null : h("button", { class: "btn", type: "button", onclick: () => cx.novoOrcamento() }, ic("plus"), "Criar orçamento")));
    lista.replaceChildren(...itens.map(o => {
      const d = diasAte(o.validade), ativo = ["rascunho", "enviado"].includes(o.status_efetivo), val = !ativo ? "" : d < 0 ? "vencido" : d === 0 ? "vence hoje" : d <= 3 ? `vence em ${d} dia${d > 1 ? "s" : ""}` : "até " + dataBr(o.validade);
      return h("button", { class: "card item oc-item st-" + o.status_efetivo, type: "button", onclick: () => detalhe(cx, o.id, carregar) }, cx.avatar(o.cliente_nome || "?"),
        h("div", { class: "corpo" }, h("b", { text: o.titulo }), h("div", { class: "sub", text: [o.cliente_nome || "Sem cliente", o.codigo].join(" · ") }), val ? h("div", { class: "sub " + (d <= 3 && ativo ? "alerta" : ""), text: val }) : null),
        h("div", { class: "dir" }, h("div", { class: "preco", text: formatarReais(o.total_centavos) }), h("span", selo(o.status_efetivo))));
    }));
  };
  cx.aoSalvarOrc = carregar; carregar();
  return [intro, kpis, chips, lista];
}

// ---- detalhe ----
async function detalhe(cx, id, recarregar) {
  const { h, api, aviso, folha, ic } = cx;
  let o;
  try { o = await api("/orcamentos/" + id); } catch (e) { return aviso(e.message); }
  const erro = h("div", { class: "erro", role: "alert", hidden: true });
  const corpo = h("div", { class: "form" });
  const d = folha(`${o.codigo}${o.versao > 1 ? " · v" + o.versao : ""}`, corpo);
  const falha = e => { erro.textContent = e.message; erro.hidden = false; };
  const fim = async msg => { d.close(); await recarregar?.(); aviso(msg); };
  const st = o.status_efetivo;
  const acao = (txt, fn, cls = "btn sec bloco") => h("button", { class: cls, type: "button", text: txt, onclick: async ev => { const b = ev.currentTarget; b.disabled = true; erro.hidden = true; try { await fn(); } catch (e) { falha(e); b.disabled = false; } } });
  const msgZap = caminho => `Olá${o.cliente_nome ? ", " + o.cliente_nome.split(" ")[0] : ""}! Segue o orçamento ${o.codigo} (${o.titulo}): ${formatarReais(o.total_centavos)}, válido até ${dataBr(o.validade)}. Veja e aprove por aqui: ${location.origin}${caminho}`;
  const enviarLink = async () => {
    const r = await api(`/orcamentos/${id}/enviar`, "POST", {});
    const link = location.origin + r.caminho, texto = msgZap(r.caminho);
    const campoLink = h("input", { class: "entrada", readonly: true, value: link, "aria-label": "Link do orçamento" });
    corpo.replaceChildren(h("p", { class: "selo", text: "Link pronto para o cliente" }),
      h("p", { class: "muted", text: "Este link aparece só agora. Se fechar esta tela, é só gerar um novo (o anterior deixa de funcionar)." }), campoLink,
      o.cliente_whatsapp ? h("a", { class: "btn bloco", href: `https://wa.me/55${o.cliente_whatsapp}?text=${encodeURIComponent(texto)}`, target: "_blank", rel: "noopener noreferrer" }, ic("chat"), "Enviar pelo WhatsApp")
        : h("a", { class: "btn bloco", href: `https://wa.me/?text=${encodeURIComponent(texto)}`, target: "_blank", rel: "noopener noreferrer" }, ic("chat"), "Escolher contato no WhatsApp"),
      navigator.share ? h("button", { class: "btn sec bloco", type: "button", text: "Compartilhar…", onclick: () => navigator.share({ title: o.titulo, text: texto, url: link }).catch(() => {}) }) : null,
      h("button", { class: "btn sec bloco", type: "button", text: "Copiar link", onclick: async () => { try { await navigator.clipboard.writeText(link); } catch { campoLink.select(); } aviso("Link copiado."); } }),
      h("button", { class: "btn link", type: "button", text: "Fechar", onclick: () => { d.close(); recarregar?.(); } }));
  };
  const botoes = [];
  if (st === "rascunho") botoes.push(acao("Enviar ao cliente", enviarLink, "btn bloco"), acao("Editar", async () => { d.close(); cx.abrirForm(o, recarregar); }));
  if (st === "enviado") botoes.push(acao("Gerar novo link e reenviar", enviarLink, "btn bloco"),
    acao("Cliente aprovou (por fora)", async () => { await api(`/orcamentos/${id}/resposta`, "POST", { status: "aprovado" }); await fim("Marcado como aprovado."); }),
    acao("Cliente recusou (por fora)", async () => { await api(`/orcamentos/${id}/resposta`, "POST", { status: "recusado" }); await fim("Marcado como recusado."); }));
  if (st === "aprovado") botoes.unshift(o.cobrancas ? acao("Ver cobranças", async () => { d.close(); cx.verCobrancas(); }, "btn bloco") : acao("Cobrar este orçamento", async () => { d.close(); cx.cobrar(o, () => cx.verCobrancas()); }, "btn bloco"));
  if (st === "aprovado") botoes.push(acao("Criar serviço (custos e lucro)", async () => { d.close(); cx.novoServico({ origem: "orcamento", orcamento_id: o.id, titulo: o.titulo, cliente_id: o.cliente_id || undefined, valor_combinado_centavos: o.total_centavos, custos: o.custo_centavos ? [{ descricao: "Custos do orçamento", previsto_centavos: o.custo_centavos }] : [] }); }));
  if (st === "aprovado") botoes.push(acao("Agendar este serviço", async () => { d.close(); cx.agendar({ titulo: o.titulo, cliente_id: o.cliente_id || undefined, cliente_nome: o.cliente_nome, cliente_whatsapp: o.cliente_whatsapp, orcamento_id: o.id, valor_centavos: o.total_centavos }); }));
  if (st !== "rascunho") botoes.push(acao("Criar nova versão", async () => { const r = await api(`/orcamentos/${id}/versao`, "POST", {}); d.close(); await recarregar?.(); detalhe(cx, r.id, recarregar); }));
  const lucro = o.custo_centavos ? lucroDoPreco(o.total_centavos, o.custo_centavos, o.imposto_bp) : null;
  corpo.replaceChildren(
    h("div", { class: "linha-sp" }, h("span", selo(st)), h("span", { class: "muted", text: "Válido até " + dataBr(o.validade) })),
    h("h3", { text: o.titulo }), o.cliente_nome ? h("p", { class: "muted", text: "Para " + o.cliente_nome }) : null,
    h("ul", { class: "oc-itens" }, o.itens.map(i => h("li", {}, h("div", {}, i.descricao, h("small", { text: `${qtdTxt(i.qtd_centi)} × ${formatarReais(i.valor_unit_centavos)}` })), h("span", { class: "v", text: formatarReais(i.total_centavos) })))),
    o.desconto_centavos ? h("div", { class: "oc-lin" }, h("span", { text: "Desconto" }), h("span", { text: "− " + formatarReais(o.desconto_centavos) })) : null,
    h("div", { class: "oc-total" }, h("span", { text: "Total" }), h("span", { text: formatarReais(o.total_centavos) })),
    lucro ? h("p", { class: "muted", text: `Sobra estimada: ${formatarReais(lucro.lucro)} (${formatarPct(lucro.margemBp)}) — só você vê.` }) : null,
    o.observacoes ? h("p", { class: "muted", text: o.observacoes }) : null,
    erro, ...botoes);
}

// ---- formulário ----
export function formOrcamento(cx, base, recarregar) {
  const { h, ic, api, aviso, folha, campo, val, enviar } = cx, edit = base?.id;
  const erro = h("div", { class: "erro", role: "alert", hidden: true });
  const itensBox = h("div", { class: "linhas" });
  const total = h("div", { class: "oc-total" });
  const linha = (i = {}) => {
    const l = h("div", { class: "linha-item" },
      h("input", { class: "entrada li-d", "aria-label": "Descrição do item", placeholder: "Descrição", maxlength: 120, value: i.descricao || "" }),
      h("div", { class: "li-n" },
        h("input", { class: "entrada li-q", "aria-label": "Quantidade", inputmode: "decimal", placeholder: "Qtd", value: qtdTxt(i.qtd_centi ?? 100) }),
        h("input", { class: "entrada li-v", "aria-label": "Valor unitário em reais", inputmode: "decimal", placeholder: "Valor", value: i.valor_unit_centavos != null ? reaisParaCampo(i.valor_unit_centavos) : "" }),
        h("button", { class: "btn sec mini", type: "button", "aria-label": "Remover item", onclick: () => { l.remove(); somar(); } }, ic("x"))));
    return l;
  };
  const lerItens = () => { if (!itensBox.children.length) throw new Error("Adicione pelo menos um serviço ao orçamento."); return [...itensBox.children].map((l, n) => {
    const q = paraCentavos(l.querySelector(".li-q").value), v = paraCentavos(l.querySelector(".li-v").value);
    if (!l.querySelector(".li-d").value.trim()) throw new Error(`Item ${n + 1}: escreva o que é.`);
    if (!q) throw new Error(`Item ${n + 1}: informe a quantidade (ex.: 1 ou 2,5).`);
    if (v == null) throw new Error(`Item ${n + 1}: informe o valor (ex.: 80,00).`);
    return { descricao: l.querySelector(".li-d").value, qtd_centi: q, valor_unit_centavos: v };
  }); };
  const somar = () => {
    let s = 0;
    for (const l of itensBox.children) { const q = paraCentavos(l.querySelector(".li-q").value), v = paraCentavos(l.querySelector(".li-v").value); if (q && v != null) s += Math.round(q * v / 100); }
    const dd = val("o-desc").trim() ? paraCentavos(val("o-desc")) || 0 : 0;
    if (pick.options.length) pick.options[0].textContent = itensBox.children.length ? "+ Adicionar outro serviço…" : "Escolha o serviço…";   // só o rótulo: refazer a lista no evento "input" perderia a escolha
    total.replaceChildren(h("span", { text: "Total" }), h("span", { text: formatarReais(Math.max(0, s - dd)) }));
  };
  const clientes = cx.estado.clientes || [];
  const sel = h("select", { class: "entrada", id: "o-cli", "aria-label": "Cliente" }, h("option", { value: "", text: "Sem cliente cadastrado" }), clientes.map(c => h("option", { value: c.id, text: c.nome })));
  const cat = (cx.estado.catalogo || []), par = cx.eu.parametros;
  // "O que será feito": escolhe do catálogo ou "serviço não cadastrado" (linha para escrever nome e valor). Cada escolha vira uma linha abaixo.
  const pick = h("select", { class: "entrada", id: "o-pick", "aria-label": "O que será feito", onchange: ev => {
    const v = ev.target.value; ev.target.value = ""; if (!v) return;
    if (v === "__novo") { itensBox.append(linha()); itensBox.lastChild.querySelector("input").focus(); } else { const c = cat.find(x => x.id === v); if (c) itensBox.append(linha({ descricao: c.nome, qtd_centi: 100, valor_unit_centavos: c.preco_centavos })); }
    somar(); } });
  const pintarPick = () => pick.replaceChildren(h("option", { value: "", text: itensBox.children.length ? "+ Adicionar outro serviço…" : "Escolha o serviço…" }), ...cat.map(c => h("option", { value: c.id, text: `${c.nome} · ${formatarReais(c.preco_centavos)}` })), h("option", { value: "__novo", text: "＋ Serviço não cadastrado" }));
  // Pagamento: as formas que a pessoa aceita (Ajustes) + condição; vira o texto de condições que o cliente vê.
  const aceitas = (par.formas_pagamento || "pix").split(","), NOMES = { pix: "Pix", dinheiro: "Dinheiro", cartao: "Cartão", transferencia: "Transferência", boleto: "Boleto" };
  const escolhidas = new Set(aceitas), formasBox = h("div", { class: "chips", role: "group", "aria-label": "Formas de pagamento aceitas" });
  const pintarFormas = () => formasBox.replaceChildren(...aceitas.map(k => h("button", { type: "button", class: "chip", "aria-pressed": String(escolhidas.has(k)), text: NOMES[k], onclick: () => { escolhidas.has(k) ? escolhidas.delete(k) : escolhidas.add(k); pintarFormas(); } })));
  const conds = ["À vista", "50% na aprovação e 50% na entrega", "50% na aprovação e 50% em 30 dias", ...(aceitas.includes("cartao") && par.parcelas_max > 1 ? [`Cartão em até ${par.parcelas_max}x`] : []), "A combinar"];
  const condSel = h("select", { class: "entrada", id: "o-con", "aria-label": "Condição de pagamento" }, base?.condicoes ? h("option", { value: "__manter", text: "Manter o texto atual" }) : null, conds.map(c => h("option", { value: c, text: c })));
  const obsBox = h("div", { class: "campo" }, h("label", { for: "o-obs", text: "Observação para o cliente" }), h("textarea", { class: "entrada", id: "o-obs", maxlength: 1000, rows: 2 }));
  const obsBtn = h("button", { class: "btn link", type: "button", text: "+ Observação para o cliente (opcional)", onclick: () => { obsBtn.hidden = true; obsBox.hidden = false; obsBox.querySelector("textarea").focus(); } });
  const f = h("form", { class: "form", novalidate: true },
    h("div", { class: "campo" }, h("label", { for: "o-pick", text: "O que será feito" }), pick), itensBox,
    h("div", { class: "campo" }, h("label", { for: "o-cli", text: "Cliente" }), sel),
    h("div", { class: "grade2" },
      campo("Desconto", "o-desc", { inputmode: "decimal", prefixo: "R$", value: base?.desconto_centavos ? reaisParaCampo(base.desconto_centavos) : "", placeholder: "0,00" }),
      campo("Válido até", "o-val", { type: "date", value: base?.validade || hojeMais(15), min: hojeMais(0), max: hojeMais(365) })),
    total,
    h("div", { class: "campo" }, h("span", { class: "rotulo-peq", text: "Como o cliente pode pagar" }), formasBox, condSel), obsBtn, obsBox);
  const ok = h("button", { class: "btn bloco", type: "submit", text: edit ? "Salvar alterações" : "Salvar rascunho" });
  f.append(erro, ok);
  const d = folha(edit ? "Editar orçamento" : "Novo orçamento", f);
  (base?.itens || []).forEach(i => itensBox.append(linha(i)));
  document.getElementById("o-obs").value = base?.observacoes || ""; obsBox.hidden = !base?.observacoes; obsBtn.hidden = !!base?.observacoes; pintarFormas(); pintarPick();
  if (base?.cliente_id) sel.value = base.cliente_id;
  f.addEventListener("input", somar); somar();
  f.addEventListener("submit", ev => { ev.preventDefault(); enviar(ok, erro, async () => {
    const dd = val("o-desc").trim() ? paraCentavos(val("o-desc")) : 0;
    if (dd == null) throw new Error("Desconto: use um valor como 20,00.");
    const itens = lerItens(), nomes = itens.map(i => i.descricao.trim()), titulo = edit && base.titulo ? base.titulo : nomes[0] + (nomes.length > 1 ? ` + ${nomes.length - 1}` : "");
    const forma = [...escolhidas].map(k => NOMES[k]).join(", "), condicoes = val("o-con") === "__manter" ? base.condicoes : `${forma ? "Pagamento: " + forma + ". " : ""}${val("o-con")}.`;
    const corpo = { titulo, cliente_id: val("o-cli") || undefined, cliente_nome: val("o-cli") ? undefined : base?.cliente_nome, cliente_whatsapp: val("o-cli") ? undefined : base?.cliente_whatsapp,
      itens, desconto_centavos: dd, validade: val("o-val"), observacoes: val("o-obs"), condicoes, custo_centavos: base?.custo_centavos || 0, imposto_bp: base?.imposto_bp || 0 };
    const r = await api(edit ? "/orcamentos/" + base.id : "/orcamentos", edit ? "PUT" : "POST", corpo);
    d.close(); await (recarregar || cx.aoSalvarOrc)?.(); aviso("Orçamento salvo."); cx.depoisDeSalvar?.(edit ? base.id : r.id);
  }); });
  pick.focus();
}
export { detalhe as abrirDetalhe };
