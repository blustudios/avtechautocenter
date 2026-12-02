import { supabase } from '@/integrations/supabase/client';
import { parseExtrato, caminhoArquivo } from './parsers';
import { reprocessarCom, buscarApelidos as buscarApelidosDb } from '../../../supabase/functions/_shared/conciliacao/reprocessar.ts';
import { filtrarViradaInter } from '../../../supabase/functions/_shared/conciliacao/inter.ts';
import { encontrarFornecedorPorTextoExtrato } from '@/lib/fornecedores/match';

const buscarApelidos = () => buscarApelidosDb(supabase);

/** Reads a CSV as UTF-8, falling back to Windows-1252 (common in bank exports). */
export async function lerTexto(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const utf = new TextDecoder('utf-8').decode(buf);
  return utf.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(buf) : utf;
}

export interface ResultadoImportacao { origem: string; nome: string; novas: number; existentes: number; inicio: string; fim: string; situacoesIgnoradas: Record<string, number>; situacoesDesconhecidas: Record<string, number>; ignoradasApi: number; }

export async function buscarViradaInter(): Promise<string | null> {
  const { data } = await supabase.from('config_integracoes').select('valor').eq('chave', 'inter_api_inicio').maybeSingle();
  return typeof data?.valor === 'string' ? data.valor : null;
}


export async function importarExtrato(file: File): Promise<ResultadoImportacao> {
  const parsed = parseExtrato(await lerTexto(file));
  if (!parsed.linhas.length) throw new Error(`${file.name}: nenhuma linha encontrada`);
  const virada = parsed.origem === 'inter' ? await buscarViradaInter() : null;
  const filtro = filtrarViradaInter(parsed.linhas, virada);
  if (!filtro.linhas.length) throw new Error(`${file.name}: ${filtro.ignoradas} linhas ignoradas: período coberto pela API`);
  parsed.linhas = filtro.linhas;
  const ds = parsed.linhas.map(l => l.data).sort();
  parsed.periodoInicio = ds[0]; parsed.periodoFim = ds[ds.length - 1];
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
  return { origem: parsed.origem, nome: file.name, novas: row?.novas ?? 0, existentes: row?.existentes ?? 0, inicio: parsed.periodoInicio, fim: parsed.periodoFim, situacoesIgnoradas: parsed.situacoesIgnoradas ?? {}, situacoesDesconhecidas: parsed.situacoesDesconhecidas ?? {}, ignoradasApi: filtro.ignoradas };
}

export { prepararReprocesso, reverterSemVinculo, valorCusto, type VinculoExistente } from '../../../supabase/functions/_shared/conciliacao/reprocessar.ts';

/** Recomputes automatic matches for lines dated in [inicio, fim]; manual links and ignored lines are kept. */
export const reprocessar = (inicio: string, fim: string) => reprocessarCom(supabase, inicio, fim);

export async function vincularManual(linhaId: string | null, refTipo: string, refId: string, valor: number, regra = 'manual', motivo?: string) {
  const { error } = await supabase.from('conciliacao_vinculos').insert({ extrato_linha_id: linhaId, ref_tipo: refTipo, ref_id: refId, valor, regra, criado_por: 'manual', motivo: motivo ?? null });
  if (error) throw new Error(error.code === '23505' ? 'Este registro já está vinculado a outra linha' : error.message);
  if (linhaId) {
    const { error: e2 } = await supabase.from('extrato_linhas').update({ status: 'conciliado', regra_aplicada: regra, regra_quase: null, pendencia_info: null }).eq('id', linhaId);
    if (e2) throw e2;
  }
}
