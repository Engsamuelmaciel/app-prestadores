// Agenda do prestador: dia (com a semana no topo), mês e lista. Carregado só quando a pessoa abre a aba.
import { paraCentavos, formatarReais, reaisParaCampo } from "/dinheiro.js";

const PX = 56;                                                     // altura de 1 hora na linha do tempo
const hojeBr = (d = 0) => new Date(Date.now() - 3 * 3600e3 + d * 86400e3).toISOString().slice(0, 10);
const agoraMin = () => { const d = new Date(Date.now() - 3 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const somaDias = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const dow = iso => new Date(iso + "T00:00:00Z").getUTCDay();         // 0 = domingo
const segunda = iso => somaDias(iso, -((dow(iso) + 6) % 7));
const dBr = iso => iso.split("-").reverse().join("/");
const min = hhmm => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3);
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const fim = e => hhmm(min(e.hora) + e.duracao_min);
const DIA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const rotuloDia = iso => { const t = new Date(iso + "T00:00:00Z").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", timeZone: "UTC" }); return t[0].toUpperCase() + t.slice(1); };
const nomeMes = m => { const t = new Date(m + "-01T00:00:00Z").toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }); return t[0].toUpperCase() + t.slice(1); };
const ST = { agendado: "Agendado", concluido: "Concluído", faltou: "Faltou", cancelado: "Cancelado" };
const durTxt = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? " " + (m % 60) + " min" : ""}`;
const erroBox = h => h("div", { class: "erro", role: "alert", hidden: true });

export async function montarAgenda(cx) {
  const { h, api, ic, estado } = cx, f = estado.ag ||= { vista: "dia", dia: hojeBr(), mes: hojeBr().slice(0, 7) };
  const corpo = h("div", { class: "form" });
  const chips = h("div", { class: "chips", role: "group", "aria-label": "Tipo de visão" }, [["dia", "Dia"], ["mes", "Mês"], ["lista", "Lista"]]
    .map(([v, t]) => h("button", { type: "button", class: "chip", "aria-pressed": String(f.vista === v), text: t, onclick: () => { f.vista = v; cx.recarregarAba(); } })));
  const recarregar = () => cx.recarregarAba();
  const abrir = e => detalhe(cx, e, recarregar);
  ({ dia: vistaDia, mes: vistaMes, lista: vistaLista })[f.vista](cx, f, corpo, abrir, recarregar);
  return [chips, corpo];
}
export const acoesNovoEvento = (cx, dia) => {
  const { h, folha, ic } = cx, d = folha("O que você quer marcar?", h("div", { class: "form" },
    ...[["servico", "Marcar um serviço", "Cliente, horário e local"], ["bloqueio", "Bloquear um horário", "Almoço, folga, compromisso pessoal"]]
      .map(([t, a, b]) => h("button", { class: "card item", type: "button", onclick: () => { d.close(); formEvento(cx, { tipo: t, data: dia }); } }, ic("plus"), h("div", { class: "corpo" }, h("b", { text: a }), h("div", { class: "sub", text: b }))))));
};
const falha = (h, e, retry) => [h("div", { class: "erro", text: e.message }), h("button", { class: "btn sec", type: "button", text: "Tentar de novo", onclick: retry })];

// ---------- dia (faixa da semana + linha do tempo) ----------
async function vistaDia(cx, f, corpo, abrir, recarregar) {
  const { h, api, ic } = cx;
  const seg = segunda(f.dia), fimSem = somaDias(seg, 6);
  corpo.replaceChildren(h("div", { class: "esq" }), h("div", { class: "esq" }));
  let itens;
  try { itens = (await api(`/agenda?de=${seg}&ate=${fimSem}`)).itens; } catch (e) { return corpo.replaceChildren(...falha(h, e, () => vistaDia(cx, f, corpo, abrir, recarregar))); }
  const ativos = it => it.filter(e => e.status !== "cancelado");
  const faixa = h("div", { class: "ag-semana", role: "group", "aria-label": "Dias da semana" }, Array.from({ length: 7 }, (_, i) => {
    const d = somaDias(seg, i), n = ativos(itens.filter(e => e.data === d)).length;
    return h("button", { type: "button", class: "ag-dia" + (d === hojeBr() ? " hoje" : ""), "aria-pressed": String(d === f.dia), "aria-label": `${rotuloDia(d)}, ${n} compromisso${n === 1 ? "" : "s"}`, onclick: () => { f.dia = d; recarregar(); } },
      h("span", { text: DIA[dow(d)] }), h("b", { text: String(+d.slice(8)) }), h("i", { class: n ? "ponto" : "" }));
  }));
  const nav = h("div", { class: "linha-sp mes" },
    h("button", { class: "btn sec mini", type: "button", "aria-label": "Dia anterior", onclick: () => { f.dia = somaDias(f.dia, -1); recarregar(); } }, "‹"),
    h("b", { text: rotuloDia(f.dia) }),
    h("button", { class: "btn sec mini", type: "button", "aria-label": "Próximo dia", onclick: () => { f.dia = somaDias(f.dia, 1); recarregar(); } }, "›"));
  const hoje = f.dia === hojeBr() ? null : h("button", { class: "btn link", type: "button", text: "Ir para hoje", onclick: () => { f.dia = hojeBr(); recarregar(); } });
  const doDia = itens.filter(e => e.data === f.dia);
  corpo.replaceChildren(...[nav, faixa, hoje, timeline(h, doDia, f.dia, abrir),
    !doDia.length ? h("p", { class: "muted ag-vazio", text: "Nada marcado neste dia. Toque em \"Novo\" para marcar um serviço." }) : null].filter(Boolean));
}
function timeline(h, evs, dia, abrir) {
  const vis = evs.filter(e => e.status !== "cancelado"), canc = evs.filter(e => e.status === "cancelado");
  let ini = 7, fimH = 19;
  for (const e of vis) { ini = Math.min(ini, Math.floor(min(e.hora) / 60)); fimH = Math.max(fimH, Math.ceil((min(e.hora) + e.duracao_min) / 60)); }
  const tl = h("div", { class: "ag-tl" }), grade = h("div", { class: "ag-grade" });
  tl.style.height = (fimH - ini) * PX + "px";
  for (let hr = ini; hr < fimH; hr++) { const l = h("div", { class: "ag-hora" }, h("span", { text: String(hr).padStart(2, "0") + ":00" })); l.style.top = (hr - ini) * PX + "px"; tl.append(l); }
  // lado a lado quando se sobrepõem: agrupa em "blocos" que se encostam e reparte em colunas
  const ord = [...vis].sort((a, b) => min(a.hora) - min(b.hora) || b.duracao_min - a.duracao_min), blocos = [];
  for (const e of ord) { const b = blocos[blocos.length - 1]; if (b && min(e.hora) < b.fim) { b.itens.push(e); b.fim = Math.max(b.fim, min(e.hora) + e.duracao_min); } else blocos.push({ itens: [e], fim: min(e.hora) + e.duracao_min }); }
  for (const b of blocos) {
    const col = []; for (const e of b.itens) { let c = col.findIndex(u => u <= min(e.hora)); if (c < 0) { c = col.length; col.push(0); } col[c] = min(e.hora) + e.duracao_min; e._c = c; }
    for (const e of b.itens) {
      const el = h("button", { type: "button", class: `ag-ev st-${e.status} ${e.tipo}${e.duracao_min <= 30 ? " curto" : ""}`, "aria-label": `${e.titulo}, ${e.hora} às ${fim(e)}${e.cliente_nome ? ", " + e.cliente_nome : ""}, ${ST[e.status]}`, onclick: () => abrir(e) },
        h("b", { text: e.titulo }), h("span", { text: `${e.hora}–${fim(e)}${e.cliente_nome ? " · " + e.cliente_nome : ""}` }));
      el.style.top = (min(e.hora) - ini * 60) / 60 * PX + "px"; el.style.height = Math.max(26, e.duracao_min / 60 * PX - 2) + "px";
      el.style.left = (e._c / col.length) * 100 + "%"; el.style.width = `calc(${100 / col.length}% - 3px)`;
      grade.append(el);
    }
  }
  if (dia === hojeBr()) { const m = agoraMin(); if (m >= ini * 60 && m <= fimH * 60) { const l = h("div", { class: "ag-agora", "aria-hidden": "true" }); l.style.top = (m - ini * 60) / 60 * PX + "px"; grade.append(l); } }
  tl.append(grade);
  return h("div", {}, tl, canc.length ? h("details", { class: "ag-canc" }, h("summary", { text: `${canc.length} cancelado${canc.length > 1 ? "s" : ""}` }),
    canc.map(e => h("button", { class: "card item apagado", type: "button", onclick: () => abrir(e) }, h("div", { class: "corpo" }, h("b", { text: e.titulo }), h("div", { class: "sub", text: `${e.hora} · ${e.motivo}` }))))) : null);
}

// ---------- mês ----------
async function vistaMes(cx, f, corpo, abrir, recarregar) {
  const { h, api } = cx;
  const prim = f.mes + "-01", ult = somaDias(new Date(Date.UTC(+f.mes.slice(0, 4), +f.mes.slice(5), 1)).toISOString().slice(0, 10), -1);
  corpo.replaceChildren(h("div", { class: "esq" }), h("div", { class: "esq" }));
  let itens;
  try { itens = (await api(`/agenda?de=${prim}&ate=${ult}`)).itens.filter(e => e.status !== "cancelado"); } catch (e) { return corpo.replaceChildren(...falha(h, e, () => vistaMes(cx, f, corpo, abrir, recarregar))); }
  const mudar = n => { const t = +f.mes.slice(0, 4) * 12 + (+f.mes.slice(5) - 1) + n; f.mes = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; recarregar(); };
  const nav = h("div", { class: "linha-sp mes" }, h("button", { class: "btn sec mini", type: "button", "aria-label": "Mês anterior", onclick: () => mudar(-1) }, "‹"), h("b", { text: nomeMes(f.mes) }),
    h("button", { class: "btn sec mini", type: "button", "aria-label": "Próximo mês", onclick: () => mudar(1) }, "›"));
  const celulas = []; for (let i = 0; i < (dow(prim) + 6) % 7; i++) celulas.push(h("span", { class: "ag-vaz" }));
  for (let d = prim; d <= ult; d = somaDias(d, 1)) {
    const n = itens.filter(e => e.data === d).length;
    celulas.push(h("button", { type: "button", class: "ag-cel" + (d === hojeBr() ? " hoje" : ""), "aria-label": `${rotuloDia(d)}, ${n} compromisso${n === 1 ? "" : "s"}`, onclick: () => { f.dia = d; f.vista = "dia"; recarregar(); } },
      h("b", { text: String(+d.slice(8)) }), n ? h("i", { class: "num-ag", text: String(n) }) : null));
  }
  corpo.replaceChildren(nav, h("div", { class: "ag-mes" }, ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map(t => h("small", { text: t })), ...celulas));
}

// ---------- lista ----------
async function vistaLista(cx, f, corpo, abrir, recarregar) {
  const { h, api, ic } = cx;
  corpo.replaceChildren(h("div", { class: "esq" }), h("div", { class: "esq" }));
  let itens;
  try { itens = (await api(`/agenda?de=${hojeBr()}&ate=${hojeBr(60)}`)).itens.filter(e => e.status === "agendado"); } catch (e) { return corpo.replaceChildren(...falha(h, e, () => vistaLista(cx, f, corpo, abrir, recarregar))); }
  if (!itens.length) return corpo.replaceChildren(h("div", { class: "vazio card" }, ic("work"), h("h2", { text: "Nada marcado nos próximos 60 dias" }), h("button", { class: "btn", type: "button", onclick: () => acoesNovoEvento(cx, hojeBr()) }, ic("plus"), "Marcar um serviço")));
  const dias = [...new Set(itens.map(e => e.data))];
  corpo.replaceChildren(...dias.flatMap(d => [h("div", { class: "oc-sub", text: (d === hojeBr() ? "Hoje · " : d === hojeBr(1) ? "Amanhã · " : "") + rotuloDia(d) }),
    ...itens.filter(e => e.data === d).map(e => h("button", { class: "card item", type: "button", onclick: () => abrir(e) },
      h("div", { class: "ag-h" }, h("b", { text: e.hora }), h("small", { text: durTxt(e.duracao_min) })),
      h("div", { class: "corpo" }, h("b", { text: e.titulo }), h("div", { class: "sub", text: [e.cliente_nome, e.local].filter(Boolean).join(" · ") || (e.tipo === "bloqueio" ? "Horário bloqueado" : "Sem cliente") })), e.valor_centavos ? h("div", { class: "preco", text: formatarReais(e.valor_centavos) }) : null))]));
}

// ---------- detalhe ----------
function detalhe(cx, e, recarregar) {
  const { h, api, aviso, folha, campo, val, enviar, ic, eu } = cx;
  const erro = erroBox(h), corpo = h("div", { class: "form" }), bloq = e.tipo === "bloqueio";
  const d = folha(bloq ? "Horário bloqueado" : "Compromisso", corpo);
  const fimOk = msg => { d.close(); recarregar(); if (msg) aviso(msg); };
  const mudar = async (status, motivo) => { try { await api(`/agenda/${e.id}/status`, "POST", { status, motivo }); } catch (x) { if (x.dados?.conflitos) { if (!confirm(`Já tem ${x.dados.conflitos[0].titulo} às ${x.dados.conflitos[0].hora}. Reabrir mesmo assim?`)) return; await api(`/agenda/${e.id}/status`, "POST", { status, ignorar_conflito: true }); } else throw x; } };
  corpo.append(h("div", { class: "linha-sp" }, h("span", { class: "selo st-" + ({ agendado: "enviado", concluido: "aprovado", faltou: "recusado", cancelado: "rascunho" })[e.status], text: ST[e.status] }), h("b", { text: `${dBr(e.data)} · ${e.hora}–${fim(e)}` })),
    h("h3", { text: e.titulo }), ...[e.cliente_nome && "Cliente: " + e.cliente_nome, e.local && "Local: " + e.local, e.valor_centavos && "Valor combinado: " + formatarReais(e.valor_centavos), e.observacoes, e.motivo && "Motivo: " + e.motivo].filter(Boolean).map(t => h("p", { class: "muted", text: t })));
  const btn = (txt, fn, cls = "btn sec bloco") => { const b = h("button", { class: cls, type: "button", text: txt }); b.addEventListener("click", () => enviar(b, erro, fn)); return b; };
  if (e.status === "agendado") {
    if (!bloq && e.cliente_whatsapp) corpo.append(h("a", { class: "btn sec bloco", target: "_blank", rel: "noopener noreferrer",
      href: `https://wa.me/55${e.cliente_whatsapp}?text=${encodeURIComponent(`Olá${e.cliente_nome ? ", " + e.cliente_nome.split(" ")[0] : ""}! Passando para confirmar nosso horário: ${rotuloDia(e.data).toLowerCase()} às ${e.hora}${e.local ? ", em " + e.local : ""}. Está tudo certo? — ${eu.negocio.nome}`)}` }, ic("chat"), "Lembrar cliente pelo WhatsApp"));
    if (!bloq) corpo.append(btn(e.servico_id ? "Abrir atendimento" : "Iniciar atendimento", async () => { await cx.atender(e, recarregar); d.close(); }, "btn bloco"));
    if (!bloq && !e.servico_id) corpo.append(btn("Serviço concluído", async () => { await mudar("concluido"); if (e.valor_centavos) return recebimento(); fimOk("Marcado como concluído."); }, "btn sec bloco"), btn("Cliente faltou", async () => { await mudar("faltou"); fimOk("Registrado: cliente faltou."); }));
    corpo.append(btn(bloq ? "Editar bloqueio" : "Editar / remarcar", async () => { d.close(); formEvento(cx, e, recarregar); }));
    corpo.append(campo(bloq ? "Remover bloqueio (motivo)" : "Cancelar (motivo)", "ag-mot", { maxlength: 200 }), erro, btn(bloq ? "Remover bloqueio" : "Cancelar compromisso", async () => { await mudar("cancelado", val("ag-mot")); fimOk(bloq ? "Bloqueio removido." : "Compromisso cancelado."); }, "btn perigo bloco"));
    if (e.grupo_id) corpo.append(btn("Cancelar este e os próximos da série", async () => { const r = await api(`/agenda/${e.id}/serie`, "POST", { motivo: val("ag-mot") || "Série encerrada" }); fimOk(`${r.cancelados} compromisso(s) cancelado(s).`); }, "btn sec bloco"));
  } else corpo.append(erro, btn("Reabrir (voltar para agendado)", async () => { await mudar("agendado"); fimOk("Compromisso reaberto."); }));
  function recebimento() {
    corpo.replaceChildren(h("p", { class: "selo", text: "Serviço concluído" }), h("p", { text: `Registrar o recebimento de ${formatarReais(e.valor_centavos)} no caixa?` }),
      h("button", { class: "btn bloco", type: "button", text: "Registrar entrada", onclick: async () => { d.close(); recarregar(); const m = await import("/financeiro.js"); m.formLancamento(cx, "entrada", { valor_centavos: e.valor_centavos, descricao: e.titulo + (e.cliente_nome ? " — " + e.cliente_nome : ""), categoria: "Serviços" }); } }),
      h("button", { class: "btn link", type: "button", text: "Agora não", onclick: () => fimOk() }));
  }
}

// ---------- formulário ----------
export function formEvento(cx, base = {}, recarregar) {
  const { h, api, aviso, folha, campo, val, enviar } = cx, edit = !!base.id, bloq = base.tipo === "bloqueio";
  const erro = erroBox(h), conf = h("div", { class: "erro", role: "alert", hidden: true });
  const durs = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480], atual = base.duracao_min || (bloq ? 60 : 60);
  if (!durs.includes(atual)) durs.push(atual); durs.sort((a, b) => a - b);
  const cli = h("select", { class: "entrada", id: "g-cli", "aria-label": "Cliente" }, h("option", { value: "", text: "Sem cliente cadastrado" }), (cx.estado.clientes || []).map(c => h("option", { value: c.id, text: c.nome })));
  const usarPick = !edit && !bloq && !base.titulo;                                      // novo serviço: escolhe do catálogo ou "não cadastrado"
  const durSel = h("select", { class: "entrada", id: "g-dur", "aria-label": "Duração" }, durs.map(m => h("option", { value: m, text: durTxt(m), selected: m === atual })));
  const tit = campo(bloq ? "Motivo" : usarPick ? "Nome do serviço" : "O que será feito", "g-tit", { maxlength: 100, value: base.titulo || "", placeholder: bloq ? "Ex.: Almoço, folga" : "Ex.: Instalação de chuveiro" });
  tit.hidden = usarPick;
  const pick = usarPick ? h("select", { class: "entrada", id: "g-pick", "aria-label": "O que será feito", onchange: ev => {
    const v = ev.target.value; if (!v) return;
    if (v === "__novo") { tit.hidden = false; document.getElementById("g-tit").focus(); return; }
    const c = (cx.estado.catalogo || []).find(x => x.id === v); if (!c) return; tit.hidden = true;
    document.getElementById("g-tit").value = c.nome; document.getElementById("g-valor").value = c.preco_centavos ? reaisParaCampo(c.preco_centavos) : "";
    if (c.duracao_min) { if (![...durSel.options].some(o => Number(o.value) === c.duracao_min)) durSel.append(h("option", { value: c.duracao_min, text: durTxt(c.duracao_min) })); durSel.value = c.duracao_min; } } }) : null;
  const pintarPick = () => pick?.replaceChildren(h("option", { value: "", text: "Escolha o serviço…" }), ...(cx.estado.catalogo || []).map(c => h("option", { value: c.id, text: `${c.nome} · ${formatarReais(c.preco_centavos)}` })), h("option", { value: "__novo", text: "＋ Serviço não cadastrado" }));
  pintarPick(); if (usarPick && !cx.estado.catalogo) cx.api("/catalogo").then(r => { cx.estado.catalogo = r.itens; pintarPick(); }).catch(() => {});
  const abrir = edit && (base.local || base.observacoes);
  const mais = bloq ? null : h("div", { class: "campo", id: "g-mais", hidden: !abrir }, campo("Local", "g-loc", { maxlength: 160, value: base.local || "", placeholder: "Endereço ou ponto de referência" }), campo("Observações", "g-obs", { tipo: "textarea", maxlength: 500 }));
  const maisBtn = bloq ? null : h("button", { class: "btn link", type: "button", text: "+ Local e observações (opcional)", hidden: !!abrir, onclick: () => { maisBtn.hidden = true; mais.hidden = false; document.getElementById("g-loc").focus(); } });
  const fm = h("form", { class: "form", novalidate: true },
    pick ? h("div", { class: "campo" }, h("label", { for: "g-pick", text: "O que será feito" }), pick) : null, tit,
    bloq ? null : h("div", { class: "campo" }, h("label", { for: "g-cli", text: "Cliente" }), cli),
    h("div", { class: "grade2" }, campo("Data", "g-data", { type: "date", value: base.data || hojeBr() }), campo("Horário", "g-hora", { type: "time", step: "300", value: base.hora || "09:00" })),
    h("div", { class: bloq ? "" : "grade2" }, h("div", { class: "campo" }, h("label", { for: "g-dur", text: "Duração" }), durSel),
      bloq ? null : campo("Valor combinado", "g-valor", { inputmode: "decimal", prefixo: "R$", value: base.valor_centavos ? reaisParaCampo(base.valor_centavos) : "", placeholder: "0,00" })),
    edit || bloq ? null : h("div", { class: "grade2" }, h("div", { class: "campo" }, h("label", { for: "g-rep", text: "Repetir" }), h("select", { id: "g-rep", class: "entrada" }, [["", "Não repetir"], ["semanal", "Toda semana"], ["quinzenal", "A cada 2 semanas"], ["mensal", "Todo mês"]].map(([v, t]) => h("option", { value: v, text: t })))),
      campo("Quantas vezes", "g-vezes", { inputmode: "numeric", value: 4, maxlength: 2 })),
    edit || bloq ? null : h("label", { class: "rc-sw", id: "g-cob-l", hidden: true }, h("input", { type: "checkbox", id: "g-cob" }), h("span", { text: "Criar também a cobrança de cada mês" })),
    maisBtn, mais);
  const ok = h("button", { class: "btn bloco", type: "submit", text: edit ? "Salvar alterações" : bloq ? "Bloquear horário" : "Marcar" });
  fm.append(...[conf, erro, ok]);
  const d = folha(edit ? "Editar compromisso" : bloq ? "Bloquear horário" : "Marcar serviço", fm);
  if (!bloq) { document.getElementById("g-obs").value = base.observacoes || ""; if (base.cliente_id) cli.value = base.cliente_id; }
  const enviarForm = async ignorar => {
    if (!val("g-tit").trim() && usarPick) throw new Error("Escolha o serviço na lista ou use “Serviço não cadastrado”.");
    const v = bloq || !val("g-valor").trim() ? 0 : paraCentavos(val("g-valor")); if (v == null) throw new Error("Valor: use um número como 150,00.");
    const corpo = { tipo: base.tipo || "servico", titulo: val("g-tit"), data: val("g-data"), hora: val("g-hora"), duracao_min: Number(val("g-dur")), ignorar_conflito: ignorar || undefined };
    if (!bloq) Object.assign(corpo, { cliente_id: val("g-cli") || undefined, cliente_nome: val("g-cli") ? undefined : base.cliente_nome, cliente_whatsapp: val("g-cli") ? undefined : base.cliente_whatsapp, orcamento_id: base.orcamento_id || undefined, local: val("g-loc"), observacoes: val("g-obs"), valor_centavos: v });
    const rep = !edit && !bloq && val("g-rep") ? val("g-rep") : "", vezes = Number(val("g-vezes"));
    if (rep) { if (!Number.isInteger(vezes) || vezes < 2 || vezes > 12) throw new Error("Quantas vezes: de 2 a 12."); corpo.repetir = { frequencia: rep, vezes }; }
    try { await api(edit ? "/agenda/" + base.id : "/agenda", edit ? "PUT" : "POST", corpo);
      if (rep === "mensal" && document.getElementById("g-cob")?.checked && v > 0) await api("/contas", "POST", { tipo: "receber", descricao: corpo.titulo, valor_centavos: v * vezes, parcelas: vezes, vencimento: corpo.data, cliente_id: corpo.cliente_id, categoria: "" }).catch(() => aviso("Os compromissos foram marcados, mas não consegui criar a cobrança. Crie em Financeiro › Contas.")); }
    catch (x) {
      if (!x.dados?.conflitos) throw x;
      const c = x.dados.conflitos[0];
      conf.replaceChildren(h("p", { text: `Atenção: já tem "${c.titulo}" às ${c.hora}${x.dados.conflitos.length > 1 ? " e mais " + (x.dados.conflitos.length - 1) : ""} nesse horário.` }), h("button", { class: "btn sec bloco", type: "button", text: "Salvar mesmo assim", onclick: ev => enviar(ev.currentTarget, erro, async () => { await enviarForm(true); }) })); conf.hidden = false; return;
    }
    d.close(); (recarregar || cx.fin?.recarregar)?.(); cx.estado.ag && (cx.estado.ag.dia = corpo.data, cx.estado.ag.vista = "dia"); cx.irPara("agenda"); aviso(edit ? "Compromisso salvo." : "Marcado na agenda.");
  };
  const mostraCob = () => { const l = document.getElementById("g-cob-l"); if (l) l.hidden = !(val("g-rep") === "mensal" && val("g-valor").trim()); };
  fm.addEventListener("input", mostraCob); fm.addEventListener("change", mostraCob);
  fm.addEventListener("submit", ev => { ev.preventDefault(); conf.hidden = true; enviar(ok, erro, () => enviarForm(false)); });
  (pick || document.getElementById("g-tit")).focus();
}
