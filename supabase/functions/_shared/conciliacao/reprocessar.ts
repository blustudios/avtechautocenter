import { addDias } from './datas.ts';
import { conciliar, type LinhaC } from './regras.ts';

/** Shared by the browser and the inter-extrato edge function; `db` is any supabase-js client. */
// deno-lint-ignore no-explicit-any
type Db = any;

export async function todas<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}
export const buscarApelidos = (db: Db) => todas<{ fornecedor_id: string; apelido_normalizado: string }>((a, b) =>
  db.from('fornecedor_apelidos').select('fornecedor_id, apelido_normalizado').order('id').range(a, b));

/** Cost value for matching = unit value × quantity (servicos_custos stores unit value). */
export const valorCusto = (c: { valor: number | string; quantidade?: number | string | null }) => Math.round(Number(c.valor) * Number(c.quantidade ?? 1) * 100) / 100;

export interface VinculoExistente { ref_tipo: string; ref_id: string; criado_por: string; extrato_linha_id: string | null; extrato_linhas?: { data: string } | null }

/** Pure: lines to re-match and platform records already taken. Closed days are never touched and their records stay reserved. */
// deno-lint-ignore no-explicit-any
export function prepararReprocesso(linhasDb: any[], vinculos: VinculoExistente[], inicio: string, fim: string, fechadas: Set<string>): { linhas: LinhaC[]; usados: Set<string> } {
  const dataV = (v: VinculoExistente) => v.extrato_linhas?.data;
  const noPeriodo = (v: VinculoExistente) => !!dataV(v) && dataV(v)! >= inicio && dataV(v)! <= fim;
  const usados = new Set<string>();
  const manuais = new Set<string>();
  for (const v of vinculos) {
    const fechado = !!dataV(v) && fechadas.has(dataV(v)!);
    if (v.criado_por === 'manual' || !noPeriodo(v) || fechado) usados.add(`${v.ref_tipo}:${v.ref_id}`);
    if (v.criado_por === 'manual' && v.extrato_linha_id) manuais.add(v.extrato_linha_id);
    if (v.criado_por === 'manual' && v.ref_tipo === 'extrato_linha') manuais.add(v.ref_id);
  }
  const linhas: LinhaC[] = linhasDb.filter(l => l.status !== 'ignorado' && !manuais.has(l.id) && !fechadas.has(l.data)).map(({ raw, ...l }) => ({ ...l, valor: Number(l.valor), meta: l.origem === 'stone_vendas' ? (raw ?? null) : null }));
  return { linhas, usados };
}

/** Pure mirror of the final step of aplicar_conciliacao: 'conciliado' lines with no link go back to 'pendente'. */
export function reverterSemVinculo<T extends { id: string; data: string; status: string; pendencia_info?: unknown }>(linhas: T[], vinculadas: Set<string>, fechadas: Set<string>): T[] {
  return linhas.map(l => l.status === 'conciliado' && !vinculadas.has(l.id) && !fechadas.has(l.data)
    ? { ...l, status: 'pendente', pendencia_info: { motivo: 'registro da plataforma já vinculado a outra linha' } } : l);
}

/** Recomputes automatic matches for lines dated in [inicio, fim]; manual links and ignored lines are kept. */
export async function reprocessarCom(db: Db, inicio: string, fim: string): Promise<{ conciliadas: number; pendentes: number }> {
  const ini = addDias(inicio, -5), end = addDias(fim, 5);
  // deno-lint-ignore no-explicit-any
  type R = any;
  const [linhasDb, vinculos, pagamentos, lancamentos, custos, apelidos, feriados] = await Promise.all([
    todas<R>((a, b) => db.from('extrato_linhas').select('id, origem, data, movimento, descricao, contraparte, valor, fornecedor_id, status, raw').gte('data', inicio).lte('data', fim).order('id').range(a, b)),
    todas<R>((a, b) => db.from('conciliacao_vinculos').select('ref_tipo, ref_id, criado_por, extrato_linha_id, extrato_linhas(data)').order('id').range(a, b)),
    todas<R>((a, b) => db.from('servicos_pagamentos').select('id, tipo, valor, taxa_aplicada, data_pagamento, servico_id, parcelas, maquininhas(nome), servicos(clientes(nome))').eq('pago', true).gte('data_pagamento', addDias(ini, -7)).lte('data_pagamento', end).order('id').range(a, b)),
    todas<R>((a, b) => db.from('financeiro_lancamentos').select('id, data, valor_realizado, fornecedor_id, financeiro_origens(nome)').eq('tipo', 'saida').gt('valor_realizado', 0).gte('data', ini).lte('data', end).order('id').range(a, b)),
    todas<R>((a, b) => db.from('servicos_custos').select('id, valor, quantidade, data_compra, fornecedor_id, forma_pagamento').neq('forma_pagamento', 'Dinheiro').gte('data_compra', ini).lte('data_compra', end).order('id').range(a, b)),
    buscarApelidos(db),
    todas<R>((a, b) => db.from('feriados').select('data').order('data').range(a, b)),
  ]);
  const abertos = await todas<R>((a, b) => db.from('financeiro_lancamentos').select('id, data, descricao, valor_previsto, valor_realizado, fornecedor_id, parcela_atual, parcela_total, fornecedores(nome)')
    .eq('tipo', 'saida').in('status_pagamento', ['a_pagar', 'agendado']).gte('data', addDias(inicio, -10)).lte('data', addDias(fim, 5)).order('id').range(a, b));
  const fechadasDb = await todas<{ data: string }>((a, b) => db.from('fechamentos_dia').select('data').eq('status', 'fechado').gte('data', ini).lte('data', end).order('data').range(a, b));
  const { data: cfg } = await db.from('config_integracoes').select('valor').eq('chave', 'stone_vendas_inicio').maybeSingle();
  const corteStone = typeof cfg?.valor === 'string' ? cfg.valor : null;
  const { linhas, usados } = prepararReprocesso(linhasDb, vinculos, inicio, fim, new Set(fechadasDb.map(f => f.data)));
  const r = conciliar({
    linhas, apelidos, usados, corteStone, feriados: new Set(feriados.map((f: R) => f.data)),
    pagamentos: pagamentos.map(({ servicos, maquininhas, ...p }: R) => ({ ...p, maquininha: maquininhas?.nome ?? null, cliente_nome: servicos?.clientes?.nome ?? null, valor: Number(p.valor), taxa_aplicada: Number(p.taxa_aplicada) })),
    lancamentos: lancamentos.filter((l: R) => l.financeiro_origens?.nome !== 'Dinheiro').map((l: R) => ({ id: l.id, data: l.data, valor_realizado: Number(l.valor_realizado), fornecedor_id: l.fornecedor_id })),
    abertos: abertos.filter((l: R) => !Number(l.valor_realizado)).map((l: R) => ({ id: l.id, data: l.data, descricao: l.descricao, valor_previsto: Number(l.valor_previsto),
      fornecedor_id: l.fornecedor_id, fornecedor_nome: l.fornecedores?.nome ?? null, parcela_atual: l.parcela_atual, parcela_total: l.parcela_total })),
    custos: custos.map((c: R) => ({ id: c.id, valor: valorCusto(c), data_compra: c.data_compra, fornecedor_id: c.fornecedor_id })),
  });
  const { error } = await db.rpc('aplicar_conciliacao', { p_data_inicio: inicio, p_data_fim: fim, p_linhas: r.linhas, p_vinculos: r.vinculos });
  if (error) throw error;
  return { conciliadas: r.linhas.filter(l => l.status === 'conciliado').length, pendentes: r.linhas.filter(l => l.status === 'pendente').length };
}
