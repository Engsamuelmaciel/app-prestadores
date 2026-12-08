// Financeiro: resumo, caixa, contas a pagar/receber e relatório. Carregado só quando a pessoa abre a aba.
import { paraCentavos, formatarReais, reaisParaCampo } from "/dinheiro.js";
import { CATEGORIAS, FORMAS, dividirParcelas, somarMeses } from "/financeiro-modelo.js";
import { pixPayload } from "/pix.js";

const hojeBr = (d = 0) => new Date(Date.now() - 3 * 3600e3 + d * 86400e3).toISOString().slice(0, 10);
const dBr = iso => iso.split("-").reverse().join("/");
const nomeMes = m => { const [a, n] = m.split("-").map(Number), t = new Date(Date.UTC(a, n - 1, 1)).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }); return t[0].toUpperCase() + t.slice(1); };
const mesCurto = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1, 1)).toLocaleDateString("pt-BR", { month: "short", timeZone: "UTC" }).replace(".", "");
const somaMes = (m, n) => somarMeses(m + "-01", n).slice(0, 7);
const SIT = { aberta: "Em aberto", atrasada: "Atrasada", paga: "Paga", cancelada: "Cancelada" };
const svg = (tag, at = {}, ...f) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); e.append(...f.filter(Boolean)); return e; };

export async function montarFinanceiro(cx) {
  const { h, estado } = cx, f = estado.fin ||= { sub: "resumo", mes: hojeBr().slice(0, 7), tipoConta: "receber", sit: "aberta", de: null, ate: null };
  const corpo = h("div", { class: "form" });
  const chips = h("div", { class: "chips", role: "group", "aria-label": "Partes do financeiro" }, [["resumo", "Resumo"], ["contas", "Contas"], ["caixa", "Extrato"], ["relatorio", "Contador"]]
    .map(([v, t]) => h("button", { type: "button", class: "chip", "aria-pressed": String(f.sub === v), text: t, onclick: () => { f.sub = v; cx.recarregarAba(); } })));
  const recarregar = () => cx.recarregarAba();
  ({ resumo, caixa, contas, relatorio })[f.sub](cx, f, corpo, recarregar);
  return [chips, corpo];
}
export const acoesNovo = cx => {
  const { h, folha, ic } = cx, d = folha("O que você quer registrar?", h("div", { class: "form" },
    ...[["entrada", "Recebi um dinheiro", "Entrada no caixa agora"], ["saida", "Gastei um dinheiro", "Saída do caixa agora"], ["receber", "Cliente vai me pagar", "Conta a receber, com parcelas"], ["pagar", "Tenho uma conta a pagar", "Conta com vencimento"]]
      .map(([t, a, b]) => h("button", { class: "card item", type: "button", onclick: () => { d.close(); (t === "entrada" || t === "saida" ? formLancamento : formConta)(cx, t); } }, ic("plus"), h("div", { class: "corpo" }, h("b", { text: a }), h("div", { class: "sub", text: b }))))));
};

const erroBox = h => h("div", { class: "erro", role: "alert", hidden: true });
const dinheiro = (h, tipo, c) => h("span", { class: "preco " + (tipo === "entrada" ? "pos" : "neg"), text: (tipo === "entrada" ? "+ " : "− ") + formatarReais(c) });
const falhaNo = (h, e, retry) => [h("div", { class: "erro", text: e.message }), h("button", { class: "btn sec", type: "button", text: "Tentar de novo", onclick: retry })];

// ---------- resumo ----------
async function resumo(cx, f, corpo) {
  const { h, api, ic } = cx;
  corpo.replaceChildren(...[1, 2, 3].map(() => h("div", { class: "esq" })));
  let p;
  try { p = await api("/financeiro/painel?mes=" + f.mes); } catch (e) { return corpo.replaceChildren(...falhaNo(h, e, () => resumo(cx, f, corpo))); }
  const atual = hojeBr().slice(0, 7);
  const seletor = h("div", { class: "linha-sp mes" },
    h("button", { class: "btn sec mini", type: "button", "aria-label": "Mês anterior", onclick: () => { f.mes = somaMes(f.mes, -1); cx.recarregarAba(); } }, "‹"),
    h("b", { text: nomeMes(f.mes) }),
    h("button", { class: "btn sec mini", type: "button", "aria-label": "Próximo mês", disabled: f.mes >= atual, onclick: () => { f.mes = somaMes(f.mes, 1); cx.recarregarAba(); } }, "›"));
  const cartao = (t, v, cls) => h("div", { class: "card mini-card" }, h("span", { class: "rotulo-peq", text: t }), h("b", { class: cls, text: formatarReais(v) }));
  const pend = (t, c, ir) => h("button", { class: "card item", type: "button", onclick: ir },
    h("div", { class: "corpo" }, h("b", { text: t }), h("div", { class: "sub", text: c.qtd_atrasada ? `${c.qtd_atrasada} atrasada${c.qtd_atrasada > 1 ? "s" : ""}: ${formatarReais(c.atrasado)}` : c.qtd ? `${c.qtd} em aberto` : "Nada em aberto" })),
    h("div", { class: "preco", text: formatarReais(c.total) }));
  const irContas = (tipo, sit) => { f.sub = "contas"; f.tipoConta = tipo; f.sit = sit; cx.recarregarAba(); };
  const maxS = Math.max(1, ...p.serie.flatMap(x => [x.ent, x.sai]));
  const meses = Array.from({ length: 6 }, (_, i) => somaMes(f.mes, i - 5)), W = 330, H = 120, bw = 16, gx = W / 6;
  const barras = meses.map((m, i) => { const x = p.serie.find(s => s.mes === m) || { ent: 0, sai: 0 }, ex = i * gx + gx / 2;
    const he = Math.round(x.ent / maxS * 90), hs = Math.round(x.sai / maxS * 90);
    return [svg("rect", { class: "bar-e", x: ex - bw - 1, y: 100 - he, width: bw, height: he, rx: 3 }), svg("rect", { class: "bar-s", x: ex + 1, y: 100 - hs, width: bw, height: hs, rx: 3 }),
      Object.assign(svg("text", { class: "eixo", x: ex, y: 116, "text-anchor": "middle" }), { textContent: mesCurto(m) })]; }).flat();
  const resumoTxt = meses.map(m => { const x = p.serie.find(s => s.mes === m) || { ent: 0, sai: 0 }; return `${nomeMes(m)}: entrou ${formatarReais(x.ent)}, saiu ${formatarReais(x.sai)}`; }).join(". ");
  const grafico = h("div", { class: "card" }, h("div", { class: "oc-sub", text: "Últimos 6 meses" }),
    svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "grafico", role: "img", "aria-label": resumoTxt }, svg("line", { class: "base", x1: 0, x2: W, y1: 100, y2: 100 }), ...barras),
    h("div", { class: "legenda" }, h("span", { class: "lg lg-e" }, "Entrou"), h("span", { class: "lg lg-s" }, "Saiu")));
  const topCat = p.categorias.saida.slice(0, 4);
  const mei = cx.eu.recebimento?.mei_ativo ? await import("/recebimento.js").then(m => m.blocoMei(cx)).catch(() => null) : null;
  corpo.replaceChildren(...[
    h("section", { class: "card hero" }, h("small", { text: "SALDO EM CAIXA" }), h("strong", { text: formatarReais(p.saldo_centavos) }), h("span", { text: "Tudo o que já entrou menos tudo o que já saiu." })),
    mei,
    seletor,
    h("div", { class: "grade3" }, cartao("Entrou", p.entradas_centavos, "pos"), cartao("Saiu", p.saidas_centavos, "neg"), cartao("Sobrou", p.resultado_centavos, p.resultado_centavos < 0 ? "neg" : "pos")),
    pend("A receber", p.receber, () => irContas("receber", p.receber.qtd_atrasada ? "atrasada" : "aberta")),
    pend("A pagar", p.pagar, () => irContas("pagar", p.pagar.qtd_atrasada ? "atrasada" : "aberta")),
    p.proximos.length ? h("section", { class: "card" }, h("div", { class: "oc-sub", text: "Vence nos próximos 7 dias ou já venceu" }),
      h("ul", { class: "oc-itens" }, p.proximos.map(c => h("li", {}, h("button", { class: "linkbtn", type: "button", onclick: () => detalheConta(cx, c) }, h("span", { text: c.descricao }), h("small", { text: `${c.tipo === "receber" ? "Receber" : "Pagar"} · ${dBr(c.vencimento)}${c.situacao === "atrasada" ? " · atrasada" : ""}` })), h("span", { class: "v", text: formatarReais(c.valor_centavos) }))))) : null,
    grafico,
    topCat.length ? h("section", { class: "card" }, h("div", { class: "oc-sub", text: "Onde o dinheiro saiu neste mês" }), h("ul", { class: "oc-itens" }, topCat.map(c => h("li", {}, h("span", { text: c.categoria }), h("span", { class: "v", text: formatarReais(c.valor_centavos) }))))) : null,
    !p.entradas_centavos && !p.saidas_centavos && !p.receber.qtd && !p.pagar.qtd ? h("div", { class: "vazio card" }, ic("work"), h("h2", { text: "Seu financeiro está vazio" }), h("p", { text: "Registre o que entrou e saiu para saber quanto sobra de verdade." }), h("button", { class: "btn", type: "button", onclick: () => acoesNovo(cx) }, ic("plus"), "Registrar agora")) : null].filter(Boolean));
}

// ---------- caixa ----------
async function caixa(cx, f, corpo) {
  const { h, api, ic } = cx;
  corpo.replaceChildren(...[1, 2].map(() => h("div", { class: "esq" })));
  let r;
  try { r = (await api("/lancamentos?mes=" + f.mes)).itens; } catch (e) { return corpo.replaceChildren(...falhaNo(h, e, () => caixa(cx, f, corpo))); }
  const atual = hojeBr().slice(0, 7);
  const seletor = h("div", { class: "linha-sp mes" },
    h("button", { class: "btn sec mini", type: "button", "aria-label": "Mês anterior", onclick: () => { f.mes = somaMes(f.mes, -1); cx.recarregarAba(); } }, "‹"), h("b", { text: nomeMes(f.mes) }),
    h("button", { class: "btn sec mini", type: "button", "aria-label": "Próximo mês", disabled: f.mes >= atual, onclick: () => { f.mes = somaMes(f.mes, 1); cx.recarregarAba(); } }, "›"));
  corpo.replaceChildren(seletor, ...(r.length ? r.map(l => h("button", { class: "card item" + (l.estornado ? " apagado" : ""), type: "button", onclick: () => detalheLancamento(cx, l) },
    h("div", { class: "corpo" }, h("b", { text: l.descricao }), h("div", { class: "sub", text: [dBr(l.data), l.categoria, FORMAS[l.forma], l.estornado ? "estornado" : null].filter(Boolean).join(" · ") })), dinheiro(h, l.tipo, l.valor_centavos)))
    : [h("div", { class: "vazio card" }, ic("work"), h("h2", { text: "Nada registrado neste mês" }), h("button", { class: "btn", type: "button", onclick: () => acoesNovo(cx) }, ic("plus"), "Registrar"))]));
}
function detalheLancamento(cx, l) {
  const { h, api, aviso, folha, campo, val, enviar } = cx;
  const erro = erroBox(h), corpo = h("div", { class: "form" });
  const d = folha(l.tipo === "entrada" ? "Entrada" : "Saída", corpo);
  corpo.append(h("div", { class: "num", text: (l.tipo === "entrada" ? "+ " : "− ") + formatarReais(l.valor_centavos) }), h("b", { text: l.descricao }),
    h("p", { class: "muted", text: [dBr(l.data), l.categoria, FORMAS[l.forma]].filter(Boolean).join(" · ") }), ...(l.motivo ? [h("p", { class: "muted", text: "Motivo: " + l.motivo })] : []));
  if (l.estorno_de) corpo.append(h("p", { class: "selo", text: "Este lançamento desfaz outro" }));
  else if (l.estornado) corpo.append(h("p", { class: "selo aviso", text: "Já foi estornado" }));
  else {
    corpo.append(h("p", { class: "muted", text: "Errou? O caixa não se edita: o estorno cria o lançamento contrário e mantém o histórico." }), campo("Motivo do estorno", "e-mot", { maxlength: 200, placeholder: "Ex.: valor digitado errado" }), erro);
    const ok = h("button", { class: "btn perigo bloco", type: "button", text: "Estornar este lançamento" });
    ok.addEventListener("click", () => enviar(ok, erro, async () => { await api(`/lancamentos/${l.id}/estornar`, "POST", { motivo: val("e-mot") }); d.close(); cx.fin.recarregar(); aviso("Estornado."); }));
    corpo.append(ok);
  }
}

// ---------- contas ----------
async function contas(cx, f, corpo) {
  const { h, api, ic } = cx;
  const par = (v, t, icone) => h("button", { type: "button", "aria-pressed": String(f.tipoConta === v), onclick: () => { f.tipoConta = v; cx.recarregarAba(); } }, ic(icone), t);
  const sit = (v, t) => h("button", { type: "button", class: "chip", "aria-pressed": String(f.sit === v), text: t, onclick: () => { f.sit = v; cx.recarregarAba(); } });
  const rec = f.tipoConta === "receber";
  const topo = [h("div", { class: "ct-topo" }, h("div", { class: "ct-seg", role: "group", "aria-label": "Tipo de conta" }, par("receber", "A receber", "down"), par("pagar", "A pagar", "up")),
      h("button", { class: "btn", type: "button", onclick: () => formConta(cx, f.tipoConta) }, ic("plus"), rec ? "Nova cobrança" : "Nova conta a pagar")),
    h("div", { class: "chips" }, sit("aberta", "Em aberto"), sit("atrasada", "Atrasadas"), sit("paga", rec ? "Recebidas" : "Pagas"), sit("cancelada", "Canceladas"))];
  const tiles = h("div", { class: "ct-tiles" }), lista = h("div", { class: "form" }, h("div", { class: "esq" }));
  corpo.replaceChildren(...topo, tiles, lista);
  let r, pn;
  try { [r, pn] = await Promise.all([api(`/contas?tipo=${f.tipoConta}&situacao=${f.sit}`), api("/financeiro/painel?mes=" + f.mes)]); } catch (e) { return lista.replaceChildren(...falhaNo(h, e, () => contas(cx, f, corpo))); }
  r = r.itens; const t = rec ? pn.receber : pn.pagar;
  const tile = (rot, v, extra, cls = "") => h("div", { class: "card ct-tile " + cls }, h("span", { class: "rotulo-peq", text: rot }), h("b", { text: v }), h("small", { class: "muted", text: extra }));
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  tiles.replaceChildren(tile(rec ? "A receber" : "A pagar", formatarReais(t.total), plural(t.qtd, "parcela", "parcelas")),
    tile("Atrasado", formatarReais(t.atrasado), t.qtd_atrasada ? plural(t.qtd_atrasada, "parcela", "parcelas") : "nada atrasado", t.qtd_atrasada ? "alerta" : ""),
    tile(rec ? "Entrou no mês" : "Saiu no mês", formatarReais(rec ? pn.entradas_centavos : pn.saidas_centavos), nomeMes(f.mes)));
  if (!r.length) return lista.replaceChildren(h("div", { class: "vazio card" }, ic(f.sit === "atrasada" ? "okc" : "work"), h("h2", { text: f.sit === "atrasada" ? "Nada atrasado" : "Nada por aqui" }), h("p", { text: f.sit === "atrasada" ? "Bom sinal: nenhuma conta passou do vencimento." : "Nenhuma conta nesta situação." }),
    h("button", { class: "btn", type: "button", onclick: () => formConta(cx, f.tipoConta) }, ic("plus"), rec ? "Nova cobrança" : "Nova conta a pagar")));
  const hoje = hojeBr(), dias = v => Math.round((Date.parse(v + "T00:00:00Z") - Date.parse(hoje + "T00:00:00Z")) / 864e5);
  const quando = c => { if (c.situacao === "paga") return [rec ? "recebida em " + dBr(c.pago_em) : "paga em " + dBr(c.pago_em), ""]; if (c.situacao === "cancelada") return ["cancelada", ""]; const d = dias(c.vencimento);
    return d < 0 ? [`venceu há ${-d} dia${d === -1 ? "" : "s"}`, "atrasada"] : d === 0 ? ["vence hoje", "hoje"] : d === 1 ? ["vence amanhã", "hoje"] : [`vence em ${d} dias`, ""]; };
  const linha = c => {
    const [qt, cls] = quando(c), aberta = c.status === "aberta", feito = !aberta;
    const nome = (c.cliente_nome || "").split(" ")[0], texto = `Olá${nome ? ", " + nome : ""}! Passando para lembrar do pagamento de "${c.descricao}": ${formatarReais(c.valor_centavos)}, com vencimento em ${dBr(c.vencimento)}. Qualquer dúvida é só chamar!${pixMsg(cx, c.valor_centavos)}`;
    return h("div", { class: "card ct-linha" },
      h("button", { class: "ct-item", type: "button", onclick: () => detalheConta(cx, c) },
        h("span", { class: "ct-ico " + (feito ? "feito" : cls === "atrasada" || !rec ? "out" : "in") }, ic(feito ? "okc" : cls === "atrasada" ? "alert" : rec ? "down" : "up")),
        h("span", { class: "ct-meio" }, h("b", { text: c.descricao + (c.parcela_total > 1 ? ` (${c.parcela_n}/${c.parcela_total})` : "") }), h("small", { class: "muted", text: [c.cliente_nome, c.categoria].filter(Boolean).join(" · ") || (rec ? "Sem cliente" : "Sem categoria") })),
        h("span", { class: "ct-dir" }, h("b", { text: formatarReais(c.valor_centavos) }), h("span", { class: "ct-quando " + cls, text: qt }))),
      rec && aberta ? h("a", { class: "ct-wa", target: "_blank", rel: "noopener noreferrer", "aria-label": "Cobrar pelo WhatsApp", href: `https://wa.me/${c.cliente_whatsapp ? "55" + c.cliente_whatsapp : ""}?text=${encodeURIComponent(texto)}` }, ic("chat")) : null);
  };
  const grupo = (tit, itens) => itens.length ? [h("div", { class: "ct-grupo", text: `${tit} · ${itens.length}` }), h("div", { class: "ct-lista" }, itens.map(linha))] : [];
  if (f.sit === "aberta") {
    const at = r.filter(c => c.vencimento < hoje), sem = r.filter(c => c.vencimento >= hoje && dias(c.vencimento) <= 7), dep = r.filter(c => dias(c.vencimento) > 7);
    lista.replaceChildren(...grupo("Atrasadas", at), ...grupo("Nos próximos 7 dias", sem), ...grupo("Mais para frente", dep));
  } else lista.replaceChildren(h("div", { class: "ct-lista" }, r.map(linha)));
}
const pixMsg = (cx, valor) => { const e = cx.eu.recebimento; return e?.pix_chave ? `\n\nPix (copia e cola), ${formatarReais(valor)}:\n${pixPayload({ chave: e.pix_chave, nome: e.pix_nome, cidade: e.pix_cidade, valorCentavos: valor })}` : ""; };
function detalheConta(cx, c) {
  const { h, api, aviso, folha, campo, val, enviar, ic, eu } = cx;
  const erro = erroBox(h), corpo = h("div", { class: "form" }), rec = c.tipo === "receber";
  const d = folha((rec ? "A receber" : "A pagar") + (c.parcela_total > 1 ? ` · parcela ${c.parcela_n}/${c.parcela_total}` : ""), corpo);
  const fim = m => { d.close(); cx.fin?.recarregar(); aviso(m); };
  const nome = (c.cliente_nome || "").split(" ")[0];
  corpo.append(h("div", { class: "num", text: formatarReais(c.valor_centavos) }), h("b", { text: c.descricao }),
    h("p", { class: "muted", text: [c.cliente_nome, c.categoria, c.situacao === "paga" ? "paga em " + dBr(c.pago_em) : "vence " + dBr(c.vencimento)].filter(Boolean).join(" · ") }),
    h("span", { class: "selo st-" + (c.situacao === "atrasada" ? "recusado" : c.situacao === "paga" ? "aprovado" : c.situacao === "cancelada" ? "rascunho" : "enviado"), text: SIT[c.situacao] }),
    ...(c.cancelado_motivo ? [h("p", { class: "muted", text: "Motivo: " + c.cancelado_motivo })] : []));
  const wa = (texto, rot) => h("a", { class: "btn sec bloco", target: "_blank", rel: "noopener noreferrer", href: `https://wa.me/${c.cliente_whatsapp ? "55" + c.cliente_whatsapp : ""}?text=${encodeURIComponent(texto)}` }, ic("chat"), rot);
  if (c.status === "aberta") {
    corpo.append(campo("Data do " + (rec ? "recebimento" : "pagamento"), "b-data", { type: "date", value: hojeBr(), max: hojeBr() }),
      h("div", { class: "campo" }, h("label", { for: "b-forma", text: "Forma" }), h("select", { class: "entrada", id: "b-forma" }, Object.entries(FORMAS).map(([k, v]) => h("option", { value: k, text: v })))), erro);
    const ok = h("button", { class: "btn bloco", type: "button", text: rec ? "Marcar como recebida" : "Marcar como paga" });
    ok.addEventListener("click", () => enviar(ok, erro, async () => { await api(`/contas/${c.id}/baixar`, "POST", { data: val("b-data"), forma: val("b-forma") }); fim(rec ? "Recebimento registrado no caixa." : "Pagamento registrado no caixa."); }));
    corpo.append(ok);
    if (rec) corpo.append(wa(`Olá${nome ? ", " + nome : ""}! Passando para lembrar do pagamento de "${c.descricao}"${c.parcela_total > 1 ? ` (parcela ${c.parcela_n}/${c.parcela_total})` : ""}: ${formatarReais(c.valor_centavos)}, com vencimento em ${dBr(c.vencimento)}. Qualquer dúvida é só me chamar!${pixMsg(cx, c.valor_centavos)}`, c.situacao === "atrasada" ? "Cobrar pelo WhatsApp" : "Lembrar pelo WhatsApp"));
    corpo.append(campo("Cancelar esta conta (motivo)", "x-mot", { maxlength: 200 }));
    const x = h("button", { class: "btn perigo bloco", type: "button", text: "Cancelar conta" });
    x.addEventListener("click", () => enviar(x, erro, async () => { await api(`/contas/${c.id}/cancelar`, "POST", { motivo: val("x-mot") }); fim("Conta cancelada."); }));
    corpo.append(x);
  } else if (c.status === "paga" && rec) {
    corpo.append(wa(`Recibo: recebi${c.cliente_nome ? " de " + c.cliente_nome : ""} o valor de ${formatarReais(c.valor_centavos)} referente a "${c.descricao}", em ${dBr(c.pago_em)}. Obrigado! — ${eu.negocio.nome}`, "Enviar recibo pelo WhatsApp"));
    corpo.append(h("p", { class: "muted", text: "Para desfazer um recebimento, estorne o lançamento na aba Extrato: a conta volta a ficar em aberto." }));
  }
}

// ---------- formulários ----------
export function formLancamento(cx, tipoInicial, pre = {}) {
  const { h, api, aviso, folha, campo, val, enviar } = cx; let tipo = tipoInicial;
  const erro = erroBox(h), catSel = h("select", { class: "entrada", id: "l-cat", "aria-label": "Categoria" }), toggle = h("div", { class: "chips", role: "group", "aria-label": "Tipo" });
  const pintar = () => { catSel.replaceChildren(h("option", { value: "", text: "Sem categoria" }), ...CATEGORIAS[tipo].map(c => h("option", { value: c, text: c })));
    toggle.replaceChildren(...[["entrada", "Entrada"], ["saida", "Saída"]].map(([v, t]) => h("button", { type: "button", class: "chip", "aria-pressed": String(tipo === v), text: t, onclick: () => { tipo = v; pintar(); } }))); };
  pintar(); if (pre.categoria) catSel.value = pre.categoria;
  const fm = h("form", { class: "form", novalidate: true }, toggle,
    campo("Valor", "l-val", { inputmode: "decimal", prefixo: "R$", placeholder: "0,00", value: pre.valor_centavos ? reaisParaCampo(pre.valor_centavos) : "" }), campo("Descrição", "l-desc", { maxlength: 100, value: pre.descricao || "", placeholder: "Ex.: Troca de tomadas — Sr. João" }),
    h("div", { class: "grade2" }, campo("Data", "l-data", { type: "date", value: pre.data || hojeBr(), max: hojeBr() }),
      h("div", { class: "campo" }, h("label", { for: "l-forma", text: "Forma" }), h("select", { class: "entrada", id: "l-forma" }, Object.entries(FORMAS).map(([k, v]) => h("option", { value: k, text: v }))))),
    h("div", { class: "campo" }, h("label", { for: "l-cat", text: "Categoria" }), catSel));
  const ok = h("button", { class: "btn bloco", type: "submit", text: "Registrar" }); fm.append(erro, ok);
  const d = folha("Registrar no caixa", fm);
  if (pre.forma) document.getElementById("l-forma").value = pre.forma;
  fm.addEventListener("submit", ev => { ev.preventDefault(); enviar(ok, erro, async () => {
    const v = paraCentavos(val("l-val")); if (!v) throw new Error("Informe o valor, por exemplo 150,00.");
    await api("/lancamentos", "POST", { tipo, valor_centavos: v, descricao: val("l-desc"), data: val("l-data"), forma: val("l-forma"), categoria: val("l-cat") });
    d.close(); cx.fin?.recarregar(); aviso(tipo === "entrada" ? "Entrada registrada." : "Saída registrada."); }); });
  document.getElementById("l-val").focus();
}
export function formConta(cx, tipoInicial, base) {
  const { h, api, aviso, folha, campo, val, enviar } = cx; let tipo = tipoInicial;
  const erro = erroBox(h), catSel = h("select", { class: "entrada", id: "n-cat", "aria-label": "Categoria" }), toggle = h("div", { class: "chips", role: "group", "aria-label": "Tipo" }), previa = h("p", { class: "muted", "aria-live": "polite" });
  const pintar = () => { catSel.replaceChildren(h("option", { value: "", text: "Sem categoria" }), ...CATEGORIAS[tipo === "receber" ? "entrada" : "saida"].map(c => h("option", { value: c, text: c })));
    toggle.replaceChildren(...[["receber", "A receber"], ["pagar", "A pagar"]].map(([v, t]) => h("button", { type: "button", class: "chip", "aria-pressed": String(tipo === v), text: t, onclick: () => { tipo = v; pintar(); } }))); };
  pintar();
  const cli = h("select", { class: "entrada", id: "n-cli", "aria-label": "Cliente" }, h("option", { value: "", text: "Sem cliente" }), (cx.estado.clientes || []).map(c => h("option", { value: c.id, text: c.nome })));
  const fm = h("form", { class: "form", novalidate: true }, toggle, campo("Descrição", "n-desc", { maxlength: 100, placeholder: "Ex.: Reforma do banheiro" }),
    h("div", { class: "grade2" }, campo("Valor total", "n-val", { inputmode: "decimal", prefixo: "R$", placeholder: "0,00" }), campo("Parcelas", "n-par", { inputmode: "numeric", value: "1" })),
    campo("1º vencimento", "n-venc", { type: "date", value: hojeBr(7) }), previa,
    h("div", { class: "campo" }, h("label", { for: "n-cat", text: "Categoria" }), catSel), h("div", { class: "campo" }, h("label", { for: "n-cli", text: "Cliente (opcional)" }), cli));
  const ok = h("button", { class: "btn bloco", type: "submit", text: "Salvar" }); fm.append(erro, ok);
  const d = folha("Nova conta", fm);
  const mostrar = () => {
    const v = paraCentavos(val("n-val")), n = Number(val("n-par")), venc = val("n-venc");
    if (!v || !Number.isInteger(n) || n < 1 || n > 60 || v < n || !venc) return previa.replaceChildren();
    const ps = dividirParcelas(v, n);
    previa.textContent = n === 1 ? `Uma parcela de ${formatarReais(v)} em ${dBr(venc)}.` : `${n} parcelas: ${formatarReais(ps[0])}${ps[0] !== ps[n - 1] ? " (a primeira é maior por causa dos centavos)" : ""} · de ${dBr(venc)} até ${dBr(somarMeses(venc, n - 1))}.`;
  };
  fm.addEventListener("input", mostrar);
  fm.addEventListener("submit", ev => { ev.preventDefault(); enviar(ok, erro, async () => {
    const v = paraCentavos(val("n-val")); if (!v) throw new Error("Informe o valor, por exemplo 800,00.");
    await api("/contas", "POST", { tipo, descricao: val("n-desc"), valor_centavos: v, parcelas: Number(val("n-par")), vencimento: val("n-venc"), categoria: val("n-cat"), cliente_id: tipo === "receber" ? val("n-cli") || undefined : undefined });
    d.close(); cx.fin?.recarregar(); aviso("Conta salva."); }); });
  document.getElementById("n-desc").focus();
}
// Cobrança a partir de um orçamento aprovado (chamado pelo detalhe do orçamento)
export function cobrarOrcamento(cx, o, depois) {
  const { h, api, aviso, folha, campo, val, enviar } = cx, erro = erroBox(h);
  const fm = h("form", { class: "form", novalidate: true }, h("p", { class: "muted", text: `${o.codigo} · ${formatarReais(o.total_centavos)}${o.cliente_nome ? " · " + o.cliente_nome : ""}` }),
    h("div", { class: "grade2" }, campo("Parcelas", "r-par", { inputmode: "numeric", value: "1" }), campo("1º vencimento", "r-venc", { type: "date", value: hojeBr(7) })));
  const ok = h("button", { class: "btn bloco", type: "submit", text: "Gerar contas a receber" }); fm.append(erro, ok);
  const d = folha("Cobrar este orçamento", fm);
  fm.addEventListener("submit", ev => { ev.preventDefault(); enviar(ok, erro, async () => { await api("/contas", "POST", { orcamento_id: o.id, parcelas: Number(val("r-par")), vencimento: val("r-venc") }); d.close(); aviso("Contas a receber criadas."); depois?.(); }); });
}

// ---------- relatório ----------
async function relatorio(cx, f, corpo) {
  const { h, api, aviso, ic } = cx;
  f.de ||= hojeBr().slice(0, 7) + "-01"; f.ate ||= hojeBr();
  const de = h("input", { class: "entrada", type: "date", id: "rl-de", value: f.de, "aria-label": "De" }), ate = h("input", { class: "entrada", type: "date", id: "rl-ate", value: f.ate, "aria-label": "Até" });
  const sai = h("div", { class: "form" });
  const ir = h("button", { class: "btn sec", type: "button", text: "Ver período" });
  ir.addEventListener("click", () => { f.de = de.value; f.ate = ate.value; cx.recarregarAba(); });
  corpo.replaceChildren(h("div", { class: "grade2" }, h("div", { class: "campo" }, h("label", { for: "rl-de", text: "De" }), de), h("div", { class: "campo" }, h("label", { for: "rl-ate", text: "Até" }), ate)), ir, sai);
  let r;
  try { r = await api(`/financeiro/relatorio?de=${f.de}&ate=${f.ate}`); } catch (e) { return sai.replaceChildren(h("div", { class: "erro", text: e.message })); }
  const nomeCsv = `caixa-${f.de}-a-${f.ate}.csv`;
  const pegarCsv = async () => { const resp = await fetch(`/api/financeiro/csv?de=${f.de}&ate=${f.ate}`, { credentials: "same-origin" }); if (!resp.ok) throw new Error("Não consegui gerar a planilha."); return resp.blob(); };
  const baixar = async () => {
    try { const a = h("a", { href: URL.createObjectURL(await pegarCsv()), download: nomeCsv }); document.body.append(a); a.click(); a.remove(); } catch (e) { aviso(e.message); }
  };
  const totalSai = r.por_categoria.reduce((x, c) => x + c.saidas_centavos, 0);
  sai.replaceChildren(...[
    h("div", { class: "grade3" }, ...[["Entrou", r.entradas_centavos, "pos"], ["Saiu", r.saidas_centavos, "neg"], ["Sobrou", r.resultado_centavos, r.resultado_centavos < 0 ? "neg" : "pos"]].map(([t, v, c]) => h("div", { class: "card mini-card" }, h("span", { class: "rotulo-peq", text: t }), h("b", { class: c, text: formatarReais(v) })))),
    h("p", { class: "muted", text: `${r.lancamentos} lançamento${r.lancamentos === 1 ? "" : "s"} · ainda a receber no período: ${formatarReais(r.a_receber_no_periodo_centavos)} · a pagar: ${formatarReais(r.a_pagar_no_periodo_centavos)}` }),
    r.por_categoria.length ? h("section", { class: "card" }, h("div", { class: "oc-sub", text: "Por categoria" }), h("ul", { class: "oc-itens" }, r.por_categoria.map(c => h("li", {}, h("span", { text: c.categoria }),
      h("span", { class: "v", text: [c.entradas_centavos ? "+ " + formatarReais(c.entradas_centavos) : null, c.saidas_centavos ? "− " + formatarReais(c.saidas_centavos) + (totalSai ? ` (${Math.round(c.saidas_centavos * 100 / totalSai)} %)` : "") : null].filter(Boolean).join("  ") }))))) : null,
    r.por_forma.length ? h("section", { class: "card" }, h("div", { class: "oc-sub", text: "Por forma de pagamento" }), h("ul", { class: "oc-itens" }, r.por_forma.map(x => h("li", {}, h("span", { text: FORMAS[x.forma] || x.forma }), h("span", { class: "v", text: [x.entradas_centavos ? "+ " + formatarReais(x.entradas_centavos) : null, x.saidas_centavos ? "− " + formatarReais(x.saidas_centavos) : null].filter(Boolean).join("  ") }))))) : null,
    blocoContador(cx, r, f, pegarCsv, nomeCsv),
    h("div", { class: "acoes-rel" }, h("button", { class: "btn bloco", type: "button", onclick: baixar }, ic("doc"), "Baixar planilha (CSV)"), h("button", { class: "btn sec bloco", type: "button", text: "Imprimir / salvar em PDF", onclick: () => window.print() }))].filter(Boolean));
}

// ---------- enviar ao contador ----------
const textoContador = (cx, r, f) => {
  const R = formatarReais, linhas = [`Olá! Segue o resumo financeiro de ${cx.eu.negocio.nome}, de ${dBr(f.de)} a ${dBr(f.ate)}:`, "",
    `Entradas: ${R(r.entradas_centavos)}`, `Saídas: ${R(r.saidas_centavos)}`, `Resultado: ${R(r.resultado_centavos)}`, `A receber no período: ${R(r.a_receber_no_periodo_centavos)}`, `A pagar no período: ${R(r.a_pagar_no_periodo_centavos)}`];
  const sai = r.por_categoria.filter(c => c.saidas_centavos).slice(0, 6);
  if (sai.length) linhas.push("", "Principais saídas:", ...sai.map(c => `- ${c.categoria}: ${R(c.saidas_centavos)}`));
  linhas.push("", `${r.lancamentos} lançamento(s). A planilha com todos os lançamentos vai em anexo.`);
  return linhas.join("\n");
};
function blocoContador(cx, r, f, pegarCsv, nomeCsv) {
  const { h, api, aviso, ic, campo, val, enviar, eu } = cx, p = eu.parametros, tem = p.contador_email || p.contador_whatsapp;
  const erro = h("div", { class: "erro", role: "alert", hidden: true }), msg = textoContador(cx, r, f), assunto = `Resumo financeiro ${dBr(f.de)} a ${dBr(f.ate)} - ${eu.negocio.nome}`;
  const dados = h("form", { class: "form", novalidate: true }, h("p", { class: "muted", text: "Salve uma vez e o envio fica a um toque." }),
    campo("Nome do contador ou escritório", "ct-nome", { maxlength: 80, value: p.contador_nome || "" }),
    h("div", { class: "grade2" }, campo("E-mail", "ct-email", { type: "email", inputmode: "email", value: p.contador_email || "", placeholder: "contador@exemplo.com" }), campo("WhatsApp", "ct-wa", { inputmode: "tel", value: p.contador_whatsapp || "", placeholder: "(11) 91234-5678" })), erro);
  const salvar = h("button", { class: "btn bloco", type: "submit", text: "Salvar contato do contador" }); dados.append(salvar);
  dados.addEventListener("submit", ev => { ev.preventDefault(); enviar(salvar, erro, async () => {
    await api("/parametros/contador", "PUT", { nome: val("ct-nome"), email: val("ct-email"), whatsapp: val("ct-wa") });
    Object.assign(eu.parametros, { contador_nome: val("ct-nome"), contador_email: val("ct-email").trim().toLowerCase(), contador_whatsapp: val("ct-wa").replace(/\D/g, "") }); aviso("Contato salvo."); cx.recarregarAba(); }); });
  const compartilhar = async () => {
    try {
      const arq = new File([await pegarCsv()], nomeCsv, { type: "text/csv" });
      if (navigator.canShare?.({ files: [arq] })) { await navigator.share({ files: [arq], title: assunto, text: msg }); return; }
      aviso("Este aparelho não compartilha arquivo. Use o e-mail ou o WhatsApp abaixo e anexe a planilha baixada.");
    } catch (e) { if (e.name !== "AbortError") aviso("Não consegui compartilhar: " + e.message); }
  };
  const wa = h("a", { class: "btn sec bloco", target: "_blank", rel: "noopener noreferrer", href: `https://wa.me/${p.contador_whatsapp ? "55" + p.contador_whatsapp : ""}?text=${encodeURIComponent(msg)}` }, ic("chat"), "Resumo por WhatsApp");
  const mail = h("a", { class: "btn sec bloco", href: `mailto:${p.contador_email || ""}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(msg)}` }, ic("doc"), "Resumo por e-mail");
  return h("section", { class: "card ct-card" }, h("div", { class: "oc-sub", text: "Enviar para o contador" }),
    h("p", { class: "muted", text: tem ? `Para ${p.contador_nome || "o seu contador"}: resumo do período e planilha com todos os lançamentos.` : "Cadastre o contato do seu contador para enviar o resumo e a planilha do período." }),
    tem ? h("div", { class: "form" }, h("button", { class: "btn bloco", type: "button", onclick: compartilhar }, ic("doc"), "Enviar resumo + planilha"), p.contador_whatsapp ? wa : null, p.contador_email ? mail : null) : null,
    h("details", { class: "at-mais", open: !tem }, h("summary", { text: tem ? "Alterar contato do contador" : "Contato do contador" }), dados));
}
