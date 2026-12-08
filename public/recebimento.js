// "Como receber": Pix e dados bancários que o cliente vê no orçamento + controle do MEI + link de avaliação.
import { formatarReais } from "/dinheiro.js";
import { pixPayload } from "/pix.js";
import { limiteMei, situacaoMei, projecaoAno, proximoDas } from "/mei.js";

const TIPOS = [["cpf", "CPF"], ["cnpj", "CNPJ"], ["telefone", "Celular"], ["email", "E-mail"], ["aleatoria", "Chave aleatória"]];

export function montarRecebimento(cx) {
  const { h, api, ic, campo, val, enviar, aviso, eu } = cx, r = eu.recebimento || {};
  const erro = h("div", { class: "erro", role: "alert", hidden: true });
  const sel = (id, rot, opcoes, atual) => h("div", { class: "campo" }, h("label", { for: id, text: rot }), h("select", { class: "entrada", id, value: atual }, opcoes.map(([v, t]) => h("option", { value: v, text: t, selected: v === atual }))));
  const mei = h("input", { type: "checkbox", id: "rc-mei", checked: !!r.mei_ativo });
  const f = h("form", { class: "form rc-form", novalidate: true },
    h("section", { class: "card form" }, h("h2", { text: "Pix" }), h("p", { class: "muted", text: "O cliente vê a chave e o Pix “copia e cola” já com o valor, no orçamento e nas cobranças pelo WhatsApp." }),
      h("div", { class: "grade2" }, sel("rc-tipo", "Tipo da chave", [["", "Sem Pix"], ...TIPOS], r.pix_tipo || ""), campo("Chave Pix", "rc-chave", { value: r.pix_chave || "", maxlength: 80, autocomplete: "off" })),
      h("div", { class: "grade2" }, campo("Nome do recebedor", "rc-pnome", { value: r.pix_nome || "", maxlength: 25 }, "Como aparece no banco do cliente (até 25 letras)."), campo("Cidade", "rc-cidade", { value: r.pix_cidade || "", maxlength: 15 }))),
    h("section", { class: "card form" }, h("h2", { text: "Conta bancária" }), h("p", { class: "muted", text: "Para quem prefere transferência (TED/DOC). Preencha só o que quiser mostrar." }),
      h("div", { class: "grade2" }, campo("Banco", "rc-banco", { value: r.banco || "", maxlength: 60 }), sel("rc-ctipo", "Tipo de conta", [["", "—"], ["corrente", "Corrente"], ["poupanca", "Poupança"], ["pagamento", "Pagamento"]], r.conta_tipo || "")),
      h("div", { class: "grade2" }, campo("Agência", "rc-ag", { value: r.agencia || "", inputmode: "numeric", maxlength: 12 }), campo("Conta com dígito", "rc-conta", { value: r.conta || "", maxlength: 20 })),
      h("div", { class: "grade2" }, campo("Titular", "rc-tit", { value: r.titular || "", maxlength: 80 }), campo("CPF/CNPJ do titular", "rc-doc", { value: r.documento || "", inputmode: "numeric", maxlength: 18 }))),
    h("section", { class: "card form" }, h("h2", { text: "Outras formas" }),
      campo("Link de pagamento (cartão, boleto)", "rc-link", { value: r.link_pagamento || "", type: "url", maxlength: 300, placeholder: "https://…" }, "Opcional. Pode ser o link de cobrança do seu banco ou maquininha."),
      campo("Instruções ao cliente", "rc-ins", { tipo: "textarea", value: r.instrucoes || "", maxlength: 300, rows: 2, placeholder: "Ex.: 50% na aprovação e 50% na entrega. Envie o comprovante pelo WhatsApp." })),
    h("section", { class: "card form" }, h("h2", { text: "Controle do MEI" }),
      h("label", { class: "rc-sw", for: "rc-mei" }, mei, h("span", { text: "Sou MEI: acompanhar o limite de faturamento do ano" })),
      campo("Abri o MEI neste ano em (só se for o caso)", "rc-aber", { type: "date", value: r.mei_abertura || "" }, "No ano de abertura o limite é proporcional aos meses de atividade.")),
    h("section", { class: "card form" }, h("h2", { text: "Avaliação dos clientes" }),
      campo("Link de avaliação do Google", "rc-aval", { value: r.link_avaliacao || "", type: "url", maxlength: 300, placeholder: "https://g.page/r/…" }, "Depois de concluir um serviço, você manda esse link ao cliente com um toque."), erro));
  const ok = h("button", { class: "btn bloco", type: "submit", text: "Salvar" }); f.append(ok);
  f.addEventListener("submit", ev => { ev.preventDefault(); enviar(ok, erro, async () => {
    const corpo = { pix_tipo: val("rc-tipo"), pix_chave: val("rc-chave"), pix_nome: val("rc-pnome"), pix_cidade: val("rc-cidade"), banco: val("rc-banco"), conta_tipo: val("rc-ctipo"), agencia: val("rc-ag"), conta: val("rc-conta"), titular: val("rc-tit"),
      documento: val("rc-doc"), link_pagamento: val("rc-link"), instrucoes: val("rc-ins"), link_avaliacao: val("rc-aval"), mei_ativo: document.getElementById("rc-mei").checked, mei_abertura: val("rc-aber") };
    await api("/recebimento", "PUT", corpo); eu.recebimento = await api("/recebimento"); aviso("Salvo."); }); });
  const previa = () => { const e = cx.eu.recebimento; if (!e?.pix_chave) return null;
    return h("section", { class: "card" }, h("div", { class: "oc-sub", text: "Assim o cliente vê o Pix (exemplo de R$ 100,00)" }), h("code", { class: "rc-code", text: pixPayload({ chave: e.pix_chave, nome: e.pix_nome, cidade: e.pix_cidade, valorCentavos: 10000 }) })); };
  return [f, previa()].filter(Boolean);
}

// texto para colar no WhatsApp: Pix copia-e-cola com o valor
export function textoPix(cx, valorCentavos) {
  const e = cx.eu.recebimento; if (!e?.pix_chave) return "";
  return `\n\nPix (copia e cola), ${formatarReais(valorCentavos)}:\n${pixPayload({ chave: e.pix_chave, nome: e.pix_nome, cidade: e.pix_cidade, valorCentavos })}`;
}

// cartão do limite do MEI (só aparece para quem ativou)
export async function blocoMei(cx) {
  const { h, api, ic } = cx;
  if (!cx.eu.recebimento?.mei_ativo) return null;
  let m; try { m = await api("/mei"); } catch { return null; }
  const lim = limiteMei(m.ano, m.abertura), sit = situacaoMei(m.faturado_centavos, lim), proj = projecaoAno(m.faturado_centavos, m.mes), das = proximoDas(m.hoje);
  const largura = Math.min(100, sit.pct), cls = { ok: "ok", atencao: "atencao", excedeu: "perigo", critico: "perigo" }[sit.nivel];
  return h("section", { class: "card mei-card " + cls },
    h("div", { class: "linha-sp" }, h("div", { class: "oc-sub", text: `Limite do MEI em ${m.ano}` }), h("b", { text: sit.pct + " %" })),
    h("div", { class: "mei-barra", role: "img", "aria-label": `${sit.pct}% do limite` }, h("span", { class: "mei-nivel w" + Math.round(largura / 5) * 5 })),
    h("p", {}, h("b", { text: formatarReais(m.faturado_centavos) }), ` de ${formatarReais(lim)}`),
    h("p", { class: "muted", text: sit.texto }),
    proj > lim && sit.nivel === "ok" ? h("p", { class: "muted", text: `No ritmo de ${m.ano}, você fecha o ano em cerca de ${formatarReais(proj)}.` }) : null,
    h("p", { class: "muted", text: `DAS: vence dia 20 (${das.dias === 0 ? "hoje" : das.dias === 1 ? "amanhã" : "em " + das.dias + " dias"}). Conta o que entrou no caixa no ano. Confira o limite e as regras com o seu contador.` }));
}
