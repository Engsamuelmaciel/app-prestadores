// Calculadora de serviço e orçamentos. Carregado só quando a pessoa abre essas telas.
import { paraCentavos, valorHora, formatarReais, formatarPct, reaisParaCampo, paraMinutos, formatarHoras, calcular, lucroDoPreco, veredito, variacoes } from "/dinheiro.js";

const dataBr = iso => iso.split("-").reverse().join("/");
const hojeMais = d => new Date(Date.now() - 3 * 3600e3 + d * 86400e3).toISOString().slice(0, 10);   // data de Brasília
const qtdTxt = c => (c / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const ROTULO = { rascunho: "Rascunho", enviado: "Enviado", aprovado: "Aprovado", recusado: "Recusado", expirado: "Vencido" };
const selo = s => ({ class: "selo st-" + s, text: ROTULO[s] || s });

// ============ Calculadora ============
export function montarCalculadora(cx) {
  const { h, ic, campo, eu } = cx, p = eu.parametros;
  const vh = valorHora(p.ganho_mensal_centavos, p.horas_mes);
  const f = h("form", { class: "form", novalidate: true },
    vh ? null : h("div", { class: "erro", text: "Você ainda não definiu quanto quer ganhar. Sem isso a sua hora não entra no preço: abra Mais › Ajustes." }),
    h("p", { class: "muted", text: `Sua hora vale ${formatarReais(vh)} · imposto ${formatarPct(p.imposto_bp)} · margem ${formatarPct(p.margem_bp)}` }),
    campo("Horas de trabalho", "k-h", { inputmode: "decimal", placeholder: "2 ou 2,5" }, "Quanto tempo você acha que leva."),
    h("div", { class: "grade2" },
      campo("Materiais", "k-m", { inputmode: "decimal", prefixo: "R$", placeholder: "0,00" }),
      campo("Deslocamento", "k-d", { inputmode: "decimal", prefixo: "R$", placeholder: "0,00" })),
    campo("Outros custos", "k-o", { inputmode: "decimal", prefixo: "R$", placeholder: "0,00" }),
    campo("Preço que vou cobrar (opcional)", "k-p", { inputmode: "decimal", prefixo: "R$", placeholder: "Deixe vazio para ver o sugerido" }));
  const res = h("section", { class: "card calc-res", "aria-live": "polite" });
  const criar = h("button", { class: "btn bloco", type: "button" }, ic("plus"), "Criar orçamento com esse valor");
  const val = id => f.querySelector("#" + id).value;   // o formulário ainda não está na página na 1ª conta
  const num = id => { const t = val(id).trim(); return t ? paraCentavos(t) : 0; };
  let ultimo = null;
  const atualizar = () => {
    if (!val("k-h").trim()) { ultimo = null; criar.hidden = true; return res.replaceChildren(h("p", { class: "muted", text: "Preencha as horas e os custos para ver o preço." })); }
    const min = paraMinutos(val("k-h")), mat = num("k-m"), des = num("k-d"), out = num("k-o"), pr = val("k-p").trim() ? paraCentavos(val("k-p")) : null;
    if (min == null || mat == null || des == null || out == null || pr === undefined || (val("k-p").trim() && pr == null)) { ultimo = null; return res.replaceChildren(h("p", { class: "muted", text: "Confira os números digitados: use valores como 2,5 ou 80,00." })), criar.hidden = true; }
    const e = { valorHoraC: vh, minutos: min, materiais: mat, deslocamento: des, outros: out, impostoBp: p.imposto_bp, margemBp: p.margem_bp };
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
      h("p", { class: "muted", text: `Mão de obra: ${formatarReais(r.maoDeObra)} (${formatarHoras(min)}).` }),
      mel && mel.length ? h("div", {}, h("div", { class: "oc-sub", text: "Onde melhorar" }), h("ul", { class: "passos" }, mel.map(([c, x]) => h("li", {}, h("span", { text: `${nome[c]}: ${x.delta > 0 ? "+" : "−"}${formatarReais(Math.abs(x.delta))} de lucro` }))))) : null);
  };
  f.addEventListener("input", atualizar);
  criar.addEventListener("click", () => ultimo && cx.novoOrcamento({
    titulo: "", custo_centavos: ultimo.r.custo, imposto_bp: p.imposto_bp,
    itens: [{ descricao: "Serviço", qtd_centi: 100, valor_unit_centavos: ultimo.preco }] }));
  atualizar();
  return [f, res, criar];
}

// ============ Orçamentos ============
export async function montarOrcamentos(cx) {
  const { h, ic, api, aviso } = cx;
  const st = cx.estado.filtroOrc ||= "";
  const chips = h("div", { class: "chips", role: "group", "aria-label": "Filtrar por situação" }, [["", "Todos"], ["rascunho", "Rascunhos"], ["enviado", "Enviados"], ["aprovado", "Aprovados"], ["recusado", "Recusados"], ["expirado", "Vencidos"]]
    .map(([v, t]) => h("button", { type: "button", class: "chip", "aria-pressed": String(cx.estado.filtroOrc === v), text: t, onclick: () => { cx.estado.filtroOrc = v; cx.recarregarAba(); } })));
  const lista = h("div", { class: "lista" });
  const calc = h("button", { class: "card item", type: "button", onclick: () => { cx.estado.abaMais = "calculadora"; cx.irPara("calculadora"); } },
    h("div", { class: "corpo" }, h("b", { text: "Calculadora de preço" }), h("div", { class: "sub", text: "Saiba quanto cobrar antes de passar o valor" })), ic("plus"));
  const topo = [calc, chips, lista];
  const carregar = async () => {
    let itens;
    try { itens = (await api("/orcamentos" + (st ? "?status=" + st : ""))).itens; } catch (e) { return lista.replaceChildren(h("div", { class: "erro", text: e.message })); }
    if (!itens.length) return lista.replaceChildren(h("div", { class: "vazio card" }, ic("work"), h("h2", { text: st ? "Nenhum orçamento aqui" : "Nenhum orçamento ainda" }),
      h("p", { text: st ? "Mude o filtro para ver os outros." : "Crie o primeiro e mande para o cliente aprovar pelo celular." }), st ? null : h("button", { class: "btn", type: "button", onclick: () => cx.novoOrcamento() }, ic("plus"), "Criar orçamento")));
    lista.replaceChildren(...itens.map(o => h("button", { class: "card item", type: "button", onclick: () => detalhe(cx, o.id, carregar) },
      h("div", { class: "corpo" }, h("b", { text: o.titulo }), h("div", { class: "sub", text: [o.codigo, o.cliente_nome || "Sem cliente", "até " + dataBr(o.validade)].join(" · ") })),
      h("div", { class: "dir" }, h("div", { class: "preco", text: formatarReais(o.total_centavos) }), h("span", selo(o.status_efetivo))))));
  };
  cx.aoSalvarOrc = carregar;
  carregar();
  return topo;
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
  const lerItens = () => [...itensBox.children].map((l, n) => {
    const q = paraCentavos(l.querySelector(".li-q").value), v = paraCentavos(l.querySelector(".li-v").value);
    if (!l.querySelector(".li-d").value.trim()) throw new Error(`Item ${n + 1}: escreva o que é.`);
    if (!q) throw new Error(`Item ${n + 1}: informe a quantidade (ex.: 1 ou 2,5).`);
    if (v == null) throw new Error(`Item ${n + 1}: informe o valor (ex.: 80,00).`);
    return { descricao: l.querySelector(".li-d").value, qtd_centi: q, valor_unit_centavos: v };
  });
  const somar = () => {
    let s = 0;
    for (const l of itensBox.children) { const q = paraCentavos(l.querySelector(".li-q").value), v = paraCentavos(l.querySelector(".li-v").value); if (q && v != null) s += Math.round(q * v / 100); }
    const dd = val("o-desc").trim() ? paraCentavos(val("o-desc")) || 0 : 0;
    total.replaceChildren(h("span", { text: "Total" }), h("span", { text: formatarReais(Math.max(0, s - dd)) }));
  };
  const clientes = cx.estado.clientes || [];
  const sel = h("select", { class: "entrada", id: "o-cli", "aria-label": "Cliente" }, h("option", { value: "", text: "Sem cliente cadastrado" }), clientes.map(c => h("option", { value: c.id, text: c.nome })));
  const cat = (cx.estado.catalogo || []);
  const addCat = cat.length ? h("select", { class: "entrada", "aria-label": "Adicionar serviço do catálogo", onchange: ev => { const s = cat.find(x => x.id === ev.target.value); if (s) { itensBox.append(linha({ descricao: s.nome, qtd_centi: 100, valor_unit_centavos: s.preco_centavos })); somar(); } ev.target.value = ""; } },
    h("option", { value: "", text: "+ Adicionar do meu catálogo" }), cat.map(s => h("option", { value: s.id, text: `${s.nome} · ${formatarReais(s.preco_centavos)}` }))) : null;
  const f = h("form", { class: "form", novalidate: true },
    campo("O que será feito", "o-tit", { maxlength: 100, value: base?.titulo || "", placeholder: "Ex.: Instalação de chuveiro" }),
    h("div", { class: "campo" }, h("label", { for: "o-cli", text: "Cliente" }), sel),
    h("div", { class: "campo" }, h("span", { class: "rotulo-peq", text: "Itens" }), itensBox, h("button", { class: "btn sec", type: "button", onclick: () => { itensBox.append(linha()); itensBox.lastChild.querySelector("input").focus(); somar(); } }, ic("plus"), "Adicionar item"), addCat),
    h("div", { class: "grade2" },
      campo("Desconto", "o-desc", { inputmode: "decimal", prefixo: "R$", value: base?.desconto_centavos ? reaisParaCampo(base.desconto_centavos) : "", placeholder: "0,00" }),
      campo("Válido até", "o-val", { type: "date", value: base?.validade || hojeMais(15), min: hojeMais(0), max: hojeMais(365) })),
    total,
    campo("Observações (aparecem para o cliente)", "o-obs", { tipo: "textarea", maxlength: 1000 }),
    campo("Condições (pagamento, garantia)", "o-con", { tipo: "textarea", maxlength: 500, placeholder: "Ex.: 50% na aprovação e 50% na entrega." }));
  const ok = h("button", { class: "btn bloco", type: "submit", text: edit ? "Salvar alterações" : "Salvar rascunho" });
  f.append(erro, ok);
  const d = folha(edit ? "Editar orçamento" : "Novo orçamento", f);
  (base?.itens?.length ? base.itens : [{}]).forEach(i => itensBox.append(linha(i)));
  document.getElementById("o-obs").value = base?.observacoes || ""; document.getElementById("o-con").value = base?.condicoes || "";
  if (base?.cliente_id) sel.value = base.cliente_id;
  f.addEventListener("input", somar); somar();
  f.addEventListener("submit", ev => { ev.preventDefault(); enviar(ok, erro, async () => {
    const dd = val("o-desc").trim() ? paraCentavos(val("o-desc")) : 0;
    if (dd == null) throw new Error("Desconto: use um valor como 20,00.");
    const corpo = { titulo: val("o-tit"), cliente_id: val("o-cli") || undefined, cliente_nome: val("o-cli") ? undefined : base?.cliente_nome, cliente_whatsapp: val("o-cli") ? undefined : base?.cliente_whatsapp,
      itens: lerItens(), desconto_centavos: dd, validade: val("o-val"), observacoes: val("o-obs"), condicoes: val("o-con"), custo_centavos: base?.custo_centavos || 0, imposto_bp: base?.imposto_bp || 0 };
    const r = await api(edit ? "/orcamentos/" + base.id : "/orcamentos", edit ? "PUT" : "POST", corpo);
    d.close(); await (recarregar || cx.aoSalvarOrc)?.(); aviso("Orçamento salvo."); cx.depoisDeSalvar?.(edit ? base.id : r.id);
  }); });
  document.getElementById("o-tit").focus();
}
export { detalhe as abrirDetalhe };
