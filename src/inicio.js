import { json, hojeBR } from "./util.js";
import { SQL_ENT, SQL_SAI } from "./financeiro.js";

// Tudo o que a tela inicial precisa, numa chamada só (todas as contas vêm do banco, filtradas pelo negócio da sessão).
export async function rotaInicio(db, s) {
  const neg = s.negocio_id, hoje = hojeBR(), mes = hoje.slice(0, 7), de = mes + "-01";
  const um = (sql, ...b) => db.prepare(sql).bind(...b).first();
  const [agendaHoje, amanha, saldo, mm, atrasadas, venc7, enviados, vencendo, semCobranca, rascunhos, pedidos, andamento] = await Promise.all([
    db.prepare("SELECT e.id,e.tipo,e.titulo,e.hora,e.duracao_min,e.cliente_nome,e.local,e.servico_id,(SELECT sv.status FROM servicos sv WHERE sv.id=e.servico_id) sv_status FROM agenda_eventos e WHERE e.negocio_id=? AND e.data=? AND e.status='agendado' ORDER BY e.hora LIMIT 20").bind(neg, hoje).all(),
    um("SELECT COUNT(*) n FROM agenda_eventos WHERE negocio_id=? AND data=? AND status='agendado' AND tipo='servico'", neg, hojeBR(1)),
    um("SELECT COALESCE(SUM(CASE tipo WHEN 'entrada' THEN valor_centavos ELSE -valor_centavos END),0) v FROM lancamentos WHERE negocio_id=?", neg),
    um(`SELECT COALESCE(${SQL_ENT},0) ent, COALESCE(${SQL_SAI},0) sai FROM lancamentos WHERE negocio_id=? AND data>=? AND data<=?`, neg, de, hoje),
    db.prepare("SELECT tipo, COUNT(*) qtd, COALESCE(SUM(valor_centavos),0) total FROM contas WHERE negocio_id=? AND status='aberta' AND vencimento<? GROUP BY tipo").bind(neg, hoje).all(),
    um("SELECT COUNT(*) qtd, COALESCE(SUM(valor_centavos),0) total FROM contas WHERE negocio_id=? AND tipo='receber' AND status='aberta' AND vencimento>=? AND vencimento<=?", neg, hoje, hojeBR(7)),
    um("SELECT COUNT(*) qtd, COALESCE(SUM(total_centavos),0) total FROM orcamentos WHERE negocio_id=? AND status='enviado' AND validade>=?", neg, hoje),
    um("SELECT COUNT(*) qtd FROM orcamentos WHERE negocio_id=? AND status='enviado' AND validade>=? AND validade<=?", neg, hoje, hojeBR(3)),
    um("SELECT COUNT(*) qtd, COALESCE(SUM(total_centavos),0) total FROM orcamentos o WHERE negocio_id=? AND status='aprovado' AND NOT EXISTS (SELECT 1 FROM contas c WHERE c.negocio_id=o.negocio_id AND c.orcamento_id=o.id AND c.status<>'cancelada')", neg),
    um("SELECT COUNT(*) qtd FROM orcamentos WHERE negocio_id=? AND status='rascunho'", neg),
    um("SELECT COUNT(*) qtd FROM pedidos_orcamento WHERE negocio_id=? AND status='novo'", neg),
    db.prepare("SELECT id,codigo,titulo,cliente_nome,valor_combinado_centavos,atualizado_em,(SELECT COUNT(*) FROM servico_custos c WHERE c.servico_id=servicos.id) custos,(SELECT COALESCE(SUM(real_centavos),0) FROM servico_custos c WHERE c.servico_id=servicos.id) gasto_centavos FROM servicos WHERE negocio_id=? AND status='andamento' ORDER BY atualizado_em DESC LIMIT 5").bind(neg).all(),
  ]);
  const [a, n] = mes.split("-").map(Number), t = a * 12 + (n - 1) - 5, ini = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}-01`;
  const serie = (await db.prepare(`SELECT substr(data,1,7) mes, COALESCE(${SQL_ENT},0) ent, COALESCE(${SQL_SAI},0) sai FROM lancamentos WHERE negocio_id=? AND data>=? AND data<=? GROUP BY substr(data,1,7)`).bind(neg, ini, hoje).all()).results;
  const pega = (t) => atrasadas.results.find(x => x.tipo === t) || { qtd: 0, total: 0 };
  return json({ hoje, mes, agenda: { hoje: agendaHoje.results, amanha: amanha.n },
    financeiro: { saldo_centavos: saldo.v, entradas_centavos: mm.ent, saidas_centavos: mm.sai, resultado_centavos: mm.ent - mm.sai, serie, a_receber_7_dias: venc7, atrasadas_receber: pega("receber"), atrasadas_pagar: pega("pagar") },
    orcamentos: { aguardando: enviados, vencendo_3_dias: vencendo.qtd, aprovados_sem_cobranca: semCobranca, rascunhos: rascunhos.qtd }, pedidos_novos: pedidos.qtd, atendimentos: andamento.results });
}
