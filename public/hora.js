// "Descobrir o valor da minha hora": o resultado vira ganho_mensal + horas_mes dos parâmetros, que a calculadora de preço já usa.
import { paraCentavos, horaDeTrabalho, horaDoServico, paraMinutos, valorHora, formatarReais, reaisParaCampo } from "/dinheiro.js";

export function descobrirHora(cx, depois) {
  const { h, campo, api, enviar, folha } = cx, p = cx.eu.parametros;
  const erro = h("div", { class: "erro", role: "alert", hidden: true });
  const previa = h("div", { class: "previa", "aria-live": "polite" });
  const ok = h("button", { class: "btn bloco", type: "submit", text: "Usar esse valor" });
  const f = h("form", { class: "form", novalidate: true },
    h("p", { class: "muted", text: "Responda 4 perguntas e o app calcula quanto a sua hora precisa valer. Depois disso a calculadora de preço passa a usar esse valor." }),
    h("div", { class: "campo" }, h("label", { for: "hr-per", text: "Prefiro informar os valores por" }),
      h("select", { id: "hr-per", class: "entrada", onchange: () => rotular() }, h("option", { value: "mes", text: "Mês" }), h("option", { value: "dia", text: "Dia de trabalho" }))),
    campo("Quanto você quer ganhar por mês, limpo?", "hr-liq", { inputmode: "decimal", prefixo: "R$", placeholder: "5.000,00" }, "É o que sobra no seu bolso."),
    campo("Quanto gasta por mês para trabalhar?", "hr-fix", { inputmode: "decimal", prefixo: "R$", placeholder: "0,00" }, "Custos fixos: combustível, celular, internet, ferramentas, aluguel de espaço, contador… Se não sabe, deixe vazio."),
    h("div", { class: "grade2" },
      campo("Dias por semana", "hr-dias", { inputmode: "numeric", value: 5 }),
      campo("Horas por dia", "hr-hd", { inputmode: "decimal", value: 8 })),
    campo("Quanto do tempo vira serviço cobrado? (%)", "hr-ap", { inputmode: "numeric", value: 70 }, "Parte do tempo vai em orçamento, deslocamento e cobrança. Para a maioria, 60 a 70 é realista."));
  const val = id => f.querySelector("#" + id).value;
  const rotular = () => { const m = val("hr-per") === "mes" ? "por mês" : "por dia"; f.querySelector("label[for=hr-liq]").textContent = `Quanto você quer ganhar ${m}, limpo?`; f.querySelector("label[for=hr-fix]").textContent = `Quanto gasta ${m} para trabalhar?`; atualizar(); };
  const ler = () => {
    let liq = paraCentavos(val("hr-liq")), fixo = val("hr-fix").trim() ? paraCentavos(val("hr-fix")) : 0;
    const dias = Number(val("hr-dias")), hd = Number(String(val("hr-hd")).replace(",", ".")), ap = Number(val("hr-ap"));
    if (!liq) return { msg: "Informe quanto quer ganhar, por exemplo 5.000,00." };
    if (fixo == null) return { msg: "Custos por mês: use um valor como 800,00." };
    if (!Number.isInteger(dias) || dias < 1 || dias > 7) return { msg: "Dias por semana: de 1 a 7." };
    if (!(hd >= 1 && hd <= 16)) return { msg: "Horas por dia: de 1 a 16." };
    if (!Number.isInteger(ap) || ap < 10 || ap > 100) return { msg: "Tempo cobrado: de 10 a 100 %." };
    if (val("hr-per") === "dia") { const k = dias * 52 / 12; liq = Math.round(liq * k); fixo = Math.round(fixo * k); }   // dia de trabalho → mês
    const r = horaDeTrabalho({ liquido: liq, custosFixos: fixo, dias, horasDia: hd, aproveitamentoPct: ap });
    if (r.horasMes < 1 || r.horasMes > 744) return { msg: "Esses números dão menos de 1 hora ou mais de 744 horas por mês. Confira." };
    return { r };
  };
  const atualizar = () => {
    const { r } = ler();
    previa.replaceChildren(h("span", { class: "rotulo-peq", text: "Sua hora precisa valer" }), h("strong", { text: r ? formatarReais(r.valorHoraC) : "R$ —" }),
      ...(r ? [h("small", { class: "muted", text: `${formatarReais(r.necessario)} por mês ÷ ${r.horasMes} h cobradas` })] : []));
  };
  f.addEventListener("input", atualizar);
  f.addEventListener("submit", ev => {
    ev.preventDefault();
    enviar(ok, erro, async () => {
      const { r, msg } = ler(); if (msg) throw new Error(msg);
      await api("/parametros", "PUT", { ganho_mensal_centavos: r.necessario, horas_mes: r.horasMes, imposto_bp: p.imposto_bp, margem_bp: p.margem_bp });
      d.close(); await depois(r);
    });
  });
  f.append(previa, erro, ok, h("button", { class: "btn sec bloco", type: "button", text: "Prefiro partir de um serviço que fiz", onclick: () => { d.close(); horaDoServicoForm(cx, {}, depois); } }));
  atualizar();
  const d = folha("Descobrir o valor da minha hora", f);
  d.querySelector("#hr-liq")?.focus();
}

// Partir de um serviço: valor ÷ horas, depois de imposto e custos. pre = { titulo, valor_centavos, custos_centavos }
export function horaDoServicoForm(cx, pre, depois) {
  const { h, campo, api, enviar, folha } = cx, p = cx.eu.parametros, vh = valorHora(p.ganho_mensal_centavos, p.horas_mes);
  const erro = h("div", { class: "erro", role: "alert", hidden: true }), res = h("div", { class: "previa", "aria-live": "polite" });
  const ok = h("button", { class: "btn bloco", type: "submit", text: "Usar como a minha hora" });
  const f = h("form", { class: "form", novalidate: true },
    h("p", { class: "muted", text: pre.titulo ? `Serviço: ${pre.titulo}. Informe as horas que você gastou e veja quanto a sua hora rendeu.` : "Pense num serviço que você fez: quanto cobrou, quanto gastou e quantas horas levou." }),
    campo("Quanto você recebeu?", "hs-v", { inputmode: "decimal", prefixo: "R$", value: pre.valor_centavos != null ? reaisParaCampo(pre.valor_centavos) : "", placeholder: "100,00" }),
    h("div", { class: "grade2" },
      campo("Horas gastas", "hs-h", { inputmode: "decimal", placeholder: "2 ou 2,5" }),
      campo("Custos do serviço", "hs-c", { inputmode: "decimal", prefixo: "R$", value: pre.custos_centavos ? reaisParaCampo(pre.custos_centavos) : "", placeholder: "0,00" })));
  const val = id => f.querySelector("#" + id).value;
  const ler = () => {
    const v = paraCentavos(val("hs-v")), c = val("hs-c").trim() ? paraCentavos(val("hs-c")) : 0, m = paraMinutos(val("hs-h"));
    if (!v) return {}; if (c == null || !m) return {};
    return { r: horaDoServico({ valor: v, custos: c, minutos: m, impostoBp: p.imposto_bp }) };
  };
  const atualizar = () => {
    const { r } = ler();
    res.replaceChildren(h("span", { class: "rotulo-peq", text: "Nesse serviço a sua hora rendeu" }), h("strong", { text: r ? formatarReais(r.liquidaC) : "R$ —" }),
      ...(r ? [h("small", { class: "muted", text: `${formatarReais(r.brutaC)} por hora bruta, antes de imposto e custos${vh ? ` · hora que você definiu: ${formatarReais(vh)}` : ""}` })] : []));
  };
  f.addEventListener("input", atualizar);
  f.addEventListener("submit", ev => {
    ev.preventDefault();
    enviar(ok, erro, async () => {
      const { r } = ler(); if (!r) throw new Error("Preencha o valor recebido e as horas gastas (ex.: 2 ou 2,5).");
      if (r.liquidaC <= 0) throw new Error("Nesse serviço não sobrou nada depois dos custos: não dá para usar como valor da hora.");
      const horas = p.horas_mes > 0 ? p.horas_mes : 120;   // mantém as horas por mês já definidas
      await api("/parametros", "PUT", { ganho_mensal_centavos: r.liquidaC * horas, horas_mes: horas, imposto_bp: p.imposto_bp, margem_bp: p.margem_bp });
      d.close(); await depois({ valorHoraC: r.liquidaC });
    });
  });
  f.append(res, erro, ok); atualizar();
  const d = folha("Quanto rendeu a minha hora", f);
  d.querySelector("#hs-h")?.focus();
}
