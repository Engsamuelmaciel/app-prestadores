// Prepara a foto NO APARELHO antes de enviar: reduz o tamanho (carrega mais rápido, gasta menos internet)
// e, como é redesenhada, perde EXIF/GPS. O servidor confere e limpa de novo.
export async function prepararImagem(file, { max = 1600, png = false } = {}) {
  if (!file || !/^image\//.test(file.type)) throw new Error("Escolha uma foto (JPG ou PNG).");
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error("Não consegui abrir esta foto. Tente outra em JPG ou PNG."); }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext("2d");
  if (!png) { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  const blob = await new Promise((ok) => c.toBlob(ok, png ? "image/png" : "image/jpeg", 0.82));
  if (!blob) throw new Error("Não consegui preparar esta foto.");
  return blob;
}
