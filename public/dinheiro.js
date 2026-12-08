// Dinheiro em centavos inteiros e percentuais em centésimos de ponto (1000 = 10,00 %).
// Usado pela tela e pelo servidor: uma só fonte para as contas.
export function paraCentavos(texto) {
  const t = String(texto ?? "").trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
  let inteiro, frac = "";
  if (t.includes(",")) {                       // vírgula é sempre o decimal; pontos antes dela são milhar
    const partes = t.split(",");
    if (partes.length !== 2) return null;
    [inteiro, frac] = partes;
    if (inteiro.includes(".") && !/^\d{1,3}(\.\d{3})+$/.test(inteiro)) return null;
  } else if (/^\d+\.\d{1,2}$/.test(t)) {      // "12.5" e "1234.56": ponto decimal
    [inteiro, frac] = t.split(".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) { // "1.234": milhar
    inteiro = t;
  } else inteiro = t;
  const digitos = inteiro.replace(/\./g, "");
  if (!/^\d+$/.test(digitos) || !/^\d{0,2}$/.test(frac)) return null;
  const c = Number(digitos) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(c) ? c : null;
}
export const paraBp = texto => {   // "10", "10,5" ou "10.5" -> 1000, 1050
  const t = String(texto ?? "").replace(/[%\s]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
};
export const valorHora = (ganhoCentavos, horasMes) =>
  horasMes > 0 ? Math.round(ganhoCentavos / horasMes) : 0;
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const formatarReais = c => brl.format(c / 100);
export const formatarPct = bp => (bp / 100).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + " %";
export const reaisParaCampo = c => (c / 100).toFixed(2).replace(".", ",");

// ---- calculadora de serviço (tudo em centavos/minutos/bp inteiros; arredonda para cima o que o cliente paga) ----
export const paraMinutos = texto => {   // "2", "2,5" ou "2.5" horas -> 120, 150 minutos
  const t = String(texto ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const m = Math.round(Number(t) * 60);
  return m <= 24 * 60 * 31 ? m : null;
};
export const formatarHoras = min => { const h = Math.floor(min / 60), m = min % 60; return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`; };
const tetoDiv = (a, b) => Math.floor((a + b - 1) / b);
// entrada: { valorHoraC, minutos, materiais, deslocamento, outros, impostoBp, margemBp }
export function calcular(e) {
  const { valorHoraC = 0, minutos = 0, materiais = 0, deslocamento = 0, outros = 0, impostoBp = 0, margemBp = 0 } = e;
  if (impostoBp + margemBp >= 10000) return { bloqueado: "Imposto e margem somados chegam a 100 % ou mais: não existe preço que feche a conta. Reduza um deles." };
  const maoDeObra = Math.round(valorHoraC * minutos / 60);
  const custo = maoDeObra + materiais + deslocamento + outros;
  return { maoDeObra, custo, minimo: tetoDiv(custo * 10000, 10000 - impostoBp), sugerido: tetoDiv(custo * 10000, 10000 - impostoBp - margemBp) };
}
export function lucroDoPreco(preco, custo, impostoBp) {
  const imposto = Math.round(preco * impostoBp / 10000), lucro = preco - imposto - custo;
  return { imposto, lucro, margemBp: preco > 0 ? Math.round(lucro * 10000 / preco) : 0 };
}
export const veredito = (preco, minimo, sugerido) => (preco >= sugerido ? "verde" : preco >= minimo ? "amarelo" : "vermelho");
// "Onde melhorar": quanto o lucro muda se material, horas ou preço variarem 10 % (conta real, sem promessa)
export function variacoes(e, preco) {
  const base = calcular(e); if (base.bloqueado) return [];
  const l0 = lucroDoPreco(preco, base.custo, e.impostoBp).lucro, linhas = [];
  for (const [rotulo, sinal] of [["menos", -1], ["mais", 1]]) {
    const f = 10000 + sinal * 1000;
    const mat = calcular({ ...e, materiais: Math.round(e.materiais * f / 10000) }).custo;
    const hor = calcular({ ...e, minutos: Math.round(e.minutos * f / 10000) }).custo;
    const pre = Math.round(preco * f / 10000);
    linhas.push({ campo: "materiais", rotulo, delta: lucroDoPreco(preco, mat, e.impostoBp).lucro - l0 },
      { campo: "horas", rotulo, delta: lucroDoPreco(preco, hor, e.impostoBp).lucro - l0 },
      { campo: "preco", rotulo, delta: lucroDoPreco(pre, base.custo, e.impostoBp).lucro - l0 });
  }
  return linhas;
}

// ---- valor da hora: quanto precisa entrar por mês ÷ horas que dá para cobrar ----
// 52/12 semanas por mês; "aproveitamento" = parte do tempo que de fato vira serviço cobrado (o resto é orçamento, deslocamento, cobrança).
export function horaDeTrabalho({ liquido, custosFixos = 0, dias, horasDia, aproveitamentoPct }) {
  const horasMes = Math.round(dias * horasDia * 52 / 12 * aproveitamentoPct / 100);
  const necessario = liquido + custosFixos;
  return { horasMes, necessario, valorHoraC: horasMes > 0 ? valorHora(necessario, horasMes) : 0 };
}

// quanto uma hora rendeu num serviço: bruta (valor ÷ horas) e líquida (depois de imposto e custos)
export function horaDoServico({ valor, custos = 0, minutos, impostoBp = 0 }) {
  const imposto = Math.round(valor * impostoBp / 10000), liquido = valor - imposto - custos;
  return { imposto, liquido, brutaC: minutos > 0 ? Math.round(valor * 60 / minutos) : 0, liquidaC: minutos > 0 ? Math.round(liquido * 60 / minutos) : 0 };
}
