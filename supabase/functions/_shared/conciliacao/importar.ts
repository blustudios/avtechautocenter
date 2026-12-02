import { parseExtrato, caminhoArquivo } from './parsers.ts';
import { filtrarViradaInter } from './inter.ts';
import { buscarApelidos } from './reprocessar.ts';
import { encontrarFornecedorPorTextoExtrato } from './match.ts';

// deno-lint-ignore no-explicit-any
type Db = any;

/** UTF-8 with Windows-1252 fallback (common in bank exports). */
export function decodificarCsv(bytes: Uint8Array | ArrayBuffer): string {
  const utf = new TextDecoder('utf-8').decode(bytes);
  return utf.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(bytes) : utf;
}

export interface ResultadoImportacao { origem: string; nome: string; novas: number; existentes: number; inicio: string; fim: string; situacoesIgnoradas: Record<string, number>; situacoesDesconhecidas: Record<string, number>; ignoradasApi: number; }

export async function buscarViradaInter(db: Db): Promise<string | null> {
  const { data } = await db.from('config_integracoes').select('valor').eq('chave', 'inter_api_inicio').maybeSingle();
  return typeof data?.valor === 'string' ? data.valor : null;
}

/** Single import path for browser upload and e-mail: parse → Inter cut-over → storage → extratos_arquivos → importar_extrato_linhas. */
export async function importarTextoExtrato(db: Db, p: { texto: string; nome: string; conteudo: Blob | Uint8Array; createdBy?: string | null }): Promise<ResultadoImportacao> {
  const parsed = parseExtrato(p.texto);
  if (!parsed.linhas.length) throw new Error(`${p.nome}: nenhuma linha encontrada`);
  const virada = parsed.origem === 'inter' ? await buscarViradaInter(db) : null;
  const filtro = filtrarViradaInter(parsed.linhas, virada);
  if (!filtro.linhas.length) throw new Error(`${p.nome}: ${filtro.ignoradas} linhas ignoradas: período coberto pela API`);
  parsed.linhas = filtro.linhas;
  const ds = parsed.linhas.map(l => l.data).sort();
  parsed.periodoInicio = ds[0]; parsed.periodoFim = ds[ds.length - 1];
  const path = caminhoArquivo(parsed.origem, parsed.periodoInicio, parsed.periodoFim);
  const up = await db.storage.from('extratos').upload(path, p.conteudo, { upsert: true, contentType: 'text/csv' });
  if (up.error) throw up.error;
  const ins: Record<string, unknown> = {
    origem: parsed.origem, nome_original: p.nome, storage_path: `extratos/${path}`,
    periodo_inicio: parsed.periodoInicio, periodo_fim: parsed.periodoFim, linhas_total: parsed.linhas.length,
  };
  if (p.createdBy !== undefined) ins.created_by = p.createdBy;
  const { data: arq, error } = await db.from('extratos_arquivos').insert(ins).select('id').single();
  if (error) throw error;
  const apelidos = await buscarApelidos(db);
  const linhas = parsed.linhas.map(l => ({ ...l, fornecedor_id: encontrarFornecedorPorTextoExtrato(l.origem === 'stone' ? l.contraparte ?? '' : l.descricao, apelidos) }));
  const { data: r, error: e2 } = await db.rpc('importar_extrato_linhas', { p_arquivo_id: arq.id, p_linhas: linhas });
  if (e2) throw e2;
  const row = (r as { novas: number; existentes: number }[])[0];
  return { origem: parsed.origem, nome: p.nome, novas: row?.novas ?? 0, existentes: row?.existentes ?? 0, inicio: parsed.periodoInicio, fim: parsed.periodoFim, situacoesIgnoradas: parsed.situacoesIgnoradas ?? {}, situacoesDesconhecidas: parsed.situacoesDesconhecidas ?? {}, ignoradasApi: filtro.ignoradas };
}
