// Confere o tipo pelo CONTEÚDO (não pelo nome) e remove metadados (EXIF, GPS, comentários). Só JPEG e PNG:
// o app converte para um desses antes de enviar. Lança Error com mensagem em português.
const eq = (u, i, bytes) => bytes.every((b, k) => u[i + k] === b);

export function tipoPorBytes(u) {
  if (u.length > 12 && eq(u, 0, [0xff, 0xd8, 0xff])) return "jpeg";
  if (u.length > 33 && eq(u, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  return null;
}

const MANTER_JPEG = new Set([0xe0, 0xe2, 0xee]);   // JFIF, perfil de cor, Adobe (necessário em CMYK)
function limparJpeg(u) {
  const saida = [u.subarray(0, 2)];
  let i = 2;
  while (i < u.length) {
    if (u[i] !== 0xff) throw new Error("Imagem corrompida.");
    while (u[i] === 0xff) i++;
    const m = u[i++];
    if (m === 0xd9) { saida.push(Uint8Array.of(0xff, 0xd9)); return Buffer.concat(saida); }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { saida.push(Uint8Array.of(0xff, m)); continue; }
    if (i + 2 > u.length) throw new Error("Imagem corrompida.");
    const len = (u[i] << 8) | u[i + 1];
    if (len < 2 || i + len > u.length) throw new Error("Imagem corrompida.");
    if (m === 0xda) { saida.push(Uint8Array.of(0xff, m), u.subarray(i)); return Buffer.concat(saida); }   // dados da imagem: copia o resto
    const guardar = !((m >= 0xe1 && m <= 0xef && !MANTER_JPEG.has(m)) || m === 0xfe);
    if (guardar) saida.push(Uint8Array.of(0xff, m), u.subarray(i, i + len));
    i += len;
  }
  throw new Error("Imagem corrompida.");
}

const MANTER_PNG = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "sRGB", "gAMA", "cHRM"]);
function limparPng(u) {
  const saida = [u.subarray(0, 8)];
  let i = 8, fim = false;
  while (i + 12 <= u.length) {
    const len = ((u[i] << 24) | (u[i + 1] << 16) | (u[i + 2] << 8) | u[i + 3]) >>> 0;
    const tipo = String.fromCharCode(u[i + 4], u[i + 5], u[i + 6], u[i + 7]);
    if (i + 12 + len > u.length) throw new Error("Imagem corrompida.");
    if (MANTER_PNG.has(tipo)) saida.push(u.subarray(i, i + 12 + len));
    i += 12 + len;
    if (tipo === "IEND") { fim = true; break; }
  }
  if (!fim) throw new Error("Imagem corrompida.");
  return Buffer.concat(saida);
}

export function limparImagem(u8, tiposAceitos = ["jpeg", "png"]) {
  const t = tipoPorBytes(u8);
  if (!t || !tiposAceitos.includes(t)) throw new Error("Envie uma foto JPG ou PNG.");
  return { tipo: t, bytes: t === "jpeg" ? limparJpeg(u8) : limparPng(u8) };
}
