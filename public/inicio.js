// Tela inicial: o dia do prestador num só lugar (resultado do mês, atalhos, o que pede atenção e a agenda de hoje).
import { formatarReais, valorHora, formatarPct } from "/dinheiro.js";

const svg = (tag, at = {}, ...f) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); e.append(...f.filter(Boolean)); return e; };
const somaMes = (m, n) => { const t = +m.slice(0, 4) * 12 + (+m.slice(5) - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };
const mesCurto = m => new Date(m + "-01T00:00:00Z").toLocaleDateString("pt-BR", { month: "short", timeZone: "UTC" }).replace(".", "");
const durTxt = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? " " + (m % 60) + " min" : ""}`;
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

export function montarInicio(cx, d) {
  const { h, ic, estado, eu } = cx, f = d.financeiro, o = d.orcamentos, p = eu.parametros;
  const horaAgora = new Date(Date.now() - 3 * 3600e3).getUTCHours(), saud = horaAgora < 12 ? "Bom dia" : horaAgora < 18 ? "Boa tarde" : "Boa noite";
  const dataTxt = new Date(d.hoje + "T00:00:00Z").toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const ir = (aba, ajuste) => () => { ajuste?.(); cx.irPara(aba); };

  // --- gráfico dos 6 meses (SVG; barras de entrada e saída, claras sobre o fundo do cartão) ---
  const meses = Array.from({ length: 6 }, (_, i) => somaMes(d.mes, i - 5)), W = 300, H = 84, gx = W / 6, bw = 14;
  const maxS = Math.max(1, ...f.serie.flatMap(x => [x.ent, x.sai]));
  const barras = meses.flatMap((m, i) => { const x = f.serie.find(s => s.mes === m) || { ent: 0, sai: 0 }, ex = i * gx + gx / 2, he = Math.round(x.ent / maxS * 56), hs = Math.round(x.sai / maxS * 56);
    return [svg("rect", { class: "ini-be", x: ex - bw - 1, y: 64 - he, width: bw, height: Math.max(he, x.ent ? 2 : 0), rx: 3 }), svg("rect", { class: "ini-bs", x: ex + 1, y: 64 - hs, width: bw, height: Math.max(hs, x.sai ? 2 : 0), rx: 3 }),
      Object.assign(svg("text", { class: "ini-eixo", x: ex, y: 80, "text-anchor": "middle" }), { textContent: mesCurto(m) })]; });
  const resumoGraf = meses.map(m => { const x = f.serie.find(s => s.mes === m) || { ent: 0, sai: 0 }; return `${mesCurto(m)}: entrou ${formatarReais(x.ent)}, saiu ${formatarReais(x.sai)}`; }).join(". ");
  const hero = h("section", { class: "card hero ini-hero" },
    h("small", { text: "SOBROU NESTE MÊS" }), h("strong", { class: f.resultado_centavos < 0 ? "negativo" : "", text: formatarReais(f.resultado_centavos) }),
    h("div", { class: "ini-linha" }, h("span", { text: "Entrou " + formatarReais(f.entradas_centavos) }), h("span", { text: "Saiu " + formatarReais(f.saidas_centavos) })),
    svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "ini-graf", role: "img", "aria-label": "Últimos 6 meses. " + resumoGraf }, ...barras),
    h("button", { class: "ini-saldo", type: "button", onclick: ir("financeiro", () => { estado.fin = { ...(estado.fin || {}), sub: "resumo" }; }) }, ic("coin"), h("span", { text: "Saldo em caixa" }), h("b", { text: formatarReais(f.saldo_centavos) })));

  // --- atalhos ---
  const atalho = (icone, rot, fn) => h("button", { class: "ini-atalho", type: "button", onclick: fn }, h("span", { class: "ini-bola" }, ic(icone)), h("span", { text: rot }));
  const atalhos = h("div", { class: "ini-atalhos", role: "group", "aria-label": "Atalhos" },
    atalho("doc", "Novo orçamento", () => cx.novoOrcamento()), atalho("cal", "Marcar serviço", () => cx.marcar(d.hoje)),
    atalho("mic", "Lançar falando", () => cx.falar()), atalho("coin", "Registrar entrada", () => cx.lancar("entrada")), atalho("calc", "Calculadora", ir("calculadora")));

  // --- em atendimento agora (qual compromisso está sendo atendido) ---
  const atend = d.atendimentos.length ? h("section", { class: "card ini-atend" }, h("h2", {}, h("span", { class: "ini-ponto", "aria-hidden": "true" }), "Em atendimento agora"),
    h("ul", { class: "ini-ag" }, d.atendimentos.map(a => h("li", {}, h("button", { type: "button", onclick: () => cx.verServico(a.id, () => cx.recarregarAba()) }, h("div", { class: "corpo" }, h("b", { text: a.titulo }),
      h("small", { text: [a.cliente_nome, a.codigo, a.custos ? `gasto até agora ${formatarReais(a.gasto_centavos)}` : null].filter(Boolean).join(" · ") })), h("span", { class: "ini-seta", "aria-hidden": "true", text: "›" })))))) : null;

  // --- atenção ---
  const linhas = [];
  const aviso = (cls, titulo, sub, fn) => linhas.push(h("button", { class: "ini-aviso " + cls, type: "button", onclick: fn }, h("i", { "aria-hidden": "true" }), h("div", { class: "corpo" }, h("b", { text: titulo }), h("span", { text: sub })), h("span", { class: "ini-seta", "aria-hidden": "true", text: "›" })));
  const irContas = (tipo, sit) => ir("financeiro", () => { estado.fin = { ...(estado.fin || {}), sub: "contas", tipoConta: tipo, sit }; });
  if (f.atrasadas_receber.qtd) aviso("vermelho", plural(f.atrasadas_receber.qtd, "conta a receber atrasada", "contas a receber atrasadas"), formatarReais(f.atrasadas_receber.total) + " esperando por você", irContas("receber", "atrasada"));
  if (f.atrasadas_pagar.qtd) aviso("vermelho", plural(f.atrasadas_pagar.qtd, "conta a pagar atrasada", "contas a pagar atrasadas"), formatarReais(f.atrasadas_pagar.total) + " para pagar", irContas("pagar", "atrasada"));
  if (d.pedidos_novos) aviso("laranja", plural(d.pedidos_novos, "pedido novo da sua página", "pedidos novos da sua página"), "Responda logo para não perder o cliente", ir("pagina", () => { estado.abaPagina = "pedidos"; }));
  if (o.aprovados_sem_cobranca.qtd) aviso("laranja", plural(o.aprovados_sem_cobranca.qtd, "orçamento aprovado sem cobrança", "orçamentos aprovados sem cobrança"), formatarReais(o.aprovados_sem_cobranca.total) + " ainda não viraram contas a receber", ir("orcamentos", () => { estado.filtroOrc = "aprovado"; }));
  if (o.aguardando.qtd) aviso("azul", plural(o.aguardando.qtd, "orçamento aguardando resposta", "orçamentos aguardando resposta"), formatarReais(o.aguardando.total) + (o.vencendo_3_dias ? ` · ${o.vencendo_3_dias} vence${o.vencendo_3_dias > 1 ? "m" : ""} em até 3 dias` : ""), ir("orcamentos", () => { estado.filtroOrc = "enviado"; }));
  const atencao = h("section", { class: "card ini-atencao" }, h("h2", { text: "Pede sua atenção" }),
    linhas.length ? h("div", { class: "ini-avisos" }, linhas) : h("p", { class: "ini-tudo" }, ic("check"), h("span", { text: "Tudo em dia. Nada pendente por enquanto." })));

  // --- agenda de hoje ---
  const ag = d.agenda.hoje, agora = new Date(Date.now() - 3 * 3600e3).toISOString().slice(11, 16), prox = ag.find(e => e.hora >= agora);
  const agenda = h("section", { class: "card ini-agenda" },
    h("div", { class: "linha-sp" }, h("h2", { text: "Hoje na agenda" }), h("button", { class: "btn link", type: "button", text: "Abrir agenda", onclick: ir("agenda", () => { estado.ag = { ...(estado.ag || {}), vista: "dia", dia: d.hoje }; }) })),
    ag.length ? h("ul", { class: "ini-ag" }, ag.slice(0, 4).map(e => h("li", { class: (e.sv_status === "andamento" ? "atendendo " : "") + (e === prox ? "prox" : e.hora < agora ? "passou" : "") },
      h("button", { type: "button", onclick: ir("agenda", () => { estado.ag = { ...(estado.ag || {}), vista: "dia", dia: d.hoje }; }) }, h("b", { text: e.hora }),
        h("div", { class: "corpo" }, h("span", { text: e.titulo }), h("small", { text: [e.sv_status === "andamento" ? "Em atendimento" : null, e.tipo === "bloqueio" ? "Bloqueado" : e.cliente_nome, durTxt(e.duracao_min)].filter(Boolean).join(" · ") })))))) :
      h("p", { class: "muted", text: "Dia livre. Que tal marcar um serviço?" }),
    ag.length > 4 ? h("p", { class: "muted", text: `e mais ${ag.length - 4} hoje` }) : null,
    d.agenda.amanha ? h("p", { class: "muted ini-amanha", text: `Amanhã: ${plural(d.agenda.amanha, "serviço", "serviços")}` }) : null,
    !ag.length ? h("button", { class: "btn sec bloco", type: "button", onclick: () => cx.marcar(d.hoje) }, ic("plus"), "Marcar serviço") : null);

  // --- números rápidos ---
  const meiSlot = h("div");
  if (eu.recebimento?.mei_ativo) import("/recebimento.js").then(m => m.blocoMei(cx)).then(e => e && meiSlot.append(e)).catch(() => {});
  const rapidos = h("div", { class: "grade2" },
    h("button", { class: "card mini-card ini-stat", type: "button", onclick: irContas("receber", "aberta") }, h("span", { class: "rotulo-peq", text: "A receber em 7 dias" }), h("b", { text: formatarReais(f.a_receber_7_dias.total) }), h("small", { class: "muted", text: plural(f.a_receber_7_dias.qtd, "conta", "contas") })),
    h("button", { class: "card mini-card ini-stat", type: "button", "aria-label": "Recalcular o valor da minha hora", onclick: () => cx.descobrirHora() }, h("span", { class: "rotulo-peq", text: "Sua hora vale" }), h("b", { text: formatarReais(valorHora(p.ganho_mensal_centavos, p.horas_mes)) }), h("small", { class: "muted", text: `margem ${formatarPct(p.margem_bp)}` })));

  // --- primeiros passos (some quando tudo estiver feito) ---
  const nc = estado.clientes?.length, ns = estado.catalogo?.length;
  const passos = [["Acertar seus números", p.ganho_mensal_centavos > 0, () => cx.irPara("ajustes")], ["Cadastrar seu primeiro cliente", nc > 0, () => cx.irPara("clientes")], ["Cadastrar um serviço de tabela", ns > 0, () => cx.irPara("servicos")], ["Publicar sua página", !!eu.negocio.pagina_publicada, () => cx.irPara("pagina")]];
  const faltam = passos.filter(x => !x[1]);
  const primeiros = faltam.length && nc !== undefined ? h("section", { class: "card" }, h("h2", { text: "Primeiros passos" }),
    h("ul", { class: "passos" }, passos.map(([t, feito, fn]) => h("li", { class: feito ? "ok" : "" }, ic(feito ? "check" : "clock"), fn && !feito ? h("button", { class: "linkbtn", type: "button", onclick: fn }, t) : h("span", { text: t }))))) : null;
  const dias = Math.max(0, Math.ceil((new Date(eu.negocio.fim_teste) - Date.now()) / 86400000));
  return [h("div", { class: "ini-saud" }, h("h2", { text: saud }), h("p", { class: "muted", text: dataTxt[0].toUpperCase() + dataTxt.slice(1) })),
    hero, atalhos, atend, atencao, agenda, rapidos, meiSlot, primeiros,
    h("p", { class: "selo aviso", text: dias ? `Teste grátis: ${dias} ${dias === 1 ? "dia restante" : "dias restantes"}` : "Seu teste grátis terminou" })].filter(Boolean);
}
