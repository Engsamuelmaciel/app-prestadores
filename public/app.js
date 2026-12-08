import { paraCentavos, paraBp, valorHora, formatarReais, formatarPct, reaisParaCampo } from "/dinheiro.js";

const NOME_APP = "App do Prestador";   // provisório: o nome definitivo ainda não foi escolhido
const raiz = document.getElementById("app");
const estado = { eu: null, aba: "inicio", clientes: null, catalogo: null, q: "" };
let csrf = "";

// ---------- utilidades ----------
function h(tag, props = {}, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "text") el.textContent = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...filhos.flat().filter(f => f != null && f !== false));
  return el;
}
const ic = n => h("span", { class: "ic ic-" + n, "aria-hidden": "true" });

async function api(caminho, metodo = "GET", corpo) {
  let r;
  try {
    r = await fetch("/api" + caminho, { method: metodo, credentials: "same-origin",
      headers: { ...(corpo !== undefined && { "content-type": "application/json" }), ...(csrf && { "x-csrf": csrf }) },
      body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  } catch { throw new Error("Sem internet. Confira a conexão e tente de novo."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && estado.eu) { estado.eu = null; csrf = ""; desenhar(); }
    throw Object.assign(new Error(d.erro || "Algo deu errado. Tente de novo."), { dados: d, status: r.status });
  }
  return d;
}

let toastTimer;
function aviso(msg, desfazer) {
  document.querySelector(".toast")?.remove();
  const t = h("div", { class: "toast", role: "status" }, h("span", { text: msg }));
  if (desfazer) t.append(h("button", { type: "button", text: "Desfazer", onclick: () => { t.remove(); desfazer(); } }));
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), desfazer ? 7000 : 3500);
}

function campo(rotulo, id, props = {}, dica) {
  const { tipo = "input", prefixo, ...resto } = props;
  const el = h(tipo === "textarea" ? "textarea" : "input", { id, class: "entrada", autocomplete: "off", ...resto });
  return h("div", { class: "campo" }, h("label", { for: id, text: rotulo }),
    prefixo ? h("div", { class: "prefixo" }, h("span", { text: prefixo }), el) : el,
    dica ? h("span", { class: "dica", text: dica }) : null);
}
const val = id => document.getElementById(id).value;
const iniciais = n => n.trim().split(/\s+/).slice(0, 2).map(p => p[0]).join("").toUpperCase();
const corAvatar = n => "av" + ([...n].reduce((a, c) => a + c.charCodeAt(0), 0) % 6);
const foneBonito = d => !d ? "" : d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
const duracao = m => !m ? "" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? " " + (m % 60) + " min" : ""}`;

// Executa uma ação de botão: desativa, mostra erro no lugar certo, nunca deixa o botão preso.
async function enviar(botao, areaErro, acao) {
  const txt = botao.textContent;
  botao.disabled = true; botao.textContent = "Aguarde…"; areaErro.hidden = true;
  try { await acao(); }
  catch (e) { areaErro.textContent = e.message; areaErro.hidden = false; }
  finally { botao.disabled = false; botao.textContent = txt; }
}
const areaErro = () => h("div", { class: "erro", role: "alert", hidden: true });

function folha(titulo, corpo) {
  const d = h("dialog", { "aria-label": titulo });
  d.append(h("div", { class: "folha" },
    h("header", {}, h("h2", { text: titulo }), h("button", { class: "btn sec mini", type: "button", "aria-label": "Fechar", onclick: () => d.close() }, ic("x"))), corpo));
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", e => { if (e.target === d) d.close(); });
  document.body.append(d); d.showModal();
  return d;
}

// ---------- entrada ----------
function telaAuth(modo = "entrar", token) {
  const erro = areaErro();
  const titulos = { entrar: ["Bem-vindo de volta", "Entre para ver seus clientes e serviços."], criar: ["Crie sua conta", "7 dias de teste grátis. Sem cartão."],
    recuperar: ["Recuperar senha", "Informe seu e-mail e enviaremos o link."], redefinir: ["Nova senha", "Escolha uma senha com pelo menos 10 caracteres."] };
  const f = h("form", { class: "form", novalidate: true });
  if (modo === "criar") f.append(campo("Nome do seu negócio", "f-nome", { maxlength: 80, autocomplete: "organization", placeholder: "Ex.: Ana Elétrica" }));
  if (modo !== "redefinir") f.append(campo("E-mail", "f-email", { type: "email", inputmode: "email", autocomplete: "email", autocapitalize: "none" }));
  if (modo !== "recuperar") f.append(campo(modo === "redefinir" ? "Nova senha" : "Senha", "f-senha", { type: "password", autocomplete: modo === "entrar" ? "current-password" : "new-password" }, modo === "entrar" ? null : "Mínimo de 10 caracteres."));
  const ok = h("button", { class: "btn bloco", type: "submit", text: { entrar: "Entrar", criar: "Criar conta grátis", recuperar: "Enviar link", redefinir: "Salvar nova senha" }[modo] });
  const ir = (m, t) => h("button", { class: "btn link", type: "button", text: t, onclick: () => telaAuth(m) });
  f.append(erro, ok);
  f.addEventListener("submit", ev => {
    ev.preventDefault();
    enviar(ok, erro, async () => {
      if (modo === "recuperar") { const r = await api("/recuperar", "POST", { email: val("f-email") }); f.replaceWith(h("p", { class: "selo", text: r.mensagem })); return; }
      if (modo === "redefinir") { await api("/redefinir", "POST", { token, senha: val("f-senha") }); aviso("Senha alterada. Entre com a nova senha."); return telaAuth("entrar"); }
      const corpo = { email: val("f-email"), senha: val("f-senha"), ...(modo === "criar" && { nome_negocio: val("f-nome") }) };
      csrf = (await api(modo === "criar" ? "/cadastro" : "/entrar", "POST", corpo)).csrf;
      await carregar();
    });
  });
  raiz.replaceChildren(h("div", { class: "auth" }, h("div", { class: "card" },
    h("div", { class: "marca", "aria-hidden": "true", text: "P" }), h("div", {}, h("h1", { text: titulos[modo][0] }), h("p", { text: titulos[modo][1] })), f,
    h("div", { class: "acoes" },
      modo === "entrar" ? [ir("criar", "Ainda não tenho conta"), ir("recuperar", "Esqueci minha senha")] : modo === "redefinir" ? null : ir("entrar", "Voltar para entrar")))));
  document.getElementById(modo === "criar" ? "f-nome" : modo === "redefinir" ? "f-senha" : "f-email")?.focus({ preventScroll: true });
}

// ---------- parâmetros (primeira vez e ajustes) ----------
function formParametros(p, aoSalvar, rotuloBotao) {
  const erro = areaErro();
  const novo = !p.configurado;
  const f = h("form", { class: "form", novalidate: true },
    campo("Quanto você quer ganhar por mês?", "p-ganho", { inputmode: "decimal", prefixo: "R$", value: p.ganho_mensal_centavos ? reaisParaCampo(p.ganho_mensal_centavos) : "", placeholder: "5.000,00" }, "O que você quer ganhar mais seus custos fixos. Não sabe? Use o botão abaixo."),
    campo("Quantas horas por mês você trabalha de verdade?", "p-horas", { inputmode: "numeric", value: p.horas_mes || (novo ? 120 : ""), placeholder: "120" }, "Só as horas que você cobra, sem contar deslocamento e folgas."),
    h("div", { class: "grade2" },
      campo("Imposto (%)", "p-imposto", { inputmode: "decimal", value: novo ? "0" : String(p.imposto_bp / 100).replace(".", ",") }, "Se não paga, deixe 0."),
      campo("Margem (%)", "p-margem", { inputmode: "decimal", value: novo ? "20" : String(p.margem_bp / 100).replace(".", ",") }, "Lucro que você quer. Sugestão: 20.")));
  const previa = h("div", { class: "previa", "aria-live": "polite" });
  const ok = h("button", { class: "btn bloco", type: "submit", text: rotuloBotao });
  const atualizar = () => {
    const g = paraCentavos(f.querySelector("#p-ganho").value), hs = Number(f.querySelector("#p-horas").value);
    previa.replaceChildren(h("span", { class: "rotulo-peq", text: "Sua hora de trabalho vale" }),
      h("strong", { text: g && hs > 0 ? formatarReais(valorHora(g, hs)) : "R$ —" }));
  };
  f.addEventListener("input", atualizar);
  f.addEventListener("submit", ev => {
    ev.preventDefault();
    enviar(ok, erro, async () => {
      const g = paraCentavos(val("p-ganho")), imp = paraBp(val("p-imposto")), mar = paraBp(val("p-margem")), hs = Number(val("p-horas"));
      if (!g) throw new Error("Informe quanto quer ganhar por mês, por exemplo 5.000,00.");
      if (!Number.isInteger(hs) || hs < 1 || hs > 744) throw new Error("Informe as horas por mês (de 1 a 744).");
      if (imp == null || mar == null) throw new Error("Imposto e margem: use números como 6 ou 12,5.");
      if (imp + mar >= 10000) throw new Error("Imposto e margem somados precisam ficar abaixo de 100 %.");
      await api("/parametros", "PUT", { ganho_mensal_centavos: g, horas_mes: hs, imposto_bp: imp, margem_bp: mar });
      await carregar(); aoSalvar?.();
    });
  });
  f.append(previa, h("button", { class: "btn sec bloco", type: "button", text: "Não sei: descobrir o valor da minha hora", onclick: () => ctxOrc().descobrirHora(async r => { await carregar(); aviso(`Sua hora agora vale ${formatarReais(r.valorHoraC)}.`); }) }), erro, ok); atualizar();
  return f;
}
function telaPrimeiraVez() {
  raiz.replaceChildren(h("div", { class: "auth" }, h("div", { class: "card" },
    h("div", { class: "marca", "aria-hidden": "true", text: "P" }),
    h("div", {}, h("h1", { text: "Vamos acertar seus números" }), h("p", { text: "São 4 respostas. Com elas o app calcula quanto vale a sua hora." })),
    formParametros(estado.eu.parametros, null, "Começar a usar"),
    h("p", { class: "muted", text: "Só a calculadora de preço usa esses números. Agenda, orçamentos e financeiro funcionam sem eles." }),
    h("button", { class: "btn sec bloco", type: "button", text: "Pular por agora", onclick: async ev => { ev.target.disabled = true; try { await api("/parametros", "PUT", { ganho_mensal_centavos: 0, horas_mes: 120, imposto_bp: 0, margem_bp: 2000 }); await carregar(); desenhar(); } catch (e) { ev.target.disabled = false; aviso(e.message); } } }))));
}

// ---------- casca ----------
const ABAS = [["inicio", "Início", "home"], ["agenda", "Agenda", "cal"], ["orcamentos", "Orçamentos", "doc"], ["financeiro", "Financeiro", "coin"], ["mais", "Mais", "sliders"]];
const PAI = { recebimento: "mais", calculadora: "orcamentos", trabalhos: "mais", lucro: "mais", servicos: "mais", ajustes: "mais", pagina: "mais", clientes: "mais" };
function casca(titulo, conteudo, fab, larga, voltar) {
  raiz.replaceChildren(...[
    h("header", { class: "topo" }, voltar ? h("button", { class: "btn sec mini", type: "button", "aria-label": "Voltar", onclick: () => { estado.aba = voltar; desenhar(); window.scrollTo(0, 0); } }, ic("voltar")) : h("div", { class: "marca", "aria-hidden": "true", text: "P" }), h("h1", { text: titulo })),
    h("main", { id: "principal", class: larga ? "larga" : null }, conteudo),
    fab ? h("button", { class: "btn fab", type: "button", onclick: fab[1] }, ic("plus"), fab[0]) : null,
    h("nav", { class: "nav", "aria-label": "Menu principal" }, ABAS.map(([id, nome, icone]) =>
      h("button", { type: "button", "data-aba": id, "aria-current": (PAI[estado.aba] || estado.aba) === id ? "page" : null, onclick: () => { estado.aba = id; desenhar(); window.scrollTo(0, 0); } }, ic(icone), nome, id === "mais" && estado.eu.pedidos_novos ? h("span", { class: "selo-n", text: String(estado.eu.pedidos_novos) }) : null)))
  ].filter(Boolean));
}
const esqueleto = () => [h("div", { class: "esq" }), h("div", { class: "esq" }), h("div", { class: "esq" })];

function desenhar() {
  if (!estado.eu) return telaAuth();
  if (!estado.eu.parametros.configurado) return telaPrimeiraVez();
  ({ recebimento: telaRecebimento, inicio: telaInicio, orcamentos: telaOrcamentos, calculadora: telaCalculadora, agenda: telaAgenda, financeiro: telaFinanceiro, clientes: telaClientes, servicos: telaServicos, trabalhos: telaTrabalhos, lucro: telaLucro, pagina: telaPagina, mais: telaMais, ajustes: telaAjustes })[estado.aba]();
}

let modIni;
async function telaInicio() {
  const { negocio } = estado.eu;
  casca(negocio.nome, [h("div", { class: "esq" }), h("div", { class: "esq" }), h("div", { class: "esq" })]);
  try {
    const [m, d] = await Promise.all([(modIni ||= import("/inicio.js")), api("/inicio")]);
    if (estado.aba === "inicio") casca(negocio.nome, m.montarInicio(ctxOrc(), d));
  } catch (e) { if (estado.aba === "inicio") casca(negocio.nome, [h("div", { class: "erro", text: e.message }), h("button", { class: "btn sec", type: "button", text: "Tentar de novo", onclick: telaInicio })]); }
}

// ---------- clientes ----------
async function carregarClientes() {
  try { estado.clientes = (await api("/clientes?q=" + encodeURIComponent(estado.q))).itens; }
  catch (e) { estado.clientes = null; estado.erroLista = e.message; }
}
async function telaClientes() {
  const lista = h("div", { class: "lista", id: "lista-clientes" }, estado.clientes ? null : esqueleto());
  const busca = h("div", { class: "busca" }, ic("search"), h("input", { class: "entrada", type: "search", id: "q", "aria-label": "Buscar cliente", placeholder: "Buscar por nome ou WhatsApp", value: estado.q, autocomplete: "off" }));
  casca("Clientes", [busca, lista], ["Novo cliente", () => formCliente()], false, "mais");
  let t; const q = document.getElementById("q");
  q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(async () => { estado.q = q.value.trim(); await carregarClientes(); preencherClientes(); }, 250); });
  if (!estado.clientes) { await carregarClientes(); }
  if (estado.aba === "clientes") preencherClientes();
}
function preencherClientes() {
  const l = document.getElementById("lista-clientes"); if (!l) return;
  if (!estado.clientes) return l.replaceChildren(h("div", { class: "erro", text: estado.erroLista }), h("button", { class: "btn sec", type: "button", text: "Tentar de novo", onclick: telaClientes }));
  if (!estado.clientes.length) return l.replaceChildren(h("div", { class: "vazio card" }, ic("users"), h("h2", { text: estado.q ? "Nenhum cliente encontrado" : "Nenhum cliente ainda" }),
    h("p", { text: estado.q ? "Confira o nome ou o número digitado." : "Cadastre quem você atende para criar orçamentos em poucos toques." }),
    estado.q ? null : h("button", { class: "btn", type: "button", onclick: () => formCliente() }, ic("plus"), "Cadastrar cliente")));
  l.replaceChildren(...estado.clientes.map(c => h("div", { class: "card item" },
    h("div", { class: "avatar " + corAvatar(c.nome), "aria-hidden": "true", text: iniciais(c.nome) }),
    h("button", { class: "corpo", type: "button", onclick: () => ctxOrc().verCliente(c.id), "aria-label": "Abrir ficha de " + c.nome }, h("b", { text: c.nome }), h("div", { class: "sub", text: foneBonito(c.whatsapp) || c.endereco || "Sem telefone" })),
    c.whatsapp ? h("a", { class: "btn mini", href: "https://wa.me/55" + c.whatsapp, target: "_blank", rel: "noopener noreferrer", "aria-label": "Abrir WhatsApp de " + c.nome }, ic("chat")) : null)));
}
function formCliente(c) {
  const erro = areaErro();
  const f = h("form", { class: "form", novalidate: true },
    campo("Nome", "c-nome", { value: c?.nome ?? "", maxlength: 80, autocomplete: "off" }),
    campo("WhatsApp", "c-wa", { type: "tel", inputmode: "tel", value: foneBonito(c?.whatsapp ?? ""), placeholder: "(11) 91234-5678" }),
    campo("Endereço (opcional)", "c-end", { value: c?.endereco ?? "", maxlength: 160 }),
    campo("Observações (opcional)", "c-obs", { tipo: "textarea", maxlength: 500 }));
  const ok = h("button", { class: "btn bloco", type: "submit", text: c ? "Salvar" : "Cadastrar cliente" });
  f.append(erro, ok);
  const d = folha(c ? "Editar cliente" : "Novo cliente", f);
  document.getElementById("c-obs").value = c?.observacoes ?? "";
  const corpo = () => ({ nome: val("c-nome"), whatsapp: val("c-wa"), endereco: val("c-end"), observacoes: val("c-obs") });
  f.addEventListener("submit", ev => { ev.preventDefault(); enviar(ok, erro, async () => {
    await api(c ? "/clientes/" + c.id : "/clientes", c ? "PUT" : "POST", corpo()); d.close();
    await carregarClientes(); if (estado.aba === "clientes") preencherClientes(); aviso(c ? "Cliente salvo." : "Cliente cadastrado.");
  }); });
  if (c) f.append(h("button", { class: "btn perigo bloco", type: "button", text: "Arquivar cliente", onclick: async () => {
    try { await api("/clientes/" + c.id, "PUT", { ...corpo(), ativo: false }); d.close(); await carregarClientes(); preencherClientes();
      aviso("Cliente arquivado.", async () => { await api("/clientes/" + c.id, "PUT", { ...corpo(), ativo: true }); await carregarClientes(); preencherClientes(); });
    } catch (e) { erro.textContent = e.message; erro.hidden = false; } } }));
  document.getElementById("c-nome").focus();
}

// ---------- serviços de tabela ----------
async function carregarCatalogo() { try { estado.catalogo = (await api("/catalogo")).itens; } catch (e) { estado.catalogo = null; estado.erroCat = e.message; } }
async function telaServicos() {
  const lista = h("div", { class: "lista", id: "lista-servicos" }, estado.catalogo ? null : esqueleto());
  casca("Serviços", [h("p", { class: "muted", text: "Serviços de preço fixo que você repete: corte, diária, instalação padrão." }), lista], ["Novo serviço", () => formServico()], false, "mais");
  if (!estado.catalogo) await carregarCatalogo();
  if (estado.aba === "servicos") preencherServicos();
}
function preencherServicos() {
  const l = document.getElementById("lista-servicos"); if (!l) return;
  if (!estado.catalogo) return l.replaceChildren(h("div", { class: "erro", text: estado.erroCat }), h("button", { class: "btn sec", type: "button", text: "Tentar de novo", onclick: telaServicos }));
  if (!estado.catalogo.length) return l.replaceChildren(h("div", { class: "vazio card" }, ic("work"), h("h2", { text: "Seu catálogo está vazio" }),
    h("p", { text: "Cadastre os serviços que você vende sempre pelo mesmo preço." }), h("button", { class: "btn", type: "button", onclick: () => formServico() }, ic("plus"), "Cadastrar serviço")));
  l.replaceChildren(...estado.catalogo.map(s => h("button", { class: "card item", type: "button", onclick: () => formServico(s) },
    h("div", { class: "corpo" }, h("b", { text: s.nome }), h("div", { class: "sub", text: [s.categoria, duracao(s.duracao_min)].filter(Boolean).join(" · ") || "Sem categoria" })),
    h("div", { class: "preco", text: formatarReais(s.preco_centavos) }))));
}
function formServico(s) {
  const erro = areaErro();
  const f = h("form", { class: "form", novalidate: true },
    campo("Nome do serviço", "s-nome", { value: s?.nome ?? "", maxlength: 80 }),
    h("div", { class: "grade2" },
      campo("Preço", "s-preco", { inputmode: "decimal", prefixo: "R$", value: s ? reaisParaCampo(s.preco_centavos) : "", placeholder: "80,00" }),
      campo("Custo estimado", "s-custo", { inputmode: "decimal", prefixo: "R$", value: s ? reaisParaCampo(s.custo_estimado_centavos) : "", placeholder: "0,00" })),
    h("div", { class: "grade2" },
      campo("Duração (minutos)", "s-dur", { inputmode: "numeric", value: s?.duracao_min || "", placeholder: "60" }),
      campo("Categoria", "s-cat", { value: s?.categoria ?? "", maxlength: 40, placeholder: "Ex.: Elétrica" })));
  const ok = h("button", { class: "btn bloco", type: "submit", text: s ? "Salvar" : "Cadastrar serviço" });
  f.append(erro, ok);
  const d = folha(s ? "Editar serviço" : "Novo serviço", f);
  const corpo = () => {
    const preco = paraCentavos(val("s-preco")), custo = val("s-custo").trim() ? paraCentavos(val("s-custo")) : 0, dur = val("s-dur").trim() ? Number(val("s-dur")) : 0;
    if (preco == null) throw new Error("Informe o preço, por exemplo 80,00.");
    if (custo == null) throw new Error("Custo estimado: use um valor como 15,00.");
    if (!Number.isInteger(dur) || dur < 0 || dur > 1440) throw new Error("Duração: informe os minutos (até 1440).");
    return { nome: val("s-nome"), preco_centavos: preco, custo_estimado_centavos: custo, duracao_min: dur, categoria: val("s-cat") };
  };
  f.addEventListener("submit", ev => { ev.preventDefault(); enviar(ok, erro, async () => {
    await api(s ? "/catalogo/" + s.id : "/catalogo", s ? "PUT" : "POST", corpo()); d.close();
    await carregarCatalogo(); if (estado.aba === "servicos") preencherServicos(); aviso(s ? "Serviço salvo." : "Serviço cadastrado.");
  }); });
  if (s) f.append(h("button", { class: "btn perigo bloco", type: "button", text: "Arquivar serviço", onclick: async () => {
    try { const c = corpo(); await api("/catalogo/" + s.id, "PUT", { ...c, ativo: false }); d.close(); await carregarCatalogo(); preencherServicos();
      aviso("Serviço arquivado.", async () => { await api("/catalogo/" + s.id, "PUT", { ...c, ativo: true }); await carregarCatalogo(); preencherServicos(); });
    } catch (e) { erro.textContent = e.message; erro.hidden = false; } } }));
  document.getElementById("s-nome").focus();
}

async function enviarImagem(blob) {
  let r;
  try { r = await fetch("/api/imagens", { method: "POST", credentials: "same-origin", headers: { "content-type": blob.type, "x-csrf": csrf }, body: blob }); }
  catch { throw new Error("Sem internet. Confira a conexão e tente de novo."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.erro || "Não consegui enviar a foto.");
  return d;
}
// ---------- página pública (editor carregado só aqui) ----------
async function telaPagina() {
  casca("Minha página", esqueleto(), null, true, "mais");
  try {
    const { montarPagina } = await import("/editor.js");
    const no = await montarPagina({ h, ic, api, aviso, folha, negocio: estado.eu.negocio, catalogo: () => estado.catalogo || [], formatarReais,
      enviarImagem, pedidosNovos: estado.eu.pedidos_novos || 0, abaInicial: estado.abaPagina,
      setPedidosNovos: n => { estado.eu.pedidos_novos = n; document.querySelector(".nav .selo-n")?.remove(); if (n) document.querySelector('.nav button[data-aba="mais"]')?.append(h("span", { class: "selo-n", text: String(n) })); },
      recarregarClientes: () => carregarClientes(),
      criarOrcamento: async pedidoId => { const r = await api("/orcamentos", "POST", { pedido_id: pedidoId }); estado.aba = "orcamentos"; desenhar(); const m = await carregarOrc(); m.abrirDetalhe(ctxOrc(), r.id); } });
    estado.abaPagina = null;
    if (estado.aba === "pagina") casca("Minha página", no, null, true, "mais");
  } catch (e) { if (estado.aba === "pagina") casca("Minha página", h("div", { class: "erro", text: e.message }), null, true, "mais"); }
}

// ---------- orçamentos e calculadora (módulo carregado só aqui) ----------
let modOrc;
const carregarOrc = () => (modOrc ||= import("/orcamentos.js"));
function ctxOrc() {
  const cx = { h, ic, api, aviso, folha, campo, val, enviar, eu: estado.eu, estado, recarregarAba: () => desenhar(), irPara: a => { estado.aba = a; desenhar(); window.scrollTo(0, 0); } };
  cx.fin = { recarregar: () => desenhar() };
  cx.abrirForm = (base, rec) => carregarOrc().then(m => m.formOrcamento(cx, base, rec));
  cx.novoOrcamento = base => cx.abrirForm(base);
  cx.marcar = dia => carregarAg().then(m => m.formEvento(cx, { tipo: "servico", data: dia }));
  cx.lancar = (tipo, pre) => carregarFin().then(m => m.formLancamento(cx, tipo, pre));
  cx.custoNoServico = (id, pre) => carregarSrv().then(m => m.custoNoServico(cx, id, pre));
  cx.descobrirHora = depois => import("/hora.js").then(m => m.descobrirHora(cx, depois || (async r => { await carregar(); aviso(`Sua hora agora vale ${formatarReais(r.valorHoraC)}.`); })));
  cx.horaDoServico = (pre, depois) => import("/hora.js").then(m => m.horaDoServicoForm(cx, pre, depois || (async r => { await carregar(); aviso(`Sua hora agora vale ${formatarReais(r.valorHoraC)}.`); })));
  cx.textoPix = v => estado.eu.recebimento?.pix_chave ? import("/recebimento.js").then(m => m.textoPix(cx, v)) : Promise.resolve("");
  cx.enviarFoto = async (caminho, blob) => {
    let r; try { r = await fetch(caminho, { method: "POST", credentials: "same-origin", headers: { "content-type": blob.type, "x-csrf": csrf }, body: blob }); } catch { throw new Error("Sem internet. Confira a conexão e tente de novo."); }
    const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.erro || "Não consegui enviar a foto."); return d; };
  cx.falar = () => import("/voz.js").then(m => m.lancarFalando(cx));
  cx.agendar = base => carregarAg().then(m => m.formEvento(cx, { tipo: "servico", ...base }));
  cx.cobrar = (o, depois) => carregarFin().then(m => m.cobrarOrcamento(cx, o, depois));
  cx.novoServico = (base, rec) => carregarSrv().then(async m => { if (!estado.clientes) await carregarClientes(); if (!estado.catalogo) await carregarCatalogo(); m.formServico(cx, base, rec); });
  cx.atender = (ev, rec) => carregarSrv().then(async m => { if (!estado.clientes) await carregarClientes(); return m.atender(cx, ev, rec); });
  cx.avatar = nome => h("div", { class: "avatar " + corAvatar(nome), "aria-hidden": "true", text: iniciais(nome) });
  cx.fone = foneBonito; cx.editarCliente = formCliente;
  cx.verOrcamento = id => carregarOrc().then(m => m.abrirDetalhe(cx, id));
  cx.verCliente = id => carregarSrv().then(m => m.ficha(cx, id));
  cx.verServico = (id, rec) => carregarSrv().then(m => m.detalhe(cx, id, rec));
  cx.verCobrancas = () => { estado.fin = { ...(estado.fin || {}), sub: "contas", tipoConta: "receber", sit: "aberta" }; cx.irPara("financeiro"); };
  cx.depoisDeSalvar = id => { if (["calculadora", "inicio"].includes(estado.aba)) { estado.aba = "orcamentos"; desenhar(); } };
  return cx;
}
async function telaOrcamentos() {
  casca("Orçamentos", esqueleto(), ["Novo orçamento", () => ctxOrc().novoOrcamento()]);
  try {
    const m = await carregarOrc(), cx = ctxOrc();
    const no = await m.montarOrcamentos(cx);
    if (estado.aba === "orcamentos") casca("Orçamentos", no, ["Novo orçamento", () => cx.novoOrcamento()]);
    cx.abrirDetalhe = m.abrirDetalhe;
  } catch (e) { if (estado.aba === "orcamentos") casca("Orçamentos", h("div", { class: "erro", text: e.message })); }
}
let modAg;
const carregarAg = () => (modAg ||= import("/agenda.js"));
async function telaAgenda() {
  const novo = () => carregarAg().then(m => m.acoesNovoEvento(ctxOrc(), estado.ag?.dia || hojeLocal()));
  casca("Agenda", esqueleto(), ["Novo", novo]);
  try { const m = await carregarAg(), no = await m.montarAgenda(ctxOrc()); if (estado.aba === "agenda") casca("Agenda", no, ["Novo", novo]); }
  catch (e) { if (estado.aba === "agenda") casca("Agenda", h("div", { class: "erro", text: e.message })); }
}
const hojeLocal = (d = 0) => new Date(Date.now() - 3 * 3600e3 + d * 86400e3).toISOString().slice(0, 10);
let modFin;
const carregarFin = () => (modFin ||= import("/financeiro.js"));
async function telaFinanceiro() {
  const novo = () => carregarFin().then(m => m.acoesNovo(ctxOrc()));
  casca("Financeiro", esqueleto(), ["Novo", novo]);
  try { const m = await carregarFin(), no = await m.montarFinanceiro(ctxOrc()); if (estado.aba === "financeiro") casca("Financeiro", no, ["Novo", novo]); }
  catch (e) { if (estado.aba === "financeiro") casca("Financeiro", h("div", { class: "erro", text: e.message })); }
}
let modSrv;
const carregarSrv = () => (modSrv ||= import("/servicos.js"));
async function telaTrabalhos() {
  const cx = ctxOrc(), novo = () => cx.novoServico();
  casca("Meus serviços", esqueleto(), ["Novo serviço", novo], false, "mais");
  try { if (!estado.clientes) await carregarClientes(); const m = await carregarSrv(), no = await m.montarServicos(cx); if (estado.aba === "trabalhos") casca("Meus serviços", no, ["Novo serviço", novo], false, "mais"); }
  catch (e) { if (estado.aba === "trabalhos") casca("Meus serviços", h("div", { class: "erro", text: e.message }), null, false, "mais"); }
}
async function telaLucro() {
  casca("Lucro", esqueleto(), null, false, "mais");
  try { const m = await carregarSrv(), no = await m.montarLucro(ctxOrc()); if (estado.aba === "lucro") casca("Lucro", no, null, false, "mais"); }
  catch (e) { if (estado.aba === "lucro") casca("Lucro", h("div", { class: "erro", text: e.message }), null, false, "mais"); }
}
async function telaCalculadora() {
  casca("Calculadora de preço", esqueleto(), null, false, "orcamentos");
  try { const m = await carregarOrc(); if (estado.aba === "calculadora") casca("Calculadora de preço", m.montarCalculadora(ctxOrc()), null, false, "orcamentos"); }
  catch (e) { if (estado.aba === "calculadora") casca("Calculadora de preço", h("div", { class: "erro", text: e.message }), null, false, "orcamentos"); }
}
function telaMais() {
  const linha = (icone, t, sub, aba) => h("button", { class: "card item", type: "button", onclick: () => { estado.aba = aba; desenhar(); window.scrollTo(0, 0); } }, ic(icone), h("div", { class: "corpo" }, h("b", { text: t }), h("div", { class: "sub", text: sub })));
  casca("Mais", [linha("users", "Clientes", "Quem você atende", "clientes"), linha("globe", "Minha página", estado.eu.pedidos_novos ? `${estado.eu.pedidos_novos} pedido(s) novo(s)` : "Seu site de serviços e pedidos de orçamento", "pagina"), linha("work", "Meus serviços", "Custos, lucro previsto e real", "trabalhos"), linha("bank", "Como receber", "Pix, conta bancária, MEI e avaliação", "recebimento"), linha("coin", "Lucro", "Quanto sobrou de verdade", "lucro"), linha("calc", "Calculadora de preço", "Quanto cobrar para ter lucro", "calculadora"), linha("doc", "Serviços de tabela", "Catálogo de preços fixos", "servicos"), linha("sliders", "Ajustes", "Seus números e sua conta", "ajustes")]);
}

// ---------- ajustes ----------
const FORMAS_PAG = [["pix", "Pix"], ["dinheiro", "Dinheiro"], ["cartao", "Cartão"], ["transferencia", "Transferência"], ["boleto", "Boleto"]];
function formPagamento() {
  const p = estado.eu.parametros, sel = new Set((p.formas_pagamento || "pix").split(",")), erro = areaErro();
  const chips = h("div", { class: "chips", role: "group", "aria-label": "Formas de pagamento" }), par = h("select", { class: "entrada", id: "pg-par", "aria-label": "Parcelas no cartão" }, Array.from({ length: 12 }, (_, i) => h("option", { value: i + 1, text: i ? `até ${i + 1}x` : "à vista (sem parcelar)" })));
  par.value = String(p.parcelas_max || 1);
  const pintar = () => chips.replaceChildren(...FORMAS_PAG.map(([k, t]) => h("button", { type: "button", class: "chip", "aria-pressed": String(sel.has(k)), text: t, onclick: () => { sel.has(k) ? sel.delete(k) : sel.add(k); pintar(); } })));
  pintar();
  const ok = h("button", { class: "btn bloco", type: "button", text: "Salvar formas de pagamento", onclick: ev => enviar(ev.currentTarget, erro, async () => {
    await api("/parametros/pagamento", "PUT", { formas: [...sel], parcelas_max: Number(par.value) }); await carregar(); aviso("Formas de pagamento salvas."); }) });
  return h("section", { class: "card form" }, h("h2", { text: "Como você recebe" }), h("p", { class: "muted", text: "Marque o que você aceita. Isso aparece pronto na hora de montar o orçamento." }), chips,
    h("div", { class: "campo" }, h("label", { for: "pg-par", text: "Parcelamento no cartão" }), par), erro, ok);
}
async function telaRecebimento() {
  try { estado.eu.recebimento = await api("/recebimento"); const m = await import("/recebimento.js"); if (estado.aba === "recebimento") casca("Como receber", m.montarRecebimento(ctxOrc()), null, false, "mais"); }
  catch (e) { if (estado.aba === "recebimento") casca("Como receber", h("div", { class: "erro", text: e.message }), null, false, "mais"); }
}
function telaAjustes() {
  casca("Ajustes", [
    h("section", { class: "card form" }, h("h2", { text: "Seus números" }), formParametros(estado.eu.parametros, () => aviso("Números atualizados."), "Salvar alterações")),
    formPagamento(),
    h("section", { class: "card form" }, h("h2", { text: "Conta" }), h("p", { class: "muted", text: estado.eu.email }),
      h("button", { class: "btn sec bloco", type: "button", onclick: async () => { try { await api("/sair", "POST", {}); } catch {} estado.eu = null; csrf = ""; estado.clientes = estado.catalogo = null; desenhar(); } }, ic("out"), "Sair")),
    h("p", { class: "muted", text: NOME_APP + " · versão de desenvolvimento" })
  ], null, false, "mais");
}

// ---------- início ----------
async function carregar() {
  const e = await api("/eu"); csrf = e.csrf; estado.eu = e;
  desenhar();
  await Promise.all([carregarClientes(), carregarCatalogo()]);
  if (estado.eu && estado.aba === "inicio" && estado.eu.parametros.configurado) telaInicio();
}
(async () => {
  const m = /^#\/redefinir\/([a-f0-9]{64})$/.exec(location.hash);
  if (m) { history.replaceState(null, "", location.pathname); return telaAuth("redefinir", m[1]); }
  try { await carregar(); } catch { telaAuth(); }
})();
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("/sw.js").catch(() => {});
