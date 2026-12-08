// Contas de lucro de um serviço (servidor e tela usam estas mesmas funções). Centavos inteiros; percentuais em pontos-base.
export const somaCustos = (custos, campo) => custos.reduce((t, c) => t + (c[campo] || 0), 0);
// lucro = valor − imposto − custos ; margem = lucro ÷ valor (em pontos-base; 0 se valor 0)
export function lucro(valor, impostoBp, custos) {
  const imposto = Math.round(valor * impostoBp / 10000), lucroC = valor - imposto - custos;
  return { imposto, lucro: lucroC, margemBp: valor > 0 ? Math.round(lucroC * 10000 / valor) : 0 };
}
// "Quanto deixou de ganhar", sempre em partes separadas
export function deixouDeGanhar({ combinado, final, previsto, real, naoRecebido = 0, recusados = 0 }) {
  const desconto = Math.max(0, combinado - final), custoAcima = Math.max(0, real - previsto);
  return { desconto, custoAcima, naoRecebido, recusados, total: desconto + custoAcima + naoRecebido + recusados };
}
