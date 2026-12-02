import { supabase } from '@/integrations/supabase/client';
import { addDias } from './datas';
import { parseExtrato, caminhoArquivo } from './parsers';
import { conciliar, type LinhaC } from './regras';
import { encontrarFornecedorPorTextoExtrato } from '@/lib/fornecedores/match';

async function todas<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}
const buscarApelidos = () => todas<{ fornecedor_id: string; apelido_normalizado: string }>((a, b) =>
  supabase.from('fornecedor_apelidos').select('fornecedor_id, apelido_normalizado').order('id').range(a, b));

/** Reads a CSV as UTF-8, falling back to Windows-1252 (common in bank exports). */
export async function lerTexto(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const utf = new TextDecoder('utf-8').decode(buf);
  return utf.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(buf) : utf;
}

export interface ResultadoImportacao { origem: string; nome: string; novas: number; existentes: number; inicio: string; fim: string; situacoesIgnoradas: Record<string, number>; situacoesDesconhecidas: Record<string, number>; }

/** Cost value for matching = unit value × quantity (servicos_custos stores unit value). */
export const valorCusto = (c: { valor: number | string; quantidade?: number | string | null }) => Math.round(Number(c.valor) * Number(c.quantidade ?? 1) * 100) / 100;

export async function importarExtrato(file: File): Promise<ResultadoImportacao> {
  const parsed = parseExtrato(await lerTexto(file));
  if (!parsed.linhas.length) throw new Error(`${file.name}: nenhuma linha encontrada`);
  const path = caminhoArquivo(parsed.origem, parsed.periodoInicio, parsed.periodoFim);
  const up = await supabase.storage.from('extratos').upload(path, file, { upsert: true, contentType: 'text/csv' });
  if (up.error) throw up.error;
  const { data: arq, error } = await supabase.from('extratos_arquivos').insert({
    origem: parsed.origem, nome_original: file.name, storage_path: `extratos/${path}`,
    periodo_inicio: parsed.periodoInicio, periodo_fim: parsed.periodoFim, linhas_total: parsed.linhas.length,
  }).select('id').single();
  if (error) throw error;
  const apelidos = await buscarApelidos();
  const linhas = parsed.linhas.map(l => ({ ...l, fornecedor_id: encontrarFornecedorPorTextoExtrato(l.origem === 'stone' ? l.contraparte ?? '' : l.descricao, apelidos) }));
  const { data: r, error: e2 } = await supabase.rpc('importar_extrato_linhas', { p_arquivo_id: arq.id, p_linhas: linhas as never });
  if (e2) throw e2;
  const row = (r as { novas: number; existentes: number }[])[0];
  return { origem: parsed.origem, nome: file.name, novas: row?.novas ?? 0, existentes: row?.existentes ?? 0, inicio: parsed.periodoInicio, fim: parsed.periodoFim, situacoesIgnoradas: parsed.situacoesIgnoradas ?? {}, situacoesDesconhecidas: parsed.situacoesDesconhecidas ?? {} };
}

export interface VinculoExistente { ref_tipo: string; ref_id: string; criado_por: string; extrato_linha_id: string | null; extrato_linhas?: { data: string } | null }

/** Pure: lines to re-match and platform records already taken. Closed days are never touched and their records stay reserved. */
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
  const linhas: LinhaC[] = linhasDb.filter(l => l.status !== 'ignorado' && !manuais.has(l.id) && !fechadas.has(l.data)).map(l => ({ ...l, valor: Number(l.valor) }));
  return { linhas, usados };
}

/** Pure mirror of the final step of aplicar_conciliacao: 'conciliado' lines with no link go back to 'pendente'. */
export function reverterSemVinculo<T extends { id: string; data: string; status: string; pendencia_info?: unknown }>(linhas: T[], vinculadas: Set<string>, fechadas: Set<string>): T[] {
  return linhas.map(l => l.status === 'conciliado' && !vinculadas.has(l.id) && !fechadas.has(l.data)
    ? { ...l, status: 'pendente', pendencia_info: { motivo: 'registro da plataforma já vinculado a outra linha' } } : l);
}

/** Recomputes automatic matches for lines dated in [inicio, fim]; manual links and ignored lines are kept. */
export async function reprocessar(inicio: string, fim: string): Promise<{ conciliadas: number; pendentes: number }> {
  const ini = addDias(inicio, -5), end = addDias(fim, 5);
  const [linhasDb, vinculos, pagamentos, lancamentos, custos, apelidos, feriados] = await Promise.all([
    todas<any>((a, b) => supabase.from('extrato_linhas').select('id, origem, data, movimento, descricao, contraparte, valor, fornecedor_id, status').gte('data', inicio).lte('data', fim).order('id').range(a, b)),
    todas<any>((a, b) => supabase.from('conciliacao_vinculos').select('ref_tipo, ref_id, criado_por, extrato_linha_id, extrato_linhas(data)').order('id').range(a, b)),
    todas<any>((a, b) => supabase.from('servicos_pagamentos').select('id, tipo, valor, taxa_aplicada, data_pagamento').eq('pago', true).gte('data_pagamento', addDias(ini, -7)).lte('data_pagamento', end).order('id').range(a, b)),
    todas<any>((a, b) => supabase.from('financeiro_lancamentos').select('id, data, valor_realizado, fornecedor_id, financeiro_origens(nome)').eq('tipo', 'saida').gt('valor_realizado', 0).gte('data', ini).lte('data', end).order('id').range(a, b)),
    todas<any>((a, b) => supabase.from('servicos_custos').select('id, valor, quantidade, data_compra, fornecedor_id, forma_pagamento').neq('forma_pagamento', 'Dinheiro').gte('data_compra', ini).lte('data_compra', end).order('id').range(a, b)),
    buscarApelidos(),
    todas<any>((a, b) => supabase.from('feriados').select('data').order('data').range(a, b)),
  ]);
  const fechadasDb = await todas<{ data: string }>((a, b) => supabase.from('fechamentos_dia').select('data').eq('status', 'fechado').gte('data', ini).lte('data', end).order('data').range(a, b));
  const { linhas, usados } = prepararReprocesso(linhasDb, vinculos, inicio, fim, new Set(fechadasDb.map(f => f.data)));
  const r = conciliar({
    linhas, apelidos, usados, feriados: new Set(feriados.map((f: any) => f.data)),
    pagamentos: pagamentos.map(p => ({ ...p, valor: Number(p.valor), taxa_aplicada: Number(p.taxa_aplicada) })),
    lancamentos: lancamentos.filter(l => l.financeiro_origens?.nome !== 'Dinheiro').map(l => ({ id: l.id, data: l.data, valor_realizado: Number(l.valor_realizado), fornecedor_id: l.fornecedor_id })),
    custos: custos.map(c => ({ id: c.id, valor: valorCusto(c), data_compra: c.data_compra, fornecedor_id: c.fornecedor_id })),
  });
  const { error } = await supabase.rpc('aplicar_conciliacao', { p_data_inicio: inicio, p_data_fim: fim, p_linhas: r.linhas as never, p_vinculos: r.vinculos as never });
  if (error) throw error;
  return { conciliadas: r.linhas.filter(l => l.status === 'conciliado').length, pendentes: r.linhas.filter(l => l.status === 'pendente').length };
}

export async function vincularManual(linhaId: string | null, refTipo: string, refId: string, valor: number, regra = 'manual', motivo?: string) {
  const { error } = await supabase.from('conciliacao_vinculos').insert({ extrato_linha_id: linhaId, ref_tipo: refTipo, ref_id: refId, valor, regra, criado_por: 'manual', motivo: motivo ?? null });
  if (error) throw new Error(error.code === '23505' ? 'Este registro já está vinculado a outra linha' : error.message);
  if (linhaId) {
    const { error: e2 } = await supabase.from('extrato_linhas').update({ status: 'conciliado', regra_aplicada: regra, regra_quase: null, pendencia_info: null }).eq('id', linhaId);
    if (e2) throw e2;
  }
}
