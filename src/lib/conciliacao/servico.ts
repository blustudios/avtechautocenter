import { supabase } from '@/integrations/supabase/client';
import { reprocessarCom } from '../../../supabase/functions/_shared/conciliacao/reprocessar.ts';
import { decodificarCsv, importarTextoExtrato, buscarViradaInter as buscarViradaDb, type ResultadoImportacao } from '../../../supabase/functions/_shared/conciliacao/importar.ts';

export type { ResultadoImportacao };

/** Reads a CSV as UTF-8, falling back to Windows-1252 (common in bank exports). */
export async function lerTexto(file: File): Promise<string> {
  return decodificarCsv(await file.arrayBuffer());
}

export const buscarViradaInter = () => buscarViradaDb(supabase);

export async function importarExtrato(file: File): Promise<ResultadoImportacao> {
  return importarTextoExtrato(supabase, { texto: await lerTexto(file), nome: file.name, conteudo: file });
}

export { prepararReprocesso, reverterSemVinculo, valorCusto, type VinculoExistente } from '../../../supabase/functions/_shared/conciliacao/reprocessar.ts';

/** Recomputes automatic matches for lines dated in [inicio, fim]; manual links and ignored lines are kept. */
export const reprocessar = (inicio: string, fim: string) => reprocessarCom(supabase, inicio, fim);

/** Several manual links of one line in a single group (one insert = all or nothing). */
export async function vincularManualVarios(linhaId: string, refs: { ref_tipo: string; ref_id: string; valor: number }[], regra = 'manual') {
  const grupo = crypto.randomUUID();
  const { error } = await supabase.from('conciliacao_vinculos').insert(refs.map(r => ({ grupo, extrato_linha_id: linhaId, ref_tipo: r.ref_tipo, ref_id: r.ref_id, valor: r.valor, regra, criado_por: 'manual' })));
  if (error) throw new Error(error.code === '23505' ? 'Um dos registros já está vinculado a outra linha' : error.message);
  const { error: e2 } = await supabase.from('extrato_linhas').update({ status: 'conciliado', regra_aplicada: regra, regra_quase: null, pendencia_info: null }).eq('id', linhaId);
  if (e2) throw e2;
}

export async function vincularManual(linhaId: string | null, refTipo: string, refId: string, valor: number, regra = 'manual', motivo?: string) {
  const { error } = await supabase.from('conciliacao_vinculos').insert({ extrato_linha_id: linhaId, ref_tipo: refTipo, ref_id: refId, valor, regra, criado_por: 'manual', motivo: motivo ?? null });
  if (error) throw new Error(error.code === '23505' ? 'Este registro já está vinculado a outra linha' : error.message);
  if (linhaId) {
    const { error: e2 } = await supabase.from('extrato_linhas').update({ status: 'conciliado', regra_aplicada: regra, regra_quase: null, pendencia_info: null }).eq('id', linhaId);
    if (e2) throw e2;
  }
}
