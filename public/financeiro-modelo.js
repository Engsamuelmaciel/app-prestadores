// Regras do financeiro usadas pelo servidor E pela tela (um só lugar). Dinheiro sempre em centavos inteiros.
export const CATEGORIAS = {
  entrada: ["Serviços", "Venda de material", "Outras entradas"],
  saida: ["Material", "Combustível", "Ferramentas", "Alimentação", "Transporte", "Impostos e taxas", "Marketing", "Outras saídas"],
};
export const FORMAS = { pix: "Pix", dinheiro: "Dinheiro", cartao: "Cartão", transferencia: "Transferência", boleto: "Boleto", outro: "Outro" };

// Divide o total em n parcelas sem perder nem inventar centavo: a sobra vai para as primeiras parcelas.
export function dividirParcelas(total, n) {
  const base = Math.floor(total / n), sobra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < sobra ? 1 : 0));
}
// Soma meses a partir da data base (nunca encadeia): 31/01 + 1 mês = 28/02 (ou 29), + 2 meses = 31/03.
export function somarMeses(dataIso, meses) {
  const [a, m, d] = dataIso.split("-").map(Number);
  const t = a * 12 + (m - 1) + meses, ano = Math.floor(t / 12), mes = (t % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
}
