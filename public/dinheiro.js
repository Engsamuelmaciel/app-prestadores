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
