// Serviços (o trabalho de verdade) e lucro: previsto × real, quanto deixou de ganhar. Carregado só quando a pessoa abre.
import { paraCentavos, formatarReais, formatarPct, reaisParaCampo } from "/dinheiro.js";
import { CATEGORIAS, FORMAS, dividirParcelas, somarMeses } from "/financeiro-modelo.js";
import { lucro, deixouDeGanhar } from "/servico-modelo.js";
import { prepararImagem } from "/imagem.js";

const hojeBr = (d = 0) => new Date(Date.now() - 3 * 3600e3 + d * 86400e3).toISOString().slice(0, 10);
const dBr = iso => iso.split("-").reverse().join("/");
const ST = { agendado: "Agendado", andamento: "Em andamento", concluido: "Concluído", cancelado: "Cancelado" };
const CLS = { agendado: "enviado", andamento: "enviado", concluido: "aprovado", cancelado: "rascunho" };
const erroBox = h => h("div", { class: "erro", role: "alert", hidden: true });
const falha = (h, e, retry) => [h("div", { class: "erro", text: e.message }), h("button", { class: "btn sec", type: "button", text: "Tentar de novo", onclick: retry })];
const reais = c => formatarReais(c);
const corLucro = v => v < 0 ? "neg" : "pos";

// ================= ficha do cliente (contato) =================
const STO = { rascunho: "Rascunho", enviado: "Enviado", aprovado: "Aprovado", recusado: "Recusado" };
export async function ficha(cx, id) {
  const { h, api, ic, aviso, folha } = cx;
  let r; try { r = await api(`/clientes/${id}/ficha`); } catch (e) { return aviso(e.message); }
  const c = r.cliente, corpo = h("div", { class: "form" }), d = folha("Cliente", corpo), sai = fn => () => { d.close(); fn(); };
  const base = { cliente_id: c.id, cliente_nome: c.nome, cliente_whatsapp: c.whatsapp };
  const num = (t, v, cls) => h("div", { class: "card mini-card" }, h("span", { class: "rotulo-peq", text: t }), h("b", { class: cls || "", text: v }));
  const linha = (t, sub, v, fn) => h("li", {}, h("button", { class: "linkbtn", type: "button", onclick: sai(fn) }, h("span", { text: t }), h("small", { text: sub })), h("span", { class: "v", text: v }));
  const lista = (t, itens) => itens.length ? h("section", { class: "card" }, h("div", { class: "oc-sub", text: t }), h("ul", { class: "oc-itens" }, itens)) : null;
  corpo.replaceChildren(...[
    h("div", { class: "item sem-borda" }, cx.avatar(c.nome), h("div", { class: "corpo" }, h("b", { text: c.nome }), h("div", { class: "sub", text: cx.fone(c.whatsapp) || "Sem telefone" }), c.endereco ? h("div", { class: "sub", text: c.endereco }) : null)),
    h("div", { class: "grade2" }, c.whatsapp ? h("a", { class: "btn bloco", href: "https://wa.me/55" + c.whatsapp, target: "_blank", rel: "noopener noreferrer" }, ic("chat"), "WhatsApp") : null,
      c.whatsapp ? h("a", { class: "btn sec bloco", href: "tel:+55" + c.whatsapp }, "Ligar") : null),
    c.observacoes ? h("p", { class: "muted", text: c.observacoes }) : null,
    h("div", { class: "grade3" }, num("Serviços feitos", String(r.servicos_concluidos)), num("Faturado", reais(r.faturado_centavos)), num("A receber", reais(r.a_receber_centavos), r.a_receber_centavos ? "neg" : "")),
    h("div", { class: "grade2" }, h("button", { class: "btn sec bloco", type: "button", onclick: sai(() => cx.novoServico(base)) }, "Novo serviço"), h("button", { class: "btn sec bloco", type: "button", onclick: sai(() => cx.novoOrcamento(base)) }, "Novo orçamento")),
    h("button", { class: "btn sec bloco", type: "button", onclick: sai(() => cx.agendar(base)) }, "Marcar na agenda"),
    lista("Próximos compromissos", r.proximos.map(e => h("li", {}, h("div", {}, e.titulo, h("small", { text: `${dBr(e.data)} às ${e.hora}` }))))),
    lista("Serviços", r.servicos.map(x => linha(x.titulo, `${x.codigo} · ${ST[x.status]}`, reais(x.status === "concluido" ? x.valor_final_centavos : x.valor_combinado_centavos), () => cx.verServico(x.id))))
    , lista("Orçamentos", r.orcamentos.map(x => linha(x.titulo, `${x.codigo} · ${STO[x.status] || x.status}`, reais(x.total_centavos), () => cx.verOrcamento(x.id)))),
    !r.servicos.length && !r.orcamentos.length ? h("p", { class: "muted", text: "Ainda não há serviços nem orçamentos deste cliente." }) : null,
    h("button", { class: "btn sec bloco", type: "button", onclick: sai(() => cx.editarCliente(c)) }, "Editar dados do cliente")].filter(Boolean));
}

// ================= comprovante =================
function comprovante(cx, s) {
  const { h, folha, ic, eu } = cx, falta = s.contas.filter(c => c.tipo === "receber" && c.status === "aberta"), faltaV = falta.reduce((t, c) => t + c.valor_centavos, 0), recebido = s.valor_final_centavos - faltaV;
  const dia = dBr(s.concluido_em.slice(0, 10));
  const par = (t, v, forte) => h("div", { class: "rc-par" + (forte ? " forte" : "") }, h("span", { text: t }), h("b", { text: v }));
  const texto = [`*Comprovante de serviço* — ${eu.negocio.nome}`, `${s.codigo} · ${dia}`, s.cliente_nome && `Cliente: ${s.cliente_nome}`, `Serviço: ${s.titulo}`, `Valor: ${reais(s.valor_final_centavos)}`, `Recebido: ${reais(recebido)}`, faltaV ? `Falta receber: ${reais(faltaV)}` : "Pago por completo."].filter(Boolean).join("\n");
  const corpo = h("div", { class: "recibo" }, h("div", { class: "rc-topo" }, h("b", { text: eu.negocio.nome }), h("span", { text: "Comprovante de serviço" })),
    par("Número", s.codigo), par("Data", dia), s.cliente_nome ? par("Cliente", s.cliente_nome) : null, par("Serviço", s.titulo),
    par("Valor do serviço", reais(s.valor_final_centavos)), par("Recebido", reais(recebido)), faltaV ? par("Falta receber", reais(faltaV), true) : par("Situação", "Pago por completo", true),
    ...falta.map(c => par(`Parcela ${c.parcela_n}/${c.parcela_total}`, `${reais(c.valor_centavos)} · vence ${dBr(c.vencimento)}`)),
    h("p", { class: "rc-nota", text: "Comprovante simples de serviço prestado. Não substitui nota fiscal." }),
    h("div", { class: "nao-imprimir acoes-rc" }, h("button", { class: "btn bloco", type: "button", onclick: () => window.print() }, "Imprimir / salvar em PDF"),
      s.cliente_whatsapp ? h("a", { class: "btn sec bloco", target: "_blank", rel: "noopener noreferrer", href: `https://wa.me/55${s.cliente_whatsapp}?text=${encodeURIComponent(texto)}` }, ic("chat"), "Enviar pelo WhatsApp") : null));
  folha("Comprovante", corpo);
}

// ================= lista =================
export async function montarServicos(cx) {
  const { h, api, ic, estado } = cx, f = estado.srv ||= { filtro: "aberto" };
  const chips = h("div", { class: "chips", role: "group", "aria-label": "Filtrar serviços" }, [["aberto", "Em aberto"], ["concluido", "Concluídos"], ["cancelado", "Cancelados"], ["", "Todos"]]
    .map(([v, t]) => h("button", { type: "button", class: "chip", "aria-pressed": String(f.filtro === v), text: t, onclick: () => { f.filtro = v; cx.recarregarAba(); } })));
  const lista = h("div", { class: "lista" }, h("div", { class: "esq" }));
  const busca = h("div", { class: "busca" }, ic("search"), h("input", { class: "entrada", type: "search", "aria-label": "Buscar serviço", placeholder: "Buscar por serviço, cliente ou código", value: f.q || "", autocomplete: "off", oninput: ev => { f.q = ev.target.value; carregar(); } }));
  const carregar = async () => {
    let it; try { it = (await api("/servicos" + (f.filtro ? "?status=" + f.filtro : ""))).itens; const q = (f.q || "").trim().toLowerCase(); if (q) it = it.filter(x => [x.titulo, x.cliente_nome, x.codigo].join(" ").toLowerCase().includes(q)); } catch (e) { return lista.replaceChildren(...falha(h, e, carregar)); }
    if (!it.length) return lista.replaceChildren(h("div", { class: "vazio card" }, ic("work"), h("h2", { text: f.filtro === "aberto" ? "Nenhum serviço em aberto" : "Nada por aqui" }),
      h("p", { text: "Um serviço guarda o que foi combinado, o que você gastou e quanto sobrou de verdade." }), h("button", { class: "btn", type: "button", onclick: () => formServico(cx) }, ic("plus"), "Criar serviço")));
    lista.replaceChildren(...it.map(s => h("button", { class: "card item", type: "button", onclick: () => detalhe(cx, s.id, carregar) },
      h("div", { class: "corpo" }, h("b", { text: s.titulo }), h("div", { class: "sub", text: [s.codigo, s.cliente_nome || "Sem cliente", s.data_prevista && s.status !== "concluido" ? "previsto " + dBr(s.data_prevista) : null].filter(Boolean).join(" · ") })),
      h("div", { class: "dir" }, h("div", { class: "preco", text: reais(s.status === "concluido" ? s.valor_final_centavos : s.valor_combinado_centavos) }), h("span", { class: "selo st-" + CLS[s.status], text: ST[s.status] })))));
  };
  cx.aoSalvarSrv = carregar; carregar();
  return [busca, chips, lista];
}

// ================= formulário =================
export function formServico(cx, base = {}, recarregar) {
  const { h, api, aviso, folha, campo, val, enviar, ic } = cx, edit = !!base.id, doOrc = base.origem === "orcamento";
  const erro = erroBox(h), linhas = h("div", { class: "linhas" }); let catalogoId = null;
  const catSel = () => h("select", { class: "entrada lc-c", "aria-label": "Categoria do custo" }, h("option", { value: "", text: "Sem categoria" }), CATEGORIAS.saida.map(c => h("option", { value: c, text: c })));
  const linha = (c = {}) => {
    const sel = catSel(); sel.value = c.categoria || "";
    const l = h("div", { class: "linha-item", "data-id": c.id || "" }, h("input", { class: "entrada lc-d", "aria-label": "Descrição do custo", placeholder: "Ex.: Material elétrico", maxlength: 100, value: c.descricao || "" }),
      h("div", { class: "li-n" }, sel, h("input", { class: "entrada lc-v", "aria-label": "Valor previsto em reais", inputmode: "decimal", placeholder: "0,00", value: c.previsto_centavos ? reaisParaCampo(c.previsto_centavos) : "" }),
        c.pago ? h("span", { class: "selo", text: "pago" }) : h("button", { class: "btn sec mini", type: "button", "aria-label": "Remover custo", onclick: () => l.remove() }, ic("x"))));
    if (c.pago) l.querySelectorAll("input,select").forEach(x => x.disabled = true);
    return l;
  };
  const cli = h("select", { class: "entrada", id: "sv-cli", "aria-label": "Cliente", disabled: doOrc }, h("option", { value: "", text: "Sem cliente cadastrado" }), (cx.estado.clientes || []).map(c => h("option", { value: c.id, text: c.nome })));
  const cat = cx.estado.catalogo || [];
  const doCatalogo = !edit && cat.length ? h("select", { class: "entrada", "aria-label": "Começar de um serviço do catálogo", onchange: ev => { const s = cat.find(x => x.id === ev.target.value); if (!s) return; catalogoId = s.id; document.getElementById("sv-tit").value = s.nome; document.getElementById("sv-val").value = reaisParaCampo(s.preco_centavos); linhas.replaceChildren(...(s.custo_estimado_centavos ? [linha({ descricao: "Custo estimado", previsto_centavos: s.custo_estimado_centavos })] : [])); } },
    h("option", { value: "", text: "Começar de um serviço do meu catálogo (opcional)" }), cat.map(s => h("option", { value: s.id, text: `${s.nome} · ${reais(s.preco_centavos)}` }))) : null;
  const previa = h("p", { class: "muted", "aria-live": "polite" });
  const fm = h("form", { class: "form", novalidate: true }, doCatalogo,
    campo("O que será feito", "sv-tit", { maxlength: 100, value: base.titulo || "", disabled: doOrc, placeholder: "Ex.: Reforma do banheiro" }),
    h("div", { class: "campo" }, h("label", { for: "sv-cli", text: "Cliente" }), cli),
    h("div", { class: "grade2" }, campo("Valor combinado", "sv-val", { inputmode: "decimal", prefixo: "R$", value: base.valor_combinado_centavos ? reaisParaCampo(base.valor_combinado_centavos) : "", disabled: doOrc, placeholder: "0,00" }), campo("Data prevista", "sv-data", { type: "date", value: base.data_prevista || "" })),
    h("div", { class: "campo" }, h("span", { class: "rotulo-peq", text: "O que você espera gastar" }), linhas, h("button", { class: "btn sec", type: "button", onclick: () => { linhas.append(linha()); linhas.lastChild.querySelector("input").focus(); } }, ic("plus"), "Adicionar custo")), previa,
    campo("Observações (opcional)", "sv-obs", { tipo: "textarea", maxlength: 500 }));
  const ok = h("button", { class: "btn bloco", type: "submit", text: edit ? "Salvar alterações" : "Criar serviço" }); fm.append(erro, ok);
  const d = folha(edit ? "Editar serviço" : "Novo serviço", fm);
  document.getElementById("sv-obs").value = base.observacoes || ""; if (base.cliente_id) cli.value = base.cliente_id;
  (base.custos || []).forEach(c => linhas.append(linha(c)));
  const custosLidos = () => [...linhas.children].map((l, n) => { const v = l.querySelector(".lc-v").value.trim() ? paraCentavos(l.querySelector(".lc-v").value) : 0; if (v == null) throw new Error(`Custo ${n + 1}: use um valor como 50,00.`);
    return { id: l.dataset.id || undefined, descricao: l.querySelector(".lc-d").value, categoria: l.querySelector(".lc-c").value, previsto_centavos: v }; }).filter(c => !(c.descricao === "" && !c.previsto_centavos));
  const prever = () => { try { const v = paraCentavos(val("sv-val")) || 0, cs = custosLidos().reduce((t, c) => t + c.previsto_centavos, 0), imp = cx.eu.parametros.imposto_bp, r = lucro(v, imp, cs);
    previa.textContent = v ? `Se tudo sair como combinado, sobram ${reais(r.lucro)} (${formatarPct(r.margemBp)}) depois de imposto e custos.` : ""; } catch { previa.textContent = ""; } };
  fm.addEventListener("input", prever); prever();
  fm.addEventListener("submit", ev => { ev.preventDefault(); enviar(ok, erro, async () => {
    const v = val("sv-val").trim() ? paraCentavos(val("sv-val")) : 0; if (v == null) throw new Error("Valor: use um número como 800,00.");
    const corpo = { titulo: val("sv-tit"), cliente_id: val("sv-cli") || undefined, valor_combinado_centavos: v, data_prevista: val("sv-data") || undefined, observacoes: val("sv-obs"), custos: custosLidos(), catalogo_id: catalogoId || undefined, orcamento_id: !edit && doOrc ? base.orcamento_id : undefined };
    const r = await api(edit ? "/servicos/" + base.id : "/servicos", edit ? "PUT" : "POST", corpo);
    d.close(); await (recarregar || cx.aoSalvarSrv)?.(); aviso("Serviço salvo."); if (!edit) detalhe(cx, r.id, recarregar || cx.aoSalvarSrv);
  }); });
  document.getElementById(edit ? "sv-obs" : "sv-tit").focus();
}

// ================= atendimento =================
// Do compromisso da agenda: cria o serviço (uma vez só), inicia e abre a tela de atendimento.
export async function atender(cx, ev, recarregar) {
  const corpo = ev.orcamento_id ? { orcamento_id: ev.orcamento_id, agenda_evento_id: ev.id, data_prevista: ev.data } :
    { titulo: ev.titulo, cliente_id: ev.cliente_id || undefined, cliente_nome: ev.cliente_nome, cliente_whatsapp: ev.cliente_whatsapp, valor_combinado_centavos: ev.valor_centavos || 0, data_prevista: ev.data, agenda_evento_id: ev.id };
  const r = await cx.api("/servicos", "POST", corpo);
  try { await cx.api(`/servicos/${r.id}/iniciar`, "POST", {}); } catch { /* já estava em andamento */ }
  await recarregar?.(); detalhe(cx, r.id, recarregar);
}
export async function custoNoServico(cx, id, pre) {
  let s; try { s = await cx.api("/servicos/" + id); } catch (e) { return cx.aviso(e.message); }
  lancarCusto(cx, s, async () => { await cx.recarregarAba?.(); detalhe(cx, id, () => cx.recarregarAba()); }, pre);
}
function lancarCusto(cx, s, depois, pre = {}) {
  const { h, api, aviso, folha, campo, val, enviar } = cx, erro = erroBox(h);
  const f = h("form", { class: "form", novalidate: true }, campo("O que foi", "lc-d", { maxlength: 100, placeholder: "Ex.: Estacionamento" }),
    h("div", { class: "campo" }, h("label", { for: "lc-c", text: "Categoria" }), h("select", { class: "entrada", id: "lc-c" }, h("option", { value: "", text: "Sem categoria" }), CATEGORIAS.saida.map(c => h("option", { value: c, text: c })))),
    campo("Valor", "lc-v", { inputmode: "decimal", prefixo: "R$", placeholder: "0,00" }),
    h("div", { class: "campo" }, h("label", { for: "lc-p", text: "Já pagou?" }), h("select", { class: "entrada", id: "lc-p" }, h("option", { value: "1", text: "Sim, já paguei (sai do caixa)" }), h("option", { value: "0", text: "Ainda não (pago depois)" }))),
    h("div", { class: "grade2" }, h("div", { class: "campo" }, h("label", { for: "lc-f", text: "Forma" }), h("select", { class: "entrada", id: "lc-f" }, Object.entries(FORMAS).map(([k, v]) => h("option", { value: k, text: v })))), campo("Data", "lc-data", { type: "date", value: hojeBr(), max: hojeBr() })), erro);
  const ok = h("button", { class: "btn bloco", type: "submit", text: "Lançar custo" }); f.append(ok);
  const d = folha("Lançar custo · " + s.titulo, f);
  if (pre.descricao) document.getElementById("lc-d").value = pre.descricao; if (pre.valor_centavos) document.getElementById("lc-v").value = reaisParaCampo(pre.valor_centavos);
  { const c = document.getElementById("lc-c"), fp = document.getElementById("lc-f"); if (pre.categoria && [...c.options].some(o => o.value === pre.categoria)) c.value = pre.categoria; if (pre.forma && [...fp.options].some(o => o.value === pre.forma)) fp.value = pre.forma; if (pre.data) document.getElementById("lc-data").value = pre.data; }
  import("/voz.js").then(m => f.prepend(m.entradaDeFala(cx, r => {                      // falar preenche; quem registra é o botão
    document.getElementById("lc-d").value = r.descricao; if (r.valorCentavos) document.getElementById("lc-v").value = reaisParaCampo(r.valorCentavos);
    const c = document.getElementById("lc-c"), fp = document.getElementById("lc-f"); if ([...c.options].some(o => o.value === r.categoria)) c.value = r.categoria; if (r.forma && [...fp.options].some(o => o.value === r.forma)) fp.value = r.forma;
  }))).catch(() => {});
  f.addEventListener("submit", ev => { ev.preventDefault(); enviar(ok, erro, async () => { const v = paraCentavos(val("lc-v")); if (!v) throw new Error("Informe o valor, por exemplo 25,00.");
    await api(`/servicos/${s.id}/custos`, "POST", { descricao: val("lc-d"), categoria: val("lc-c"), real_centavos: v, pago: val("lc-p") === "1", forma: val("lc-f"), data: val("lc-data") }); d.close(); await depois(); aviso("Custo lançado."); }); });
  document.getElementById("lc-d").focus();
}

// ================= detalhe =================
export async function detalhe(cx, id, recarregar) {
  const { h, api, aviso, folha, campo, val, enviar, ic } = cx;
  let s; try { s = await api("/servicos/" + id); } catch (e) { return aviso(e.message); }
  const erro = erroBox(h), corpo = h("div", { class: "form" }), d = folha(s.codigo, corpo), ativo = ["agendado", "andamento"].includes(s.status);
  const reabrir = async msg => { d.close(); await recarregar?.(); if (msg) aviso(msg); };
  const btn = (txt, fn, cls = "btn sec bloco") => { const b = h("button", { class: cls, type: "button", text: txt }); b.addEventListener("click", () => enviar(b, erro, fn)); return b; };
  const res = (rot, v, cls) => h("div", {}, h("span", { class: "rotulo-peq", text: rot }), h("b", { class: cls || "", text: v }));
  const linhaCusto = c => h("li", {}, h("div", {}, c.descricao, h("small", { text: [c.previsto_centavos ? `previsto ${reais(c.previsto_centavos)}` : "lançado no atendimento", c.categoria].filter(Boolean).join(" · ") })),
    h("span", { class: "v" }, c.pago ? h("span", {}, reais(c.real_centavos ?? 0), " ", h("span", { class: "selo", text: "pago" })) : s.status === "concluido" ? h("span", { text: c.real_centavos != null ? reais(c.real_centavos) : "—" }) :
      ativo ? h("button", { class: "btn sec mini", type: "button", text: "Pagar", onclick: () => pagar(c) }) : "—"));
  const pagar = c => {
    const e2 = erroBox(h), f2 = h("form", { class: "form", novalidate: true }, campo("Quanto pagou", "pg-val", { inputmode: "decimal", prefixo: "R$", value: reaisParaCampo(c.previsto_centavos || 0) }), campo("Data", "pg-data", { type: "date", value: hojeBr(), max: hojeBr() }),
      h("div", { class: "campo" }, h("label", { for: "pg-forma", text: "Forma" }), h("select", { class: "entrada", id: "pg-forma" }, Object.entries(FORMAS).map(([k, v]) => h("option", { value: k, text: v })))), e2);
    const ok = h("button", { class: "btn bloco", type: "submit", text: "Registrar pagamento (sai do caixa)" }); f2.append(ok);
    const d2 = folha(c.descricao, f2);
    f2.addEventListener("submit", ev => { ev.preventDefault(); enviar(ok, e2, async () => { const v = paraCentavos(val("pg-val")); if (!v) throw new Error("Informe o valor pago, por exemplo 120,00.");
      await api(`/servicos/${id}/custos/${c.id}/pagar`, "POST", { real_centavos: v, data: val("pg-data"), forma: val("pg-forma") }); d2.close(); d.close(); await recarregar?.(); detalhe(cx, id, recarregar); aviso("Despesa registrada no caixa."); }); });
  };
  const topo = [h("div", { class: "linha-sp" }, h("span", { class: "selo st-" + CLS[s.status], text: ST[s.status] }), h("b", { text: reais(s.status === "concluido" ? s.valor_final_centavos : s.valor_combinado_centavos) })),
    h("h3", { text: s.titulo }), s.cliente_nome ? h("p", { class: "muted", text: "Cliente: " + s.cliente_nome }) : null, s.data_prevista && ativo ? h("p", { class: "muted", text: "Previsto para " + dBr(s.data_prevista) }) : null, s.motivo ? h("p", { class: "muted", text: "Motivo do cancelamento: " + s.motivo }) : null].filter(Boolean);
  const lp = s.lucro_previsto, lr = s.lucro_real;
  const bloco = h("section", { class: "card calc-res" }, h("div", { class: "oc-sub", text: lr ? "Previsto × real" : "Lucro previsto" }),
    lr ? h("div", { class: "calc-grade" }, res("Faturado", reais(s.valor_final_centavos)), res("Custos reais", reais(s.custos_reais_centavos)), res("Lucro real", reais(lr.lucro), corLucro(lr.lucro))) :
      h("div", { class: "calc-grade" }, res("Combinado", reais(s.valor_combinado_centavos)), res("Custos previstos", reais(s.custos_previstos_centavos)), res("Lucro previsto", reais(lp.lucro), corLucro(lp.lucro))),
    h("p", { class: "muted", text: lr ? `Imposto ${reais(lr.imposto)} · margem real ${formatarPct(lr.margemBp)} · previsto era ${reais(lp.lucro)} (${formatarPct(lp.margemBp)})` : `Imposto ${reais(lp.imposto)} · margem prevista ${formatarPct(lp.margemBp)}` }),
    lr ? blocoDeixou(h, s.deixou_de_ganhar) : null);
  const contas = s.contas.length ? h("section", { class: "card" }, h("div", { class: "oc-sub", text: "Cobranças e contas deste serviço" }), h("ul", { class: "oc-itens" }, s.contas.map(c => h("li", {}, h("div", {}, `${c.tipo === "receber" ? "A receber" : "A pagar"}${c.parcela_total > 1 ? ` ${c.parcela_n}/${c.parcela_total}` : ""}`, h("small", { text: `${c.status === "aberta" ? "vence " + dBr(c.vencimento) : c.status}` })), h("span", { class: "v", text: reais(c.valor_centavos) }))))) : null;
  const acoes = [], reabre = async () => { d.close(); await recarregar?.(); detalhe(cx, id, recarregar); };
  if (s.status === "concluido") acoes.push(btn("Quanto rendeu a minha hora?", async () => { d.close(); cx.horaDoServico({ titulo: s.titulo, valor_centavos: s.valor_final_centavos, custos_centavos: s.custos_reais_centavos }, async r => { await recarregar?.(); aviso(`Sua hora agora vale ${reais(r.valorHoraC)}.`); }); }, "btn sec bloco"), btn("Emitir comprovante", async () => { d.close(); comprovante(cx, s); }, "btn bloco"));
  if (s.status === "andamento") acoes.push(btn("+ Lançar custo", async () => { d.close(); lancarCusto(cx, s, reabre); }, "btn bloco"));
  if (s.status === "agendado") acoes.push(btn("Iniciar serviço", async () => { await api(`/servicos/${id}/iniciar`, "POST", {}); await reabrir("Serviço em andamento."); detalhe(cx, id, recarregar); }, "btn bloco"));
  if (ativo) { acoes.push(btn("Concluir serviço", async () => { d.close(); concluir(cx, s, recarregar); }, s.status === "agendado" ? "btn sec bloco" : "btn bloco"),
    btn("Marcar na agenda", async () => { d.close(); cx.agendar({ titulo: s.titulo, cliente_id: s.cliente_id || undefined, cliente_nome: s.cliente_nome, cliente_whatsapp: s.cliente_whatsapp, valor_centavos: s.valor_combinado_centavos, data: s.data_prevista || undefined }); }),
    btn("Editar", async () => { d.close(); formServico(cx, s, recarregar); }),
    campo("Cancelar serviço (motivo)", "sc-mot", { maxlength: 200 }), erro, btn("Cancelar serviço", async () => { await api(`/servicos/${id}/cancelar`, "POST", { motivo: val("sc-mot") }); await reabrir("Serviço cancelado."); }, "btn perigo bloco")); }
  else acoes.push(erro);
  const notas = h("section", { class: "card" }, h("div", { class: "oc-sub", text: "Anotações do atendimento" }),
    ativo ? h("div", { class: "grade-nota" }, h("input", { class: "entrada", id: "nt-t", maxlength: 500, "aria-label": "Nova anotação", placeholder: "Ex.: cliente pediu 20 fotos a mais" }), btn("Anotar", async () => { await api(`/servicos/${id}/notas`, "POST", { texto: val("nt-t") }); await reabre(); }, "btn sec")) : null,
    s.notas.length ? h("ul", { class: "oc-itens" }, s.notas.map(n => h("li", {}, h("div", {}, n.texto, h("small", { text: new Date(n.criado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) }))))) : h("p", { class: "muted", text: "Nada anotado ainda." }));
  if (ativo) {
    // ---- visão do atendimento: tempo, números, ações rápidas ----
    const gasto = s.custos.reduce((t, c) => t + (c.pago ? c.real_centavos || 0 : c.previsto_centavos || 0), 0), sobra = lucro(s.valor_combinado_centavos, s.imposto_bp, gasto).lucro;
    const tempoTxt = () => { if (s.status !== "andamento") return s.data_prevista ? "Previsto para " + dBr(s.data_prevista) : "Ainda não iniciado"; if (!s.iniciado_em) return "Em atendimento";
      const min = Math.max(0, Math.floor((Date.now() - new Date(s.iniciado_em).getTime()) / 60000)), hh = Math.floor(min / 60), mm = min % 60;
      return "Iniciado há " + (hh ? `${hh} h ${mm} min` : `${mm} min`); };
    const tempo = h("b", { class: "at-tempo", text: tempoTxt() });
    const desde = s.status === "andamento" && s.iniciado_em ? h("small", { class: "muted", text: "desde as " + new Date(s.iniciado_em).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }) }) : null;
    const relogio = setInterval(() => { tempo.textContent = tempoTxt(); }, 30000); d.addEventListener("close", () => clearInterval(relogio));
    const cabeca = h("section", { class: "card at-cabeca" },
      h("div", {}, h("span", { class: "selo st-" + CLS[s.status], text: ST[s.status] })),
      h("h3", { text: s.titulo }), s.cliente_nome ? h("p", { class: "muted", text: s.cliente_nome }) : null,
      h("div", { class: "at-rel" }, h("span", { class: "ic ic-clock", "aria-hidden": "true" }), h("div", {}, tempo, desde)));
    const tiles = h("section", { class: "card calc-res at-tiles" }, h("div", { class: "calc-grade" }, res("Combinado", reais(s.valor_combinado_centavos)), res("Gastos", reais(gasto), gasto ? "neg" : ""), res("Sobra até agora", reais(sobra), corLucro(sobra))));
    const falar = h("button", { class: "btn at-mic", type: "button", "aria-label": "Lançar gasto falando" }, h("span", { class: "ic ic-mic", "aria-hidden": "true" }));
    falar.addEventListener("click", () => import("/voz.js").then(m => {
      const dv = folha("Falar o gasto", m.entradaDeFala(cx, r => { dv.close(); d.close(); lancarCusto(cx, s, reabre2, { descricao: r.descricao, valor_centavos: r.valorCentavos || undefined, categoria: r.categoria, forma: r.forma }); })); }));
    const reabre2 = async () => { await recarregar?.(); detalhe(cx, id, recarregar); };
    const rapidas = s.status === "andamento" ? h("div", { class: "at-acoes" }, btn("+ Lançar gasto", async () => { d.close(); lancarCusto(cx, s, reabre2); }, "btn at-gasto"), falar) :
      btn("Iniciar serviço", async () => { await api(`/servicos/${id}/iniciar`, "POST", {}); await reabrir("Serviço em andamento."); detalhe(cx, id, recarregar); }, "btn bloco");
    const gastos = s.custos.length ? h("section", { class: "card" }, h("div", { class: "oc-sub", text: "Gastos deste atendimento" }), h("ul", { class: "oc-itens" }, s.custos.map(linhaCusto))) : null;
    const concluirBtn = btn("Concluir serviço", async () => { d.close(); concluir(cx, s, recarregar); }, s.status === "andamento" ? "btn bloco at-concluir" : "btn sec bloco");
    const mais = h("details", { class: "at-mais" }, h("summary", { text: "Mais opções" }), ...acoes.filter(a => a !== erro && !/Lançar custo|Iniciar serviço|Concluir serviço/.test(a.textContent || "") ));
    corpo.replaceChildren(...[cabeca, tiles, rapidas, gastos, blocoFotos(cx, s), notas, concluirBtn, erro, mais].filter(Boolean));
    return;
  }
  const pedirAvaliacao = s => {
    const link = cx.eu.recebimento?.link_avaliacao;
    const msg = `Olá${s.cliente_nome ? ", " + s.cliente_nome.split(" ")[0] : ""}! Obrigado por contratar ${cx.eu.negocio.nome}. Se gostou do serviço, pode deixar sua avaliação? Leva 1 minuto e me ajuda muito: ${link || ""}`;
    return link ? h("a", { class: "btn sec bloco", target: "_blank", rel: "noopener noreferrer", href: `https://wa.me/${s.cliente_whatsapp ? "55" + s.cliente_whatsapp : ""}?text=${encodeURIComponent(msg)}` }, ic("star"), "Pedir avaliação ao cliente")
      : btn("Pedir avaliação ao cliente", async () => { aviso("Cadastre o link de avaliação em Mais › Como receber."); }, "btn sec bloco");
  };
  {
    // ---- visão do serviço encerrado: resultado em destaque ----
    const conc = s.status === "concluido", lr2 = s.lucro_real, lpv = s.lucro_previsto;
    const cab = h("section", { class: "card at-cabeca" },
      h("div", { class: "linha-sp" }, h("span", { class: "selo st-" + CLS[s.status], text: ST[s.status] }), h("small", { class: "muted", text: conc && s.concluido_em ? "em " + dBr(s.concluido_em.slice(0, 10)) : "" })),
      h("h3", { text: s.titulo }), s.cliente_nome ? h("p", { class: "muted", text: s.cliente_nome }) : null,
      conc ? h("div", { class: "at-res " + (lr2.lucro >= 0 ? "ok" : "neg") }, h("span", { class: "rotulo-peq", text: "Lucro real" }), h("b", { text: reais(lr2.lucro) }), h("small", { text: `margem ${formatarPct(lr2.margemBp)} · previsto era ${reais(lpv.lucro)}` })) :
        h("div", { class: "at-res neg" }, h("span", { class: "rotulo-peq", text: "Serviço cancelado" }), h("small", { text: s.motivo ? "Motivo: " + s.motivo : "Sem motivo informado." })));
    const tl = conc ? h("section", { class: "card calc-res at-tiles" }, h("div", { class: "calc-grade" }, res("Faturado", reais(s.valor_final_centavos)), res("Custos", reais(s.custos_reais_centavos), s.custos_reais_centavos ? "neg" : ""), res("Imposto", reais(lr2.imposto)))) :
      h("section", { class: "card calc-res at-tiles" }, h("div", { class: "calc-grade" }, res("Combinado", reais(s.valor_combinado_centavos)), res("Custos previstos", reais(s.custos_previstos_centavos))));
    const deixou = conc && s.deixou_de_ganhar?.total ? h("details", { class: "at-mais" }, h("summary", { text: `Quanto deixou de ganhar: ${reais(s.deixou_de_ganhar.total)}` }), blocoDeixou(h, s.deixou_de_ganhar)) : null;
    const gastosF = s.custos.length ? h("section", { class: "card" }, h("div", { class: "oc-sub", text: "Gastos" }), h("ul", { class: "oc-itens" }, s.custos.map(linhaCusto))) : null;
    const rapidasF = conc ? h("div", { class: "form" }, btn("Emitir comprovante", async () => { d.close(); comprovante(cx, s); }, "btn bloco at-gasto"), btn("Quanto rendeu a minha hora?", async () => { d.close(); cx.horaDoServico({ titulo: s.titulo, valor_centavos: s.valor_final_centavos, custos_centavos: s.custos_reais_centavos }, async r => { await recarregar?.(); aviso(`Sua hora agora vale ${reais(r.valorHoraC)}.`); }); }, "btn sec bloco"), pedirAvaliacao(s)) : null;
    corpo.replaceChildren(...[cab, tl, rapidasF, conc ? blocoFotos(cx, s) : null, deixou, gastosF, contas, s.notas.length ? notas : null, erro].filter(Boolean));
    return;
  }
  corpo.append(...topo, bloco, s.custos.length ? h("section", { class: "card" }, h("div", { class: "oc-sub", text: "Custos" }), h("ul", { class: "oc-itens" }, s.custos.map(linhaCusto))) : null, contas, ativo || s.notas.length ? notas : null, ...acoes);
  corpo.replaceChildren(...[...corpo.children].filter(Boolean));
}
// fotos do atendimento: privadas; o prestador escolhe quais mostrar na página
function blocoFotos(cx, s) {
  const { h, api, aviso, folha, ic } = cx, grade = h("div", { class: "ft-grade" }), caixa = h("section", { class: "card" });
  const carregar = async () => {
    let l; try { l = (await api(`/servicos/${s.id}/fotos`)).itens; } catch { return; }
    grade.replaceChildren(...l.map(f => h("button", { class: "ft-item", type: "button", "aria-label": `Foto ${f.momento}`, onclick: () => abrir(f) }, h("img", { src: "/api/servicos/fotos/" + f.id, alt: "", loading: "lazy" }), h("span", { class: "ft-sel", text: f.momento + (f.na_pagina ? " · na página" : "") }))));
  };
  const abrir = f => {
    const leg = h("input", { class: "entrada", maxlength: 80, placeholder: "Legenda (opcional)", "aria-label": "Legenda" }), erro = h("div", { class: "erro", role: "alert", hidden: true });
    const b = h("button", { class: "btn bloco", type: "button", text: "Mostrar na minha página" });
    b.addEventListener("click", async () => { b.disabled = true; erro.hidden = true; try { await api(`/servicos/fotos/${f.id}/pagina`, "POST", { legenda: leg.value }); d.close(); aviso("Foto adicionada ao rascunho da página. Publique em Mais › Minha página para aparecer."); carregar(); } catch (e) { erro.textContent = e.message; erro.hidden = false; b.disabled = false; } });
    const d = folha(`Foto (${f.momento})`, h("div", { class: "form" }, h("img", { class: "ft-grande", src: "/api/servicos/fotos/" + f.id, alt: "Foto do serviço" }),
      f.na_pagina ? h("p", { class: "muted", text: "Esta foto já foi para o rascunho da sua página." }) : [h("p", { class: "muted", text: "Fica só com você até escolher mostrar. Vai para o rascunho da página; publique para aparecer ao público." }), leg, erro, b]));
  };
  const add = momento => { const inp = h("input", { type: "file", accept: "image/*", hidden: true }); inp.addEventListener("change", async () => { const arq = inp.files[0]; inp.remove(); if (!arq) return;
    try { await cx.enviarFoto(`/api/servicos/${s.id}/fotos?momento=${momento}`, await prepararImagem(arq)); aviso("Foto salva."); carregar(); } catch (e) { aviso(e.message); } }); document.body.append(inp); inp.click(); };
  caixa.append(h("div", { class: "oc-sub", text: "Fotos do serviço" }), grade, h("div", { class: "ft-botoes" }, ...[["antes", "Antes"], ["durante", "Durante"], ["depois", "Depois"]].map(([m, t]) => h("button", { class: "btn sec mini", type: "button", onclick: () => add(m) }, ic("plus"), t))));
  carregar(); return caixa;
}
function blocoDeixou(h, x) {
  const li = (t, v, dica) => v ? h("li", {}, h("div", {}, t, h("small", { text: dica })), h("span", { class: "v", text: reais(v) })) : null;
  return h("div", {}, h("div", { class: "oc-sub", text: "Quanto você deixou de ganhar" }), x.total ? h("ul", { class: "oc-itens" }, ...[li("Desconto dado", x.desconto, "combinado − faturado"), li("Gastou além do previsto", x.custoAcima, "custos reais − previstos"), li("Faturado e ainda não recebido", x.naoRecebido, "contas em aberto"), li("Orçamentos recusados ou vencidos", x.recusados, "no período")].filter(Boolean),
    h("li", {}, h("b", { text: "Total" }), h("b", { class: "v", text: reais(x.total) }))) : h("p", { class: "muted", text: "Nada. Você recebeu o combinado e gastou o previsto." }));
}

// ================= concluir =================
function concluir(cx, s, recarregar) {
  const { h, api, aviso, folha, campo, val, enviar, ic } = cx, erro = erroBox(h), linhas = h("div", { class: "linhas" }), previa = h("div", { class: "card calc-res", "aria-live": "polite" });
  const abertos = s.custos.filter(c => !c.pago), pagos = s.custos.filter(c => c.pago);
  const catSel = () => h("select", { class: "entrada cc-c", "aria-label": "Categoria" }, h("option", { value: "", text: "Sem categoria" }), CATEGORIAS.saida.map(c => h("option", { value: c, text: c })));
  const linha = (c = {}, novo = false) => h("div", { class: "linha-item", "data-id": c.id || "", "data-novo": novo ? "1" : "" },
    novo ? h("input", { class: "entrada cc-d", "aria-label": "Descrição do custo", placeholder: "Custo que apareceu", maxlength: 100 }) : h("b", { text: c.descricao }),
    h("div", { class: "li-n lc-concl" }, novo ? catSel() : h("small", { class: "muted", text: "previsto " + reais(c.previsto_centavos) }), h("input", { class: "entrada cc-v", "aria-label": "Valor real em reais", inputmode: "decimal", placeholder: "Real", value: !novo && (c.real_centavos ?? c.previsto_centavos) ? reaisParaCampo(c.real_centavos ?? c.previsto_centavos) : "" }),
      h("label", { class: "chk" }, h("input", { type: "checkbox", class: "cc-p", checked: true }), "paguei")));
  abertos.forEach(c => linhas.append(linha(c)));
  const venc = h("div", { class: "grade2" }, campo("Parcelas do que falta", "co-par", { inputmode: "numeric", value: "1" }), campo("1º vencimento", "co-venc", { type: "date", value: hojeBr(7) })), vencC = campo("Vencimento das despesas a pagar", "co-vc", { type: "date", value: hojeBr(7) });
  const lido = () => {
    const final = paraCentavos(val("co-final") || "0"), rec = val("co-rec").trim() === "" ? final : paraCentavos(val("co-rec"));
    if (final == null || rec == null) throw new Error("Confira os valores digitados (use 900,00).");
    const cs = [...linhas.children].map(l => { const v = l.querySelector(".cc-v").value.trim() === "" ? null : paraCentavos(l.querySelector(".cc-v").value); return { id: l.dataset.id || undefined, novo: !!l.dataset.novo, descricao: l.querySelector(".cc-d")?.value, categoria: l.querySelector(".cc-c")?.value, real: v, pago: l.querySelector(".cc-p").checked }; });
    return { final, rec, cs };
  };
  const atualizar = () => {
    let x; try { x = lido(); } catch { return previa.replaceChildren(h("p", { class: "muted", text: "Confira os valores digitados." })); }
    const real = pagos.reduce((t, c) => t + (c.real_centavos || 0), 0) + x.cs.reduce((t, c) => t + (c.real || 0), 0), prev = s.custos_previstos_centavos, lr = lucro(x.final, s.imposto_bp, real), resto = Math.max(0, x.final - x.rec);
    const dg = deixouDeGanhar({ combinado: s.valor_combinado_centavos, final: x.final, previsto: prev, real, naoRecebido: resto });
    venc.hidden = resto <= 0; vencC.hidden = !x.cs.some(c => !c.pago && c.real > 0);
    previa.replaceChildren(h("div", { class: "oc-sub", text: "Como vai ficar" }), h("div", { class: "calc-grade" }, h("div", {}, h("span", { class: "rotulo-peq", text: "Custos reais" }), h("b", { text: reais(real) })), h("div", {}, h("span", { class: "rotulo-peq", text: "Lucro real" }), h("b", { class: corLucro(lr.lucro), text: reais(lr.lucro) })), h("div", {}, h("span", { class: "rotulo-peq", text: "Margem" }), h("b", { text: formatarPct(lr.margemBp) }))),
      h("p", { class: "muted", text: resto > 0 ? `Falta receber ${reais(resto)}: vira conta a receber.` : "Tudo recebido." }), dg.total ? h("p", { class: "muted", text: `Deixou de ganhar ${reais(dg.total)} (desconto ${reais(dg.desconto)}, gasto a mais ${reais(dg.custoAcima)}, a receber ${reais(dg.naoRecebido)}).` }) : null);
  };
  const fm = h("form", { class: "form", novalidate: true }, campo("Valor faturado (o que você cobrou no fim)", "co-final", { inputmode: "decimal", prefixo: "R$", value: reaisParaCampo(s.valor_combinado_centavos) }),
    h("div", { class: "campo" }, h("span", { class: "rotulo-peq", text: "Quanto gastou de verdade (informe o valor real de cada custo, pode ser 0)" }), pagos.length ? h("p", { class: "muted", text: `Já pagos durante o serviço: ${pagos.map(c => c.descricao + " " + reais(c.real_centavos)).join(", ")}.` }) : null, linhas,
      h("button", { class: "btn sec", type: "button", onclick: () => { linhas.append(linha({}, true)); linhas.lastChild.querySelector("input").focus(); atualizar(); } }, ic("plus"), "Apareceu outro custo")),
    vencC, campo("Quanto você já recebeu?", "co-rec", { inputmode: "decimal", prefixo: "R$", value: reaisParaCampo(s.valor_combinado_centavos), placeholder: "0,00" }, "O que falta vira conta a receber."),
    h("div", { class: "grade2" }, h("div", { class: "campo" }, h("label", { for: "co-forma", text: "Forma" }), h("select", { class: "entrada", id: "co-forma" }, Object.entries(FORMAS).map(([k, v]) => h("option", { value: k, text: v })))), campo("Data", "co-data", { type: "date", value: hojeBr(), max: hojeBr() })), venc, previa);
  const ok = h("button", { class: "btn bloco", type: "submit", text: "Concluir e lançar no financeiro" }); fm.append(erro, ok);
  const d = folha("Concluir " + s.codigo, fm);
  fm.addEventListener("input", atualizar); fm.addEventListener("change", atualizar); atualizar();
  fm.addEventListener("submit", ev => { ev.preventDefault(); enviar(ok, erro, async () => {
    const x = lido(), custos = [];
    for (const c of x.cs) { if (c.novo) { if (c.real) custos.push({ descricao: c.descricao, categoria: c.categoria, real_centavos: c.real, pago: c.pago }); continue; } if (c.real == null) throw new Error("Informe o valor real de cada custo (pode ser 0)."); custos.push({ id: c.id, real_centavos: c.real, pago: c.pago }); }
    const r = await api(`/servicos/${s.id}/concluir`, "POST", { valor_final_centavos: x.final, recebido_centavos: x.rec, forma: val("co-forma"), data: val("co-data"), parcelas: Number(val("co-par")) || 1, vencimento: val("co-venc"), vencimento_custos: val("co-vc"), custos });
    d.close(); await recarregar?.(); aviso(`Concluído. Lucro real: ${reais(r.lucro_real.lucro)}.`); detalhe(cx, s.id, recarregar);
  }); });
  document.getElementById("co-final").focus();
}

// ================= lucro =================
export async function montarLucro(cx) {
  const { h, api, ic, estado } = cx, f = estado.lucro ||= { de: hojeBr().slice(0, 7) + "-01", ate: hojeBr() };
  const de = h("input", { class: "entrada", type: "date", id: "lu-de", value: f.de, "aria-label": "De" }), ate = h("input", { class: "entrada", type: "date", id: "lu-ate", value: f.ate, "aria-label": "Até" });
  const ver = h("button", { class: "btn sec", type: "button", text: "Ver período", onclick: () => { f.de = de.value; f.ate = ate.value; cx.recarregarAba(); } });
  const sai = h("div", { class: "form" }, h("div", { class: "esq" }));
  (async () => {
    let r; try { r = await api(`/servicos/lucro?de=${f.de}&ate=${f.ate}`); } catch (e) { return sai.replaceChildren(h("div", { class: "erro", text: e.message })); }
    if (!r.servicos) return sai.replaceChildren(h("div", { class: "vazio card" }, ic("work"), h("h2", { text: "Nenhum serviço concluído neste período" }), h("p", { text: "Conclua um serviço para ver quanto sobrou de verdade." })));
    const card = (t, v, c) => h("div", { class: "card mini-card" }, h("span", { class: "rotulo-peq", text: t }), h("b", { class: c || "", text: v }));
    const rank = (t, l) => l.length ? h("section", { class: "card" }, h("div", { class: "oc-sub", text: t }), h("ul", { class: "oc-itens" }, l.map(x => h("li", {}, h("button", { class: "linkbtn", type: "button", onclick: () => detalhe(cx, x.id, () => cx.recarregarAba()) }, h("span", { text: x.titulo }), h("small", { text: `${x.codigo} · margem ${formatarPct(x.margem_real_bp)}` })), h("span", { class: "v " + corLucro(x.lucro_real_centavos), text: reais(x.lucro_real_centavos) })))) ) : null;
    sai.replaceChildren(...[
      h("div", { class: "grade3" }, card("Faturado", reais(r.faturado_centavos)), card("Custos", reais(r.custos_reais_centavos), "neg"), card("Lucro real", reais(r.lucro_real_centavos), corLucro(r.lucro_real_centavos))),
      h("p", { class: "muted", text: `${r.servicos} serviço${r.servicos > 1 ? "s" : ""} · margem real ${formatarPct(r.margem_real_bp)} · imposto ${reais(r.imposto_centavos)} · o previsto era ${reais(r.lucro_previsto_centavos)}` }),
      h("section", { class: "card" }, blocoDeixou(h, r.deixou_de_ganhar), r.orcamentos_perdidos ? h("p", { class: "muted", text: `Orçamentos perdidos no período: ${r.orcamentos_perdidos}.` }) : null, r.despesas_em_cancelados_centavos ? h("p", { class: "muted", text: `Despesas em serviços cancelados (perda, fora da conta acima): ${reais(r.despesas_em_cancelados_centavos)}.` }) : null),
      rank("Os que mais deram lucro", r.mais_lucrativos), rank("Os que menos deram lucro", r.menos_lucrativos),
      r.por_cliente.length ? h("section", { class: "card" }, h("div", { class: "oc-sub", text: "Por cliente" }), h("ul", { class: "oc-itens" }, r.por_cliente.map(c => h("li", {}, h("div", {}, c.cliente, h("small", { text: `${c.servicos} serviço${c.servicos > 1 ? "s" : ""} · faturou ${reais(c.faturado_centavos)}` })), h("span", { class: "v " + corLucro(c.lucro_centavos), text: reais(c.lucro_centavos) }))))) : null].filter(Boolean));
  })();
  return [h("div", { class: "grade2" }, h("div", { class: "campo" }, h("label", { for: "lu-de", text: "De" }), de), h("div", { class: "campo" }, h("label", { for: "lu-ate", text: "Até" }), ate)), ver, sai];
}
