// Entende uma frase falada ou digitada ("gastei 85 de material", "recebi 350 do cliente no pix") e devolve o que entendeu.
// Função pura (testada sem navegador). O que não der para entender fica em branco e a tela pede para conferir.
const UNID = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9 };
const TEEN = { dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19 };
const DEZ = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const CEM = { cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
export const semAcento = t => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const classe = w => (w in UNID ? "u" : w in TEEN ? "t" : w in DEZ ? "d" : w in CEM ? "c" : w === "mil" ? "m" : null);
const valorDe = w => UNID[w] ?? TEEN[w] ?? DEZ[w] ?? CEM[w];

// "dois mil e quinhentos" → "2500"; "vinte e cinco" → "25"; "10 mil" → "10000".
export function palavrasParaDigitos(texto) {
  const toks = semAcento(texto).replace(/[?!;:]/g, " ").split(/\s+/).filter(Boolean), saida = [];
  for (let i = 0; i < toks.length;) {
    if (toks[i] === "mil" && /^\d+(?:[.,]\d+)?$/.test(saida[saida.length - 1] || "")) { saida.push(String(Math.round(Number(saida.pop().replace(",", ".")) * 1000))); i++; continue; }
    if (!classe(toks[i])) { saida.push(toks[i]); i++; continue; }
    let total = 0, atual = 0, ult = null, j = i;
    const aceita = (w, u) => { const c = classe(w); if (!u) return true; if (u === "c") return "dtum".includes(c); if (u === "d") return c === "u" || c === "m"; if (u === "m") return "cdtu".includes(c); return c === "m"; };
    while (j < toks.length) {
      let w = toks[j], conectou = false;
      if (w === "e" && ult && classe(toks[j + 1] || "") && aceita(toks[j + 1], ult)) { j++; w = toks[j]; conectou = true; }
      const c = classe(w);
      if (!c || (ult && !aceita(w, ult))) break;
      if (c === "m") { total += (atual || 1) * 1000; atual = 0; } else atual += valorDe(w);
      ult = c; j++;
    }
    saida.push(String(total + atual)); i = j;
  }
  return saida.join(" ");
}

const NUM = String.raw`\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?`, num = s => Number(String(s).replace(/\./g, "").replace(",", "."));
const CAT_SAIDA = [["Combustível", /gasolina|diesel|combustivel|etanol|alcool|abasteci|abastecimento/], ["Alimentação", /alimentacao|almoco|janta|jantar|lanche|comida|marmita|refeicao|cafe da/],
  ["Ferramentas", /ferramenta|furadeira|broca|alicate|martelo|serra\b|trena/], ["Impostos e taxas", /imposto|\btaxa\b|\bdas\b|\bmei\b|inss|alvara|\bart\b/],
  ["Marketing", /marketing|anuncio|propaganda|panfleto|cartao de visita|impulsion|instagram/], ["Transporte", /transporte|uber|taxi|passagem|onibus|pedagio|estacionamento|carreto|\bfrete\b|balsa/],
  ["Material", /material|tinta|cimento|parafuso|tubo|\bfio\b|cabo|tomada|areia|tijolo|piso|cola\b|pecas?\b|lampada|torneira|registro/]];
const CAT_ENTRADA = [["Venda de material", /\bvendi\b|venda de material|vendi material/], ["Serviços", /servico|trabalho|diaria|instalacao|reforma|pintura|conserto|visita|cliente|obra/]];
const FORMAS = [["pix", /\bpix\b/], ["dinheiro", /dinheiro|especie/], ["cartao", /cartao|debito|credito/], ["transferencia", /transferencia|\bted\b|\bdoc\b/], ["boleto", /boleto/]];
const ENTRADA = /\b(recebi|recebimento|me pagou|me pagaram|me depositaram|caiu na conta|entrou|ganhei|vendi)\b/;

export function interpretarFala(entrada) {
  const original = String(entrada ?? "").trim().replace(/\s+/g, " ");
  const r = { texto: original, tipo: null, valorCentavos: null, categoria: "", forma: "", diasAtras: 0, descricao: original.slice(0, 100), noServico: false, avisos: [] };
  const t = palavrasParaDigitos(original).replace(/r\$/g, " reais ").replace(/(\d+(?:,\d+)?)\s*k\b/g, (_, n) => String(Math.round(Number(n.replace(",", ".")) * 1000))).replace(/\s+/g, " ");
  if (!t) return r;
  r.tipo = ENTRADA.test(t) ? "entrada" : "saida";
  for (const [k, re] of FORMAS) if (re.test(t)) { r.forma = k; break; }
  if (/\banteontem\b/.test(t)) r.diasAtras = 2; else if (/\bontem\b/.test(t)) r.diasAtras = 1;
  r.noServico = r.tipo === "saida" && /\b(servico|atendimento|obra|executando|fazendo|nesse|neste|desse|deste)\b/.test(t);   // "no serviço que estou executando"
  const lista = r.tipo === "entrada" ? CAT_ENTRADA : CAT_SAIDA;
  r.categoria = (lista.find(([, re]) => re.test(t)) || [r.tipo === "entrada" ? "Serviços" : ""])[0];
  const m50 = new RegExp(`(${NUM})\\s*(?:reais)?\\s*e\\s*(\\d{1,2})\\s*(?:centavos)?\\b`).exec(t);
  let v = null;
  if (m50 && (/reais/.test(m50[0]) || /centavos/.test(m50[0]))) v = Math.round((Math.floor(num(m50[1])) + Number(m50[2].padEnd(2, "0")) / 100) * 100);
  else { const m = new RegExp(`(?:gastei|paguei|pago|deu|total|custou|foi|recebi|por|de|com|pagou)\\s+(?:reais\\s+)?(${NUM})\\b`).exec(t) || new RegExp(`(${NUM})\\s*reais`).exec(t) || new RegExp(`(${NUM})\\b`).exec(t); if (m) v = Math.round(num(m[1]) * 100); }
  r.valorCentavos = v && Number.isFinite(v) && v >= 1 && v <= 99_999_999_99 ? v : null;
  if (r.descricao.length > 40 && r.categoria) r.descricao = r.categoria;   // frase longa vira só a categoria
  if (r.valorCentavos === null) r.avisos.push("Não entendi o valor. Diga ou digite, por exemplo: “gastei 85 de material”.");
  if (r.tipo === "saida" && !r.categoria) r.avisos.push("Não entendi o tipo do gasto. Escolha na lista.");
  return r;
}
