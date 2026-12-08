// Como o prestador recebe (aparece no orçamento do cliente), controle do MEI e avaliação.
import { json, HttpError, lerJson, texto, whatsapp, email, hojeBR } from "./util.js";
import { SQL_ENT } from "./financeiro.js";

const TIPOS_PIX = ["cpf", "cnpj", "telefone", "email", "aleatoria"], CONTAS = ["", "corrente", "poupanca", "pagamento"];
const digitos = v => String(v ?? "").replace(/\D/g, "");
export function chavePix(tipo, v) {
  const t = String(v ?? "").trim();
  if (tipo === "cpf") { const d = digitos(t); if (d.length !== 11) throw new HttpError("CPF: informe os 11 números."); return d; }
  if (tipo === "cnpj") { const d = digitos(t); if (d.length !== 14) throw new HttpError("CNPJ: informe os 14 números."); return d; }
  if (tipo === "telefone") return "+55" + whatsapp(t);
  if (tipo === "email") return email(t);
  if (tipo === "aleatoria") { if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)) throw new HttpError("Chave aleatória: cole o código inteiro (formato 8-4-4-4-12)."); return t.toLowerCase(); }
  throw new HttpError("Escolha o tipo da chave Pix.");
}
const link = (v, rotulo) => { const t = String(v ?? "").trim(); if (!t) return ""; let u; try { u = new URL(t); } catch { throw new HttpError(`${rotulo}: link inválido.`); } if (u.protocol !== "https:" || t.length > 300) throw new HttpError(`${rotulo}: use um link https.`); return t; };
const VAZIO = { pix_tipo: "", pix_chave: "", pix_nome: "", pix_cidade: "", banco: "", agencia: "", conta: "", conta_tipo: "", titular: "", documento: "", link_pagamento: "", instrucoes: "", link_avaliacao: "", mei_ativo: 0, mei_abertura: "" };
export const lerRecebimento = async (db, neg) => (await db.prepare("SELECT * FROM recebimento WHERE negocio_id=?").bind(neg).first()) || { negocio_id: neg, ...VAZIO };
// só o que o cliente pode ver
export const recebimentoPublico = async (db, neg) => {
  const r = await lerRecebimento(db, neg);
  if (!r.pix_chave && !r.conta && !r.link_pagamento) return null;
  return { pix_chave: r.pix_chave, pix_tipo: r.pix_tipo, pix_nome: r.pix_nome, pix_cidade: r.pix_cidade, banco: r.banco, agencia: r.agencia, conta: r.conta, conta_tipo: r.conta_tipo, titular: r.titular, documento: r.documento, link_pagamento: r.link_pagamento, instrucoes: r.instrucoes };
};

export async function rotasRecebimento(req, db, s, p) {
  const neg = s.negocio_id;
  if (p === "/api/recebimento" && req.method === "GET") { const { negocio_id, atualizado_em, ...r } = await lerRecebimento(db, neg); return json(r); }
  if (p === "/api/recebimento" && req.method === "PUT") {
    const b = await lerJson(req), tipo = String(b.pix_tipo ?? ""), chave = String(b.pix_chave ?? "").trim();
    if (tipo && !TIPOS_PIX.includes(tipo)) throw new HttpError("Tipo de chave Pix inválido.");
    const conta_tipo = String(b.conta_tipo ?? ""); if (!CONTAS.includes(conta_tipo)) throw new HttpError("Tipo de conta inválido.");
    const abertura = String(b.mei_abertura ?? ""); if (abertura && !/^\d{4}-\d{2}-\d{2}$/.test(abertura)) throw new HttpError("Data de abertura inválida.");
    const v = {
      pix_tipo: chave ? tipo : "", pix_chave: chave ? chavePix(tipo, chave) : "", pix_nome: texto(b.pix_nome, 25, false, "Nome do recebedor"), pix_cidade: texto(b.pix_cidade, 15, false, "Cidade"),
      banco: texto(b.banco, 60, false, "Banco"), agencia: texto(b.agencia, 12, false, "Agência"), conta: texto(b.conta, 20, false, "Conta"), conta_tipo,
      titular: texto(b.titular, 80, false, "Titular"), documento: texto(b.documento, 18, false, "CPF/CNPJ"), link_pagamento: link(b.link_pagamento, "Link de pagamento"),
      instrucoes: texto(b.instrucoes, 300, false, "Instruções"), link_avaliacao: link(b.link_avaliacao, "Link de avaliação"), mei_ativo: b.mei_ativo ? 1 : 0, mei_abertura: abertura };
    if (v.pix_chave && (!v.pix_nome || !v.pix_cidade)) throw new HttpError("Com chave Pix, informe o nome do recebedor e a cidade (vão no código Pix).");
    const cols = Object.keys(v);
    await db.prepare(`INSERT INTO recebimento(negocio_id,${cols.join(",")},atualizado_em) VALUES(?,${cols.map(() => "?").join(",")},strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ON CONFLICT(negocio_id) DO UPDATE SET ${cols.map(c => c + "=excluded." + c).join(",")},atualizado_em=excluded.atualizado_em`).bind(neg, ...cols.map(c => v[c])).run();
    return json({ ok: true });
  }
  if (p === "/api/mei" && req.method === "GET") {
    const r = await lerRecebimento(db, neg), ano = Number(hojeBR().slice(0, 4));
    const t = await db.prepare(`SELECT COALESCE(${SQL_ENT},0) v FROM lancamentos WHERE negocio_id=? AND data BETWEEN ? AND ?`).bind(neg, `${ano}-01-01`, `${ano}-12-31`).first();
    return json({ ativo: !!r.mei_ativo, abertura: r.mei_abertura, ano, mes: Number(hojeBR().slice(5, 7)), hoje: hojeBR(), faturado_centavos: t.v });
  }
  throw new HttpError("Não encontrado.", 404);
}
