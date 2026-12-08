// Modelo da vitrine, usado pelo servidor (validação) e pela tela (editor e página pública).
export const PALETAS = [
  { id: "mar", nome: "Mar", base: "claro", fundo: "#f4f8f7", texto: "#0f1b18", primaria: "#0f766e" },
  { id: "laranja", nome: "Laranja", base: "claro", fundo: "#fff7ed", texto: "#1c1208", primaria: "#c2410c" },
  { id: "azul", nome: "Azul", base: "claro", fundo: "#f1f5fb", texto: "#0f172a", primaria: "#1d4ed8" },
  { id: "rosa", nome: "Rosa", base: "claro", fundo: "#fdf2f8", texto: "#2a0a1a", primaria: "#be185d" },
  { id: "verde", nome: "Verde", base: "claro", fundo: "#f2f9f1", texto: "#10200f", primaria: "#15803d" },
  { id: "roxo", nome: "Roxo", base: "claro", fundo: "#f6f3fd", texto: "#1b1033", primaria: "#6d28d9" },
  { id: "areia", nome: "Areia", base: "claro", fundo: "#faf6ef", texto: "#2a2118", primaria: "#92400e" },
  { id: "grafite", nome: "Grafite", base: "claro", fundo: "#f5f5f5", texto: "#111111", primaria: "#222222" },
  { id: "noite-ouro", nome: "Noite ouro", base: "escuro", fundo: "#0b0c0e", texto: "#f3f1ec", primaria: "#e3a531" },
  { id: "noite-mar", nome: "Noite mar", base: "escuro", fundo: "#0b1311", texto: "#e9f1ee", primaria: "#2dd4bf" },
  { id: "noite-azul", nome: "Noite azul", base: "escuro", fundo: "#0b1220", texto: "#e8eefc", primaria: "#60a5fa" },
  { id: "noite-rosa", nome: "Noite rosa", base: "escuro", fundo: "#1a0b14", texto: "#fbe9f2", primaria: "#f472b6" },
];
// Fontes do sistema (a página não carrega fontes de fora: mais rápida e segura)
export const FONTES = [
  { id: "moderna", nome: "Moderna" }, { id: "elegante", nome: "Elegante" }, { id: "forte", nome: "Forte" },
  { id: "suave", nome: "Suave" }, { id: "classica", nome: "Clássica" }, { id: "tecnica", nome: "Técnica" },
];
export const CARTOES = [{ id: "suave", nome: "Suave" }, { id: "reto", nome: "Reto" }, { id: "sombra", nome: "Sombra" }, { id: "borda", nome: "Borda" }];
export const GRADES = [{ id: "lista", nome: "Lista" }, { id: "duas", nome: "2 colunas" }, { id: "cartoes", nome: "Cartões" }];

const T = (k, rotulo, max, tipo = "texto", obrig = false) => ({ k, rotulo, max, tipo, obrig });
export const BLOCOS = {
  capa: { rotulo: "Capa", dica: "Título grande e botão de orçamento", campos: [T("titulo", "Título", 60), T("subtitulo", "Frase de apoio", 160, "area"), T("botao", "Texto do botão", 30), T("imagem", "Foto de fundo (opcional)", 32, "imagem")] },
  sobre: { rotulo: "Sobre mim", dica: "Conte quem você é", campos: [T("titulo", "Título", 40), T("texto", "Texto", 600, "area"), T("imagem", "Sua foto (opcional)", 32, "imagem")] },
  servicos: { rotulo: "Serviços e preços", dica: "Lista do que você faz", campos: [T("titulo", "Título", 40)],
    lista: { k: "itens", rotulo: "Serviços", max: 12, campos: [T("nome", "Serviço", 60), T("preco", "Preço (ex.: a partir de R$ 80)", 24), T("descricao", "Detalhe (opcional)", 120)] } },
  destaques: { rotulo: "Por que me escolher", dica: "Até 6 pontos fortes", campos: [T("titulo", "Título", 40)],
    lista: { k: "itens", rotulo: "Pontos", max: 6, campos: [T("titulo", "Ponto", 40), T("texto", "Explicação", 120, "area")] } },
  depoimentos: { rotulo: "Depoimentos", dica: "O que clientes dizem", campos: [T("titulo", "Título", 40)],
    lista: { k: "itens", rotulo: "Depoimentos", max: 6, campos: [T("nome", "Nome do cliente", 40), T("texto", "O que disse", 240, "area")] } },
  faq: { rotulo: "Perguntas frequentes", dica: "Respostas que poupam tempo", campos: [T("titulo", "Título", 40)],
    lista: { k: "itens", rotulo: "Perguntas", max: 8, campos: [T("pergunta", "Pergunta", 100), T("resposta", "Resposta", 300, "area")] } },
  links: { rotulo: "Links", dica: "Botões para outros endereços", campos: [T("titulo", "Título", 40)],
    lista: { k: "itens", rotulo: "Links", max: 8, campos: [T("rotulo", "Nome do botão", 40), T("url", "Endereço (https://…)", 200, "url", true)] } },
  galeria: { rotulo: "Trabalhos realizados", dica: "Fotos do que você já fez", campos: [T("titulo", "Título", 40)],
    lista: { k: "itens", rotulo: "Fotos", max: 12, campos: [T("imagem", "Foto", 32, "imagem", true), T("legenda", "Legenda (opcional)", 80)] } },
  pedido: { rotulo: "Formulário de pedido", dica: "O cliente envia o pedido e você recebe no app", campos: [T("titulo", "Título", 40), T("texto", "Texto de apoio", 200, "area"), T("botao", "Texto do botão", 30)] },
  contato: { rotulo: "Contato", dica: "Onde e quando atende", campos: [T("titulo", "Título", 40), T("texto", "Texto", 200, "area"), T("endereco", "Região ou endereço", 120), T("horario", "Horário", 80)] },
  texto: { rotulo: "Texto livre", dica: "Título e parágrafo", campos: [T("titulo", "Título", 40), T("texto", "Texto", 1000, "area")] },
  botao: { rotulo: "Botão de orçamento", dica: "Chama você no WhatsApp", campos: [T("rotulo", "Texto do botão", 40)] },
  divisor: { rotulo: "Divisor", dica: "Linha para separar partes", campos: [] },
};
export const MAX_BLOCOS = 20;
export const RESERVADOS = ["api", "app", "admin", "v", "lp", "login", "entrar", "cadastro", "www", "suporte", "ajuda", "icons", "static", "assets", "sw", "manifest"];
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;

export const slugDe = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/, "");
export function validarSlug(s) {
  if (!SLUG_RE.test(s) || s.includes("--")) return "Use de 3 a 30 letras minúsculas, números ou hífen.";
  if (RESERVADOS.includes(s)) return "Este nome é reservado. Escolha outro.";
  return "";
}

// ---- cores ----
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (v) => "#" + v.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("");
export const misturar = (a, b, t) => { const A = rgb(a), B = rgb(b); return hex(A.map((x, i) => x + (B[i] - x) * t)); };
export function luz(h) {
  const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contraste(a, b) { const x = luz(a), y = luz(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
export const HEX_RE = /^#[0-9a-f]{6}$/i;

export function resolverTema(t = {}) {
  let p = PALETAS.find((x) => x.id === t.paleta);
  if (!p) {
    const escuro = t.base === "escuro";
    p = { fundo: escuro ? "#0b0c0e" : "#f6f7f8", texto: escuro ? "#f3f1ec" : "#111111", primaria: HEX_RE.test(t.cor || "") ? t.cor.toLowerCase() : "#0f766e", base: escuro ? "escuro" : "claro" };
  }
  const escuro = p.base === "escuro";
  const sobre = contraste("#ffffff", p.primaria) >= contraste("#111111", p.primaria) ? "#ffffff" : "#111111";
  return { fundo: p.fundo, texto: p.texto, primaria: p.primaria, sobre,
    cartao: escuro ? misturar(p.fundo, "#ffffff", 0.07) : "#ffffff",
    suave: misturar(p.texto, p.fundo, 0.38), borda: misturar(p.texto, p.fundo, 0.86),
    // cor usada para texto/ícones na cor primária sobre o fundo (garante leitura)
    destaque: contraste(p.primaria, p.fundo) >= 3 ? p.primaria : p.texto,
    contrasteBotao: contraste(sobre, p.primaria) };
}

// ---- modelos por nicho ----
const base = (tema, perfil, blocos) => ({ tema: { paleta: "mar", fonte: "moderna", cartao: "suave", grade: "lista", ...tema }, perfil: { nome: "", slogan: "", whatsapp: "", instagram: "", logo: "", ...perfil }, blocos });
const B = (tipo, o = {}) => ({ tipo, ...o });
const GAL = () => B("galeria", { titulo: "Trabalhos realizados", itens: [] });
const PED = () => B("pedido", { titulo: "Peça seu orçamento", texto: "Conte o que você precisa. Respondo pelo WhatsApp.", botao: "Enviar pedido" });
export const MODELOS = [
  { id: "branco", nome: "Em branco", dica: "Só a capa e o botão", fazer: () => base({}, {}, [B("capa", { titulo: "Seu nome ou negócio", subtitulo: "Diga em uma frase o que você faz.", botao: "Pedir orçamento" }), PED(), B("botao", { rotulo: "Pedir orçamento no WhatsApp" })]) },
  { id: "eletricista", nome: "Eletricista", dica: "Instalação e reparos", fazer: () => base({ paleta: "noite-ouro", fonte: "forte", cartao: "borda" }, {}, [
    B("capa", { titulo: "Eletricista de confiança", subtitulo: "Instalações, reparos e quadros de luz com segurança e garantia.", botao: "Pedir orçamento" }),
    B("servicos", { titulo: "O que eu faço", itens: [{ nome: "Troca de tomadas e interruptores", preco: "a combinar", descricao: "" }, { nome: "Instalação de chuveiro", preco: "a combinar", descricao: "" }, { nome: "Quadro de distribuição", preco: "a combinar", descricao: "" }] }),
    B("destaques", { titulo: "Por que me escolher", itens: [{ titulo: "Segurança", texto: "Trabalho seguindo as normas." }, { titulo: "Pontualidade", texto: "Combinou, eu chego." }, { titulo: "Garantia", texto: "Serviço com garantia por escrito." }] }),
    B("depoimentos", { titulo: "Clientes dizem", itens: [{ nome: "Nome do cliente", texto: "Escreva aqui um elogio real de um cliente." }] }),
    B("contato", { titulo: "Atendimento", texto: "Chame no WhatsApp para um orçamento sem compromisso.", endereco: "Sua cidade e região", horario: "Seg a sáb, 8h às 18h" }),
    GAL(), PED(), B("botao", { rotulo: "Pedir orçamento no WhatsApp" })]) },
  { id: "pintor", nome: "Pintor", dica: "Pintura e acabamento", fazer: () => base({ paleta: "laranja", fonte: "moderna", cartao: "suave", grade: "duas" }, {}, [
    B("capa", { titulo: "Pintura que valoriza seu espaço", subtitulo: "Residencial e comercial, com acabamento limpo e prazo cumprido.", botao: "Pedir orçamento" }),
    B("servicos", { titulo: "Serviços", itens: [{ nome: "Pintura interna", preco: "por m²", descricao: "" }, { nome: "Pintura externa", preco: "por m²", descricao: "" }, { nome: "Textura e grafiato", preco: "a combinar", descricao: "" }, { nome: "Massa corrida e reparos", preco: "a combinar", descricao: "" }] }),
    B("sobre", { titulo: "Sobre mim", texto: "Conte há quanto tempo trabalha, o tipo de obra que mais faz e como cuida da limpeza do local." }),
    B("faq", { titulo: "Dúvidas comuns", itens: [{ pergunta: "Quem compra a tinta?", resposta: "Posso incluir o material no orçamento ou você compra e eu aplico." }, { pergunta: "Quanto tempo leva?", resposta: "Depende do tamanho. Informo o prazo no orçamento." }] }),
    GAL(), PED(), B("botao", { rotulo: "Pedir orçamento no WhatsApp" })]) },
  { id: "diarista", nome: "Diarista e limpeza", dica: "Casas e escritórios", fazer: () => base({ paleta: "verde", fonte: "suave", cartao: "suave", grade: "cartoes" }, {}, [
    B("capa", { titulo: "Casa limpa, tempo livre", subtitulo: "Limpeza completa, diária ou pós-obra, com capricho e confiança.", botao: "Pedir orçamento" }),
    B("destaques", { titulo: "O que você recebe", itens: [{ titulo: "Capricho", texto: "Atenção aos detalhes." }, { titulo: "Confiança", texto: "Referências de clientes." }, { titulo: "Flexibilidade", texto: "Diária, semanal ou quinzenal." }] }),
    B("servicos", { titulo: "Serviços", itens: [{ nome: "Diária de limpeza", preco: "a combinar", descricao: "" }, { nome: "Limpeza pós-obra", preco: "a combinar", descricao: "" }, { nome: "Passar roupa", preco: "a combinar", descricao: "" }] }),
    B("contato", { titulo: "Onde atendo", texto: "", endereco: "Bairros que você atende", horario: "Seg a sex" }),
    GAL(), PED(), B("botao", { rotulo: "Pedir orçamento no WhatsApp" })]) },
  { id: "fotografo", nome: "Fotógrafo", dica: "Ensaios e eventos", fazer: () => base({ paleta: "grafite", fonte: "elegante", cartao: "reto", grade: "duas" }, {}, [
    B("capa", { titulo: "Momentos que ficam", subtitulo: "Ensaios, eventos e retratos com olhar cuidadoso.", botao: "Pedir orçamento" }),
    B("servicos", { titulo: "Ensaios e pacotes", itens: [{ nome: "Ensaio individual", preco: "a combinar", descricao: "Fotos tratadas e entregues online." }, { nome: "Cobertura de evento", preco: "a combinar", descricao: "" }] }),
    B("sobre", { titulo: "Meu olhar", texto: "Conte seu estilo, seus equipamentos e como é o dia do ensaio." }),
    B("links", { titulo: "Veja meu trabalho", itens: [] }),
    GAL(), PED(), B("botao", { rotulo: "Pedir orçamento no WhatsApp" })]) },
  { id: "beleza", nome: "Beleza e manicure", dica: "Unhas, cabelo, estética", fazer: () => base({ paleta: "rosa", fonte: "suave", cartao: "sombra", grade: "lista" }, {}, [
    B("capa", { titulo: "Realce sua beleza", subtitulo: "Atendimento com hora marcada e muito carinho.", botao: "Pedir orçamento" }),
    B("servicos", { titulo: "Tabela de preços", itens: [{ nome: "Mão", preco: "R$ 0", descricao: "" }, { nome: "Pé", preco: "R$ 0", descricao: "" }, { nome: "Mão e pé", preco: "R$ 0", descricao: "" }] }),
    B("depoimentos", { titulo: "Clientes felizes", itens: [{ nome: "Nome da cliente", texto: "Escreva aqui um elogio real." }] }),
    B("contato", { titulo: "Agende", texto: "Atendo com hora marcada.", endereco: "", horario: "" }),
    GAL(), PED(), B("botao", { rotulo: "Agendar pelo WhatsApp" })]) },
  { id: "mecanico", nome: "Mecânico", dica: "Oficina e manutenção", fazer: () => base({ paleta: "noite-azul", fonte: "tecnica", cartao: "borda" }, {}, [
    B("capa", { titulo: "Seu carro em boas mãos", subtitulo: "Revisão, freios, suspensão e diagnóstico honesto.", botao: "Pedir orçamento" }),
    B("servicos", { titulo: "Serviços", itens: [{ nome: "Revisão completa", preco: "a combinar", descricao: "" }, { nome: "Freios", preco: "a combinar", descricao: "" }, { nome: "Suspensão", preco: "a combinar", descricao: "" }] }),
    B("faq", { titulo: "Dúvidas", itens: [{ pergunta: "Faz orçamento antes?", resposta: "Sim. Só executo depois da sua aprovação." }] }),
    B("contato", { titulo: "Onde estou", texto: "", endereco: "Endereço da oficina", horario: "Seg a sex, 8h às 18h" }),
    GAL(), PED(), B("botao", { rotulo: "Pedir orçamento no WhatsApp" })]) },
];

// ---- saneamento (nunca confia no que veio de fora) ----
const limpa = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\r\n?/g, "\n").trim().slice(0, max);
const okUrl = (u) => { try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:" ? x.href.slice(0, 200) : ""; } catch { return ""; } };
const campoOk = (def, v) => { const t = limpa(v, def.max); if (def.tipo === "imagem") return /^[a-f0-9]{32}$/.test(t) ? t : ""; return def.tipo === "url" ? (t ? okUrl(t) : "") : def.tipo === "area" ? t : t.replace(/\n+/g, " "); };
const id8 = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (x) => (x % 36).toString(36)).join("");

export function sanear(c) {
  if (!c || typeof c !== "object" || Array.isArray(c)) throw new Error("Página inválida.");
  const t = c.tema || {}, p = c.perfil || {};
  const dentro = (lista, v, pad) => (lista.some((x) => x.id === v) ? v : pad);
  const tema = { paleta: t.paleta === "custom" ? "custom" : dentro(PALETAS, t.paleta, "mar"), fonte: dentro(FONTES, t.fonte, "moderna"), cartao: dentro(CARTOES, t.cartao, "suave"), grade: dentro(GRADES, t.grade, "lista") };
  if (tema.paleta === "custom") { tema.base = t.base === "escuro" ? "escuro" : "claro"; tema.cor = HEX_RE.test(t.cor || "") ? t.cor.toLowerCase() : "#0f766e"; }
  let fone = String(p.whatsapp ?? "").replace(/\D/g, ""); if ((fone.length === 12 || fone.length === 13) && fone.startsWith("55")) fone = fone.slice(2);
  if (fone && !/^[1-9][1-9]9?\d{8}$/.test(fone)) throw new Error("WhatsApp inválido. Informe com DDD, só números.");
  const insta = limpa(p.instagram, 40).replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/.*$/, "");
  if (insta && !/^[a-z0-9._]{1,30}$/i.test(insta)) throw new Error("Instagram inválido. Use só o nome de usuário.");
  const perfil = { nome: limpa(p.nome, 60).replace(/\n+/g, " "), slogan: limpa(p.slogan, 120).replace(/\n+/g, " "), whatsapp: fone, instagram: insta, logo: campoOk({ tipo: "imagem", max: 32 }, p.logo) };
  if (!Array.isArray(c.blocos)) throw new Error("Página inválida.");
  if (c.blocos.length > MAX_BLOCOS) throw new Error(`No máximo ${MAX_BLOCOS} blocos.`);
  const vistos = new Set();
  const blocos = c.blocos.map((b) => {
    const def = BLOCOS[b?.tipo]; if (!def) throw new Error("Bloco desconhecido.");
    let id = /^[a-z0-9]{4,12}$/.test(b.id || "") && !vistos.has(b.id) ? b.id : id8(); vistos.add(id);
    const o = { id, tipo: b.tipo };
    for (const f of def.campos) o[f.k] = campoOk(f, b[f.k]);
    if (def.lista) {
      const itens = (Array.isArray(b[def.lista.k]) ? b[def.lista.k] : []).slice(0, def.lista.max).map((it) => {
        const x = {}; for (const f of def.lista.campos) x[f.k] = campoOk(f, it?.[f.k]); return x;
      }).filter((x) => Object.values(x).some(Boolean) && def.lista.campos.every((f) => !f.obrig || x[f.k]));
      o[def.lista.k] = itens;
    }
    return o;
  });
  return { tema, perfil, blocos };
}
