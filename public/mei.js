// Limite anual do MEI. Conferir valores e regras com o contador: mudam por lei.
export const LIMITE_MEI_CENTAVOS = 81_000_00, LIMITE_MES_CENTAVOS = 6_750_00;
// ano de abertura: R$ 6.750 por mês de atividade (contando o mês da abertura); nos demais anos, o limite cheio
export function limiteMei(ano, abertura) {
  if (abertura && Number(abertura.slice(0, 4)) === ano) return (13 - Number(abertura.slice(5, 7))) * LIMITE_MES_CENTAVOS;
  return LIMITE_MEI_CENTAVOS;
}
// faturado ÷ limite -> situação e orientação
export function situacaoMei(faturado, limite) {
  const pct = limite ? Math.round(faturado * 100 / limite) : 0;
  if (faturado > limite * 1.2) return { nivel: "critico", pct, texto: "Passou mais de 20% do limite: o desenquadramento pode valer desde o início do ano. Fale com o contador agora." };
  if (faturado > limite) return { nivel: "excedeu", pct, texto: "Passou do limite. Até 20% a mais, em geral paga-se um DAS complementar e muda de regime no ano seguinte. Fale com o contador." };
  if (pct >= 80) return { nivel: "atencao", pct, texto: "Perto do limite. Planeje as próximas cobranças com o contador." };
  return { nivel: "ok", pct, texto: "Dentro do limite." };
}
// ritmo: quanto fecha o ano se continuar na média dos meses já corridos (mes = 1..12)
export const projecaoAno = (faturado, mes) => mes > 0 ? Math.round(faturado / mes * 12) : 0;
// próximo vencimento do DAS (dia 20)
export function proximoDas(hojeIso) {
  const [a, m, d] = hojeIso.split("-").map(Number); const venc = d <= 20 ? [a, m] : m === 12 ? [a + 1, 1] : [a, m + 1];
  const iso = `${venc[0]}-${String(venc[1]).padStart(2, "0")}-20`;
  return { data: iso, dias: Math.round((Date.parse(iso) - Date.parse(hojeIso)) / 864e5) };
}
