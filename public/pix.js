// Pix "copia e cola" (BR Code estático com valor). Usado pela tela e pela página do cliente.
const sem = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ]/g, "").toUpperCase().trim();
const campo = (id, v) => id + String(v.length).padStart(2, "0") + v;
export function crc16(txt) {                       // CRC-16/CCITT-FALSE, como pede o Banco Central
  let c = 0xFFFF;
  for (let i = 0; i < txt.length; i++) { c ^= txt.charCodeAt(i) << 8; for (let b = 0; b < 8; b++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; }
  return c.toString(16).toUpperCase().padStart(4, "0");
}
export function pixPayload({ chave, nome, cidade, valorCentavos = 0 }) {
  const conta = campo("00", "br.gov.bcb.pix") + campo("01", chave);
  const corpo = campo("00", "01") + campo("01", "12") + campo("26", conta) + campo("52", "0000") + campo("53", "986")
    + (valorCentavos > 0 ? campo("54", (valorCentavos / 100).toFixed(2)) : "") + campo("58", "BR")
    + campo("59", (sem(nome) || "RECEBEDOR").slice(0, 25)) + campo("60", (sem(cidade) || "BRASIL").slice(0, 15)) + campo("62", campo("05", "***")) + "6304";
  return corpo + crc16(corpo);
}
