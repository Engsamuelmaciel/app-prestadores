// "Descobrir o valor da minha hora": o resultado vira ganho_mensal + horas_mes dos parâmetros, que a calculadora de preço já usa.
import { paraCentavos, horaDeTrabalho, formatarReais, reaisParaCampo } from "/dinheiro.js";

export function descobrirHora(cx, depois) {
  const { h, campo, api, enviar, folha } = cx, p = cx.eu.parametros;
  const erro = h("div", { class: "erro", role: "alert", hidden: true });
  const previa = h("div", { class: "previa", "aria-live": "polite" });
  const ok = h("button", { class: "btn bloco", type: "submit", text: "Usar esse valor" });
  const f = h("form", { class: "form", novalidate: true },
    h("p", { class: "muted", text: "Responda 4 perguntas e o app calcula quanto a sua hora precisa valer. Depois disso a calculadora de preço passa a usar esse valor." }),
    campo("Quanto você quer ganhar por mês, limpo?", "hr-liq", { inputmode: "decimal", prefixo: "R$", placeholder: "5.000,00" }, "É o que sobra no seu bolso."),
    campo("Quanto gasta por mês para trabalhar?", "hr-fix", { inputmode: "decimal", prefixo: "R$", placeholder: "0,00" }, "Custos fixos: combustível, celular, internet, ferramentas, aluguel de espaço, contador… Se não sabe, deixe vazio."),
    h("div", { class: "grade2" },
      campo("Dias por semana", "hr-dias", { inputmode: "numeric", value: 5 }),
      campo("Horas por dia", "hr-hd", { inputmode: "decimal", value: 8 })),
    campo("Quanto do tempo vira serviço cobrado? (%)", "hr-ap", { inputmode: "numeric", value: 70 }, "Parte do tempo vai em orçamento, deslocamento e cobrança. Para a maioria, 60 a 70 é realista."));
  const val = id => f.querySelector("#" + id).value;
  const ler = () => {
    const liq = paraCentavos(val("hr-liq")), fixo = val("hr-fix").trim() ? paraCentavos(val("hr-fix")) : 0;
    const dias = Number(val("hr-dias")), hd = Number(String(val("hr-hd")).replace(",", ".")), ap = Number(val("hr-ap"));
    if (!liq) return { msg: "Informe quanto quer ganhar por mês, por exemplo 5.000,00." };
    if (fixo == null) return { msg: "Custos por mês: use um valor como 800,00." };
    if (!Number.isInteger(dias) || dias < 1 || dias > 7) return { msg: "Dias por semana: de 1 a 7." };
    if (!(hd >= 1 && hd <= 16)) return { msg: "Horas por dia: de 1 a 16." };
    if (!Number.isInteger(ap) || ap < 10 || ap > 100) return { msg: "Tempo cobrado: de 10 a 100 %." };
    const r = horaDeTrabalho({ liquido: liq, custosFixos: fixo, dias, horasDia: hd, aproveitamentoPct: ap });
    if (r.horasMes < 1 || r.horasMes > 744) return { msg: "Esses números dão menos de 1 hora ou mais de 744 horas por mês. Confira." };
    return { r };
  };
  const atualizar = () => {
    const { r } = ler();
    previa.replaceChildren(h("span", { class: "rotulo-peq", text: "Sua hora precisa valer" }), h("strong", { text: r ? formatarReais(r.valorHoraC) : "R$ —" }),
      r ? h("small", { class: "muted", text: `${formatarReais(r.necessario)} por mês ÷ ${r.horasMes} h cobradas` }) : null);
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
  f.append(previa, erro, ok); atualizar();
  const d = folha("Descobrir o valor da minha hora", f);
  d.querySelector("#hr-liq")?.focus();
}
