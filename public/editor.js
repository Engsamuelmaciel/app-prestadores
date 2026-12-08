// Editor da página pública (vitrine): blocos, aparência e prévia ao vivo. Carregado só quando a aba "Página" abre.
import { PALETAS, FONTES, CARTOES, GRADES, BLOCOS, MODELOS, MAX_BLOCOS, slugDe, validarSlug, resolverTema, HEX_RE } from "/vitrine-modelo.js";
import { renderVitrine } from "/vitrine-render.js";
import { prepararImagem } from "/imagem.js";

const novoId = () => Math.random().toString(36).slice(2, 8);
const copia = (o) => JSON.parse(JSON.stringify(o));

export async function montarPagina({ h, ic, api, aviso, folha, negocio, catalogo, formatarReais, enviarImagem, pedidosNovos, setPedidosNovos, recarregarClientes, abaInicial, criarOrcamento }) {
  const d = await api("/vitrine");
  const s = { slug: d.slug || d.sugestao, cfg: d.rascunho, aba: abaInicial || "conteudo", no_ar: d.no_ar, alterado: !!d.alterado, status: "salvo", erroSlug: "" };
  const raiz = h("div", { class: "pg" });
  const previa = h("div", { class: "vt-moldura" }, h("div", { id: "pg-vt" }));
  const urlPublica = () => `${location.origin}/v/${s.slug}`;

  // ---------- salvar (rascunho automático) ----------
  let timer, fila = Promise.resolve();
  const marcar = (st, msg = "") => { s.status = st; s.msg = msg; const el = raiz.querySelector(".pg-status"); if (el) { el.textContent = rotuloStatus(); el.dataset.st = st; } };
  const rotuloStatus = () => s.status === "salvando" ? "Salvando…" : s.status === "erro" ? (s.msg || "Não salvou. Toque em Publicar para tentar de novo.") : s.no_ar ? (s.alterado ? "No ar · há alterações não publicadas" : "No ar · tudo publicado") : "Rascunho · ainda não publicado";
  function salvarJa() {
    clearTimeout(timer);
    if (validarSlug(s.slug)) return fila;
    marcar("salvando");
    fila = fila.then(async () => {
      try {
        const r = await api("/vitrine", "PUT", { slug: s.slug, config: s.cfg });
        s.erroSlug = ""; marcar("salvo");
        if (r.trocou_endereco) aviso("Endereço trocado. O link antigo deixou de funcionar.");
      } catch (e) { s.erroSlug = /endereço|nome é reservado/i.test(e.message) ? e.message : ""; marcar("erro", e.message); desenharSlugErro(); }
    });
    return fila;
  }
  const agendar = () => { clearTimeout(timer); marcar("salvando"); timer = setTimeout(salvarJa, 700); };
  const mudou = () => { s.alterado = true; renderVitrine(s.cfg, previa.firstChild); agendar(); };

  // ---------- campos ----------
  function entrada(rotulo, valor, { area, max, aoMudar, dica, prefixo, tipo, inputmode } = {}) {
    const id = "pg-" + novoId();
    const el = h(area ? "textarea" : "input", { id, class: "entrada", maxlength: max, autocomplete: "off", inputmode, type: area ? null : tipo || "text" });
    el.value = valor ?? "";
    el.addEventListener("input", () => aoMudar(el.value, el));
    return h("div", { class: "campo" }, h("label", { for: id, text: rotulo }),
      prefixo ? h("div", { class: "prefixo-txt" }, h("span", { text: prefixo }), el) : el, dica ? h("span", { class: "dica", text: dica }) : null);
  }
  // foto: prepara no aparelho (reduz e tira EXIF), envia e guarda só o código
  async function subirArquivo(file, opc) { const blob = await prepararImagem(file, opc); return (await enviarImagem(blob)).id; }
  function campoImagem(rotulo, obj, k, opc = {}) {
    const caixa = h("div", { class: "campo pg-foto" }), arq = h("input", { type: "file", accept: "image/*", class: "pg-arq", "aria-label": rotulo });
    const desenharFoto = (carregando) => {
      caixa.replaceChildren(h("span", { class: "rot", text: rotulo }),
        obj[k] ? h("img", { class: "pg-miniatura", src: "/api/img/" + obj[k], alt: "" }) : null,
        h("div", { class: "pg-opcoes" },
          h("button", { class: "btn sec", type: "button", disabled: carregando, onclick: () => arq.click() }, carregando ? "Enviando…" : obj[k] ? "Trocar foto" : "Escolher foto"),
          obj[k] && !carregando ? h("button", { class: "btn perigo", type: "button", onclick: () => { obj[k] = ""; desenharFoto(false); mudou(); } }, "Remover") : null), arq);
    };
    arq.addEventListener("change", async () => {
      const f = arq.files[0]; if (!f) return; desenharFoto(true);
      try { obj[k] = await subirArquivo(f, opc); mudou(); } catch (e) { aviso(e.message); }
      desenharFoto(false);
    });
    desenharFoto(false); return caixa;
  }
  function desenharSlugErro() { const e = raiz.querySelector(".pg-slug-erro"); if (e) { e.textContent = s.erroSlug || validarSlug(s.slug); e.hidden = !e.textContent; } }

  // ---------- painel: conteúdo ----------
  const listaBlocos = h("div", { class: "pg-blocos" });
  function resumo(b) { const def = BLOCOS[b.tipo]; const f = def.campos.map((c) => b[c.k]).find(Boolean) || (def.lista && b[def.lista.k]?.[0] && Object.values(b[def.lista.k][0]).find(Boolean)); return f || def.dica; }
  function desenharBlocos() {
    listaBlocos.replaceChildren(...s.cfg.blocos.map((b, i) => {
      const def = BLOCOS[b.tipo], n = s.cfg.blocos.length;
      const mover = (dir) => { const j = i + dir; if (j < 0 || j >= n) return; [s.cfg.blocos[i], s.cfg.blocos[j]] = [s.cfg.blocos[j], s.cfg.blocos[i]]; desenharBlocos(); mudou(); };
      return h("div", { class: "card pg-bloco" },
        h("button", { class: "corpo pg-bloco-txt", type: "button", onclick: () => editarBloco(b) }, h("strong", { text: def.rotulo }), h("span", { class: "muted pg-resumo", text: resumo(b) })),
        h("div", { class: "pg-acoes" },
          h("button", { class: "btn sec mini", type: "button", "aria-label": `Subir ${def.rotulo}`, disabled: i === 0, onclick: () => mover(-1) }, "↑"),
          h("button", { class: "btn sec mini", type: "button", "aria-label": `Descer ${def.rotulo}`, disabled: i === n - 1, onclick: () => mover(1) }, "↓"),
          h("button", { class: "btn sec mini", type: "button", "aria-label": `Editar ${def.rotulo}`, onclick: () => editarBloco(b) }, "Editar"),
          h("button", { class: "btn perigo mini", type: "button", "aria-label": `Remover ${def.rotulo}`, onclick: () => { const pos = s.cfg.blocos.indexOf(b); s.cfg.blocos.splice(pos, 1); desenharBlocos(); mudou(); aviso("Bloco removido.", () => { s.cfg.blocos.splice(pos, 0, b); desenharBlocos(); mudou(); }); } }, ic("x"))));
    }), ...(s.cfg.blocos.length ? [] : [h("p", { class: "muted", text: "Sua página está vazia. Adicione um bloco." })]));
  }
  function editarBloco(b) {
    const def = BLOCOS[b.tipo];
    const corpo = h("div", { class: "form" });
    const campos = (obj, defs) => defs.map((f) => f.tipo === "imagem" ? campoImagem(f.rotulo, obj, f.k, { max: 1600 }) : entrada(f.rotulo, obj[f.k], { area: f.tipo === "area", max: f.max, inputmode: f.tipo === "url" ? "url" : null, aoMudar: (v) => { obj[f.k] = v; mudou(); } }));
    corpo.append(...campos(b, def.campos));
    if (!def.campos.length) corpo.append(h("p", { class: "muted", text: "Este bloco não tem o que editar. Use as setas para mudar de lugar." }));
    if (def.lista) {
      const L = def.lista, area = h("div", { class: "pg-lista" });
      b[L.k] ||= [];
      const redesenhar = () => {
        area.replaceChildren(...b[L.k].map((it, i) => h("div", { class: "pg-item" }, ...campos(it, L.campos),
          h("button", { class: "btn perigo mini", type: "button", onclick: () => { b[L.k].splice(i, 1); redesenhar(); mudou(); } }, "Remover este item"))),
          L.campos[0].tipo === "imagem" ? fotosEmLote(b, L, redesenhar) : b[L.k].length < L.max ? h("button", { class: "btn sec bloco", type: "button", onclick: () => { b[L.k].push(Object.fromEntries(L.campos.map((f) => [f.k, ""]))); redesenhar(); mudou(); } }, ic("plus"), `Adicionar (${b[L.k].length}/${L.max})`) : h("p", { class: "muted", text: `Limite de ${L.max} itens.` }));
      };
      redesenhar(); corpo.append(h("h3", { class: "pg-sub", text: L.rotulo }), area);
      const cat = b.tipo === "servicos" ? catalogo() : [];
      if (cat.length) corpo.append(h("button", { class: "btn link", type: "button", onclick: () => {
        const tem = new Set(b[L.k].map((x) => x.nome));
        for (const c of cat) if (b[L.k].length < L.max && !tem.has(c.nome) && c.visivel_vitrine !== 0) b[L.k].push({ nome: c.nome, preco: formatarReais(c.preco_centavos), descricao: "" });
        redesenhar(); mudou(); aviso("Serviços do catálogo trazidos.");
      } }, "Trazer serviços do meu catálogo"));
    }
    const dlg = folha(def.rotulo, corpo);
    dlg.addEventListener("close", desenharBlocos);
  }
  function fotosEmLote(b, L, redesenhar) {
    const arq = h("input", { type: "file", accept: "image/*", multiple: "", class: "pg-arq", "aria-label": "Escolher fotos" });
    const btn = h("button", { class: "btn sec bloco", type: "button", onclick: () => arq.click() }, ic("plus"), `Adicionar fotos (${b[L.k].length}/${L.max})`);
    arq.addEventListener("change", async () => {
      btn.disabled = true; btn.textContent = "Enviando…";
      for (const f of [...arq.files]) {
        if (b[L.k].length >= L.max) { aviso(`Limite de ${L.max} fotos.`); break; }
        try { b[L.k].push({ imagem: await subirArquivo(f, { max: 1600 }), legenda: "" }); mudou(); } catch (e) { aviso(e.message); }
      }
      redesenhar();
    });
    return h("div", {}, btn, arq);
  }
  function adicionarBloco() {
    if (s.cfg.blocos.length >= MAX_BLOCOS) return aviso(`No máximo ${MAX_BLOCOS} blocos.`);
    const corpo = h("div", { class: "pg-tipos" }, Object.entries(BLOCOS).map(([tipo, def]) =>
      h("button", { class: "card pg-tipo", type: "button", onclick: () => {
        const b = { id: novoId(), tipo }; for (const f of def.campos) b[f.k] = ""; if (def.lista) b[def.lista.k] = [];
        if (tipo === "capa") b.botao = "Pedir orçamento"; if (tipo === "botao") b.rotulo = "Pedir orçamento no WhatsApp";
        s.cfg.blocos.push(b); dlg.close(); desenharBlocos(); mudou();
        if (def.campos.length || def.lista) editarBloco(b);
      } }, h("strong", { text: def.rotulo }), h("span", { class: "muted", text: def.dica }))));
    const dlg = folha("Adicionar bloco", corpo);
  }
  function escolherModelo(primeira) {
    const corpo = h("div", { class: "pg-tipos" }, MODELOS.map((m) => h("button", { class: "card pg-tipo", type: "button", onclick: () => {
      const c = m.fazer(); c.perfil = { ...c.perfil, ...(s.cfg?.perfil || {}) }; if (!c.perfil.nome) c.perfil.nome = negocio.nome;
      c.blocos.forEach((b) => (b.id = novoId())); s.cfg = c; dlg.close(); s.alterado = true; desenhar(); salvarJa();
    } }, h("strong", { text: m.nome }), h("span", { class: "muted", text: m.dica }))));
    const dlg = folha(primeira ? "Escolha um modelo para começar" : "Trocar de modelo", h("div", { class: "form" }, primeira ? null : h("p", { class: "erro", text: "Atenção: os blocos e a aparência atuais serão substituídos. Seus dados (nome, WhatsApp) ficam." }), corpo));
    if (primeira) dlg.addEventListener("cancel", (e) => e.preventDefault());
  }
  function painelConteudo() {
    const p = s.cfg.perfil;
    const slugEl = entrada("Endereço da sua página", s.slug, { prefixo: "/v/", max: 30, aoMudar: (v, el) => { const c = v.toLowerCase().replace(/[^a-z0-9-]/g, ""); if (c !== v) el.value = c; s.slug = c; s.erroSlug = ""; desenharSlugErro(); if (!validarSlug(c)) agendar(); } });
    return h("div", { class: "pg-painel" },
      h("section", { class: "card form" }, h("h2", { text: "Seus dados" }),
        entrada("Nome do negócio", p.nome, { max: 60, aoMudar: (v) => { p.nome = v; mudou(); } }),
        entrada("Frase curta", p.slogan, { max: 120, aoMudar: (v) => { p.slogan = v; mudou(); } }),
        entrada("WhatsApp (com DDD)", p.whatsapp, { max: 16, inputmode: "tel", aoMudar: (v) => { p.whatsapp = v; mudou(); }, dica: "Os pedidos de orçamento chegam por aqui." }),
        campoImagem("Logo (opcional)", p, "logo", { max: 512, png: true }),
        entrada("Instagram (sem @)", p.instagram, { max: 40, aoMudar: (v) => { p.instagram = v; mudou(); } }),
        slugEl, h("div", { class: "erro pg-slug-erro", role: "alert", hidden: true })),
      h("section", { class: "pg-sec" }, h("h2", { text: "Blocos da página" }), listaBlocos,
        h("button", { class: "btn bloco", type: "button", onclick: adicionarBloco }, ic("plus"), "Adicionar bloco"),
        h("button", { class: "btn link", type: "button", onclick: () => escolherModelo(false) }, "Trocar de modelo")));
  }

  // ---------- painel: aparência ----------
  function painelVisual() {
    const t = s.cfg.tema;
    const ativo = (v) => ({ "aria-pressed": v ? "true" : "false" });
    const grupo = (titulo, lista, chave) => h("section", { class: "card form" }, h("h2", { text: titulo }),
      h("div", { class: "pg-opcoes" }, lista.map((o) => h("button", { class: "btn sec pg-opcao", type: "button", ...ativo(t[chave] === o.id), onclick: () => { t[chave] = o.id; desenhar(); mudou(); } }, o.nome))));
    const tema = resolverTema(t), custom = t.paleta === "custom";
    const aviso1 = tema.contrasteBotao < 4.5 ? "O texto do botão fica difícil de ler com esta cor. Tente uma mais escura ou mais clara." : "";
    const fonteBotao = (f) => h("button", { class: `btn sec pg-opcao vt-fonte-${f.id}`, type: "button", ...ativo(t.fonte === f.id), onclick: () => { t.fonte = f.id; desenhar(); mudou(); } }, f.nome);
    const corEl = h("input", { type: "color", class: "pg-cor", "aria-label": "Escolher cor própria", value: custom ? t.cor : tema.primaria });
    corEl.addEventListener("input", () => { t.paleta = "custom"; t.cor = corEl.value; t.base ||= "claro"; mudou(); const a = raiz.querySelector(".pg-aviso-cor"); const x = resolverTema(t).contrasteBotao; a.textContent = x < 4.5 ? "O texto do botão fica difícil de ler com esta cor." : ""; a.hidden = x >= 4.5; });
    return h("div", { class: "pg-painel" },
      h("section", { class: "card form" }, h("h2", { text: "Cores" }),
        h("div", { class: "pg-paletas" }, PALETAS.map((p) => {
          const b = h("button", { class: "pg-paleta", type: "button", "aria-label": p.nome, ...ativo(t.paleta === p.id), onclick: () => { t.paleta = p.id; delete t.cor; delete t.base; desenhar(); mudou(); } }, h("span", { class: "pg-amostra" }, h("i"), h("b")), h("span", { text: p.nome }));
          b.firstChild.style.setProperty("background", p.fundo); b.firstChild.firstChild.style.setProperty("background", p.primaria); b.firstChild.lastChild.style.setProperty("background", p.texto);
          return b;
        })),
        h("div", { class: "pg-custom" }, h("label", { text: "Cor própria" }), corEl,
          h("div", { class: "pg-opcoes" }, [["claro", "Fundo claro"], ["escuro", "Fundo escuro"]].map(([v, n]) => h("button", { class: "btn sec pg-opcao", type: "button", disabled: !custom, ...ativo(custom && (t.base || "claro") === v), onclick: () => { t.base = v; desenhar(); mudou(); } }, n)))),
        h("div", { class: "erro pg-aviso-cor", role: "status", hidden: !(custom && aviso1), text: custom ? aviso1 : "" })),
      h("section", { class: "card form" }, h("h2", { text: "Letras" }), h("div", { class: "pg-opcoes" }, FONTES.map(fonteBotao))),
      grupo("Formato dos cartões", CARTOES, "cartao"), grupo("Disposição das listas", GRADES, "grade"));
  }

  // ---------- pedidos de orçamento ----------
  const quando = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const ROT = { novo: "Novo", visto: "Visto", convertido: "Virou cliente", descartado: "Descartado" };
  let soNovos = true;
  function registrarManual(depois) {
    const erro = h("div", { class: "erro", role: "alert", hidden: true });
    const inp = (id, rot, p = {}) => h("div", { class: "campo" }, h("label", { for: id, text: rot }), p.area ? h("textarea", { id, class: "entrada", rows: 4, maxlength: 1000, placeholder: p.ph }) : h("input", { id, class: "entrada", maxlength: 80, placeholder: p.ph, inputmode: p.im }));
    const ok = h("button", { class: "btn bloco", type: "submit", text: "Registrar pedido" });
    const f = h("form", { class: "form", novalidate: true }, h("p", { class: "muted", text: "Chegou um pedido pelo WhatsApp ou telefone? Registre aqui para acompanhar e virar orçamento." }),
      inp("pm-nome", "Nome do cliente"), inp("pm-zap", "WhatsApp (com DDD)", { im: "tel", ph: "(11) 91234-5678" }), inp("pm-desc", "O que ele pediu", { area: true, ph: "Cole a mensagem do cliente ou resuma o pedido" }), erro, ok);
    const d = folha("Pedido do WhatsApp", f);
    f.addEventListener("submit", async (ev) => { ev.preventDefault(); ok.disabled = true; erro.hidden = true;
      try { await api("/pedidos", "POST", { nome: f.querySelector("#pm-nome").value, whatsapp: f.querySelector("#pm-zap").value, descricao: f.querySelector("#pm-desc").value }); d.close(); aviso("Pedido registrado."); soNovos = false; await depois(); }
      catch (e) { erro.textContent = e.message; erro.hidden = false; } finally { ok.disabled = false; } });
  }
  function painelPedidos() {
    const caixa = h("div", { class: "pg-painel" }, h("div", { class: "esq" }));
    const carregar = async () => {
      let d; try { d = await api("/pedidos" + (soNovos ? "?status=novo" : "")); } catch (e) { return caixa.replaceChildren(h("div", { class: "erro", text: e.message })); }
      setPedidosNovos(d.novos); pedidosNovos = d.novos; desenharAbas();
      const mudar = async (id, st) => { try { await api("/pedidos/" + id, "PUT", { status: st }); await carregar(); } catch (e) { aviso(e.message); } };
      caixa.replaceChildren(
        h("button", { class: "btn bloco", type: "button", onclick: () => registrarManual(carregar) }, ic("plus"), "Registrar pedido do WhatsApp"),
        h("div", { class: "pg-opcoes" }, [[true, "Novos"], [false, "Todos"]].map(([v, n]) => h("button", { class: "btn sec pg-opcao", type: "button", "aria-pressed": soNovos === v ? "true" : "false", onclick: () => { soNovos = v; carregar(); } }, n))),
        ...(d.itens.length ? d.itens.map((p) => h("article", { class: "card pg-pedido" },
          h("div", { class: "pg-linha" }, h("strong", { text: p.nome }), h("span", { class: "muted", text: `${quando(p.criado_em)} · ${ROT[p.status]}` })),
          h("p", { class: "pg-desc", text: p.descricao }),
          p.fotos.length ? h("div", { class: "pg-fotos" }, p.fotos.map((f) => h("a", { href: "/api/pedidos/img/" + f, target: "_blank", rel: "noopener" }, h("img", { src: "/api/pedidos/img/" + f, alt: "Foto do pedido", loading: "lazy" })))) : null,
          h("div", { class: "pg-botoes" },
            h("a", { class: "btn", target: "_blank", rel: "noopener noreferrer", href: `https://wa.me/55${p.whatsapp}?text=${encodeURIComponent(`Olá, ${p.nome}! Recebi seu pedido de orçamento e já te respondo.`)}`, onclick: () => { if (p.status === "novo") mudar(p.id, "visto"); } }, ic("chat"), "Chamar no WhatsApp"),
            h("button", { class: "btn sec", type: "button", onclick: async () => { try { await criarOrcamento(p.id); } catch (e) { aviso(e.message); } } }, "Criar orçamento"),
            !p.cliente_id ? h("button", { class: "btn sec", type: "button", onclick: async () => { try { await api(`/pedidos/${p.id}/cliente`, "POST", {}); recarregarClientes(); aviso("Cliente cadastrado."); await carregar(); } catch (e) { aviso(e.message); } } }, "Salvar como cliente") : null,
            p.status === "novo" ? h("button", { class: "btn link", type: "button", onclick: () => mudar(p.id, "visto") }, "Marcar como visto") : null,
            p.status === "descartado" ? h("button", { class: "btn link", type: "button", onclick: () => mudar(p.id, "novo") }, "Reabrir") : p.status !== "convertido" ? h("button", { class: "btn link", type: "button", onclick: () => mudar(p.id, "descartado") }, "Descartar") : null)))
          : [h("div", { class: "vazio" }, h("p", { text: soNovos ? "Nenhum pedido novo." : "Nenhum pedido ainda." }), h("p", { class: "muted", text: "Quando alguém preencher o formulário da sua página, o pedido aparece aqui." }))]));
    };
    carregar(); return caixa;
  }

  // ---------- topo e abas ----------
  async function publicar(btn) {
    btn.disabled = true; const t = btn.textContent; btn.textContent = "Publicando…";
    try {
      const e = validarSlug(s.slug); if (e) { s.erroSlug = e; desenharSlugErro(); s.aba = "conteudo"; desenhar(); throw new Error(e); }
      await salvarJa();
      if (s.status === "erro") throw new Error(s.msg);
      await api("/vitrine/publicar", "POST", {}); s.no_ar = true; s.alterado = false; marcar("salvo"); desenharTopo();
      const link = urlPublica(), msg = `Conheça meu trabalho e peça seu orçamento: ${link}`;
      const campoLink = h("input", { class: "entrada", readonly: true, value: link, "aria-label": "Link da sua página" });
      const dlg = folha("Sua página está no ar!", h("div", { class: "form" }, campoLink,
        h("button", { class: "btn bloco", type: "button", onclick: async () => { try { await navigator.clipboard.writeText(link); aviso("Link copiado!"); } catch { campoLink.select(); aviso("Selecione e copie o link."); } } }, "Copiar link"),
        h("a", { class: "btn sec bloco", href: "https://wa.me/?text=" + encodeURIComponent(msg), target: "_blank", rel: "noopener noreferrer" }, "Enviar no WhatsApp"),
        h("a", { class: "btn sec bloco", href: link, target: "_blank", rel: "noopener" }, "Ver a página"),
        h("p", { class: "muted", text: "Dica: coloque este link na bio do Instagram." })));
      campoLink.addEventListener("focus", () => campoLink.select());
      void dlg;
    } catch (e) { aviso(e.message); } finally { btn.disabled = false; btn.textContent = t; }
  }
  const topo = h("section", { class: "card pg-topo" });
  function desenharTopo() {
    const pub = h("button", { class: "btn", type: "button", onclick: (e) => publicar(e.currentTarget) }, s.no_ar ? "Publicar alterações" : "Publicar página");
    topo.replaceChildren(h("div", { class: "pg-linha" }, h("strong", { text: s.no_ar ? "Página no ar" : "Página em rascunho" }), h("span", { class: "pg-status", role: "status", "data-st": s.status, text: rotuloStatus() })),
      h("div", { class: "pg-botoes" }, pub,
        s.no_ar ? h("a", { class: "btn sec", href: urlPublica(), target: "_blank", rel: "noopener", text: "Ver página" }) : null,
        s.no_ar ? h("button", { class: "btn link", type: "button", onclick: async () => { try { await api("/vitrine/despublicar", "POST", {}); s.no_ar = false; s.alterado = false; desenharTopo(); aviso("Página tirada do ar."); } catch (e) { aviso(e.message); } } }, "Tirar do ar") : null));
  }
  const abas = h("div", { class: "pg-abas", role: "tablist" });
  function desenharAbas() {
    abas.replaceChildren(...[["conteudo", "Conteúdo"], ["visual", "Aparência"], ["previa", "Prévia"], ["pedidos", "Pedidos"]].map(([id, nome]) =>
      h("button", { class: "pg-aba" + (id === "previa" ? " so-cel" : ""), type: "button", role: "tab", "aria-selected": s.aba === id ? "true" : "false", onclick: () => { s.aba = id; desenhar(); } }, nome, id === "pedidos" && pedidosNovos ? h("span", { class: "selo-n pg-selo", text: String(pedidosNovos) }) : null)));
  }
  const corpo = h("div", { class: "pg-corpo" }), colEd = h("div", { class: "pg-ed" }), colPv = h("div", { class: "pg-pv" }, h("p", { class: "muted pg-pv-rot", text: "Prévia ao vivo" }), previa);
  corpo.append(colEd, colPv);
  function desenhar() {
    raiz.dataset.aba = s.aba;
    desenharAbas(); desenharTopo();
    colEd.replaceChildren(s.aba === "visual" ? painelVisual() : s.aba === "pedidos" ? painelPedidos() : painelConteudo());
    if (s.aba === "conteudo" || s.aba === "previa") desenharBlocos();
    desenharSlugErro();
    renderVitrine(s.cfg, previa.firstChild);
  }
  raiz.append(topo, abas, corpo);
  if (!s.cfg) { s.cfg = MODELOS[0].fazer(); s.cfg.perfil.nome = negocio.nome; s.cfg.blocos.forEach((b) => (b.id = novoId())); desenhar(); escolherModelo(true); }
  else desenhar();
  return raiz;
}
