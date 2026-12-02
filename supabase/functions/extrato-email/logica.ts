import { detectarOrigem } from '../_shared/conciliacao/parsers.ts';
import { decodificarCsv, type ResultadoImportacao } from '../_shared/conciliacao/importar.ts';

export const MAX_ANEXOS = 5;
export const MAX_BYTES = 5 * 1024 * 1024;
const TIPOS_OK = new Set(['text/csv', 'application/vnd.ms-excel', 'text/plain', 'application/csv', 'text/comma-separated-values']);

export interface AnexoPostmark { Name?: string; Content?: string; ContentType?: string; ContentLength?: number }
export interface PayloadPostmark { FromFull?: { Email?: string }; From?: string; Subject?: string; MessageID?: string; Date?: string; Attachments?: AnexoPostmark[] }

async function digest(s: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
}
/** Constant-time compare via SHA-256 digests (length is not leaked). */
export async function iguaisTempoConstante(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

export async function autenticarBasic(header: string | null, usuario?: string, senha?: string): Promise<boolean> {
  if (!usuario || !senha || !header?.startsWith('Basic ')) return false;
  let dec: string;
  try { dec = atob(header.slice(6).trim()); } catch { return false; }
  const i = dec.indexOf(':'); if (i < 0) return false;
  const okU = await iguaisTempoConstante(dec.slice(0, i), usuario);
  const okS = await iguaisTempoConstante(dec.slice(i + 1), senha);
  return okU && okS;
}

export const listaRemetentes = (env?: string) => (env ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
export const remetentePermitido = (email: string | undefined, env?: string) => !!email && listaRemetentes(env).includes(email.trim().toLowerCase());

export function base64ParaBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export type AnexoTriado = { nome: string; aceito: true; bytes: Uint8Array; texto: string } | { nome: string; aceito: false; motivo: string };

/** Accepts only CSV attachments (by extension or MIME) that look like an Inter/Stone statement. */
export function triarAnexos(anexos: AnexoPostmark[] = []): AnexoTriado[] {
  return anexos.map((a, i): AnexoTriado => {
    const nome = a.Name || `anexo-${i + 1}`;
    if (i >= MAX_ANEXOS) return { nome, aceito: false, motivo: `limite de ${MAX_ANEXOS} anexos` };
    const tipo = (a.ContentType ?? '').split(';')[0].trim().toLowerCase();
    if (!nome.toLowerCase().endsWith('.csv') && !TIPOS_OK.has(tipo)) return { nome, aceito: false, motivo: 'não é CSV' };
    if (!a.Content) return { nome, aceito: false, motivo: 'anexo vazio' };
    let bytes: Uint8Array;
    try { bytes = base64ParaBytes(a.Content); } catch { return { nome, aceito: false, motivo: 'conteúdo inválido' }; }
    if (bytes.length > MAX_BYTES || (a.ContentLength ?? 0) > MAX_BYTES) return { nome, aceito: false, motivo: 'maior que 5 MB' };
    const texto = decodificarCsv(bytes);
    if (!detectarOrigem(texto)) return { nome, aceito: false, motivo: 'CSV não reconhecido como extrato Inter ou Stone' };
    return { nome, aceito: true, bytes, texto };
  });
}

export interface Deps {
  env: { usuario?: string; senha?: string; remetentes?: string };
  /** Inserts the run; returns null when this MessageID was already processed. */
  registrar(row: Record<string, unknown>): Promise<string | null>;
  atualizar(id: string, patch: Record<string, unknown>): Promise<void>;
  importar(a: { nome: string; texto: string; bytes: Uint8Array }): Promise<ResultadoImportacao>;
  reprocessar(inicio: string, fim: string): Promise<unknown>;
  agora?: () => string;
}

export interface Resposta { status: number; body: Record<string, unknown> }

export async function tratarWebhook(authHeader: string | null, payload: PayloadPostmark | null, d: Deps): Promise<Resposta> {
  if (!(await autenticarBasic(authHeader, d.env.usuario, d.env.senha))) return { status: 401, body: { ok: false, error: 'Unauthorized' } };
  const agora = d.agora ?? (() => new Date().toISOString());
  const remetente = (payload?.FromFull?.Email ?? payload?.From ?? '').trim().toLowerCase();
  const assunto = payload?.Subject ?? '';
  const messageId = payload?.MessageID?.trim() || null;
  const anexos = payload?.Attachments ?? [];
  const base = { remetente, assunto, data_email: payload?.Date ?? null, anexos_qtd: anexos.length };
  const permitido = remetentePermitido(remetente, d.env.remetentes);
  const id = await d.registrar({
    integracao: 'email', acao: 'importar', message_id: messageId, inicio: agora(),
    status: permitido ? 'processando' : 'rejeitado', fim: permitido ? null : agora(),
    mensagem_erro: permitido ? null : 'rejeitado: remetente', detalhes: { ...base, arquivos: [] },
  });
  if (id === null) return { status: 200, body: { ok: true, duplicado: true } };
  if (!permitido) return { status: 200, body: { ok: false, status: 'rejeitado' } };

  const arquivos: Record<string, unknown>[] = [];
  const erros: string[] = [];
  let ini: string | null = null, fim: string | null = null, novas = 0, existentes = 0;
  for (const a of triarAnexos(anexos)) {
    if (a.aceito === false) { arquivos.push({ nome: a.nome, status: 'ignorado', motivo: a.motivo }); continue; }
    try {
      const r = await d.importar(a as { nome: string; texto: string; bytes: Uint8Array });
      novas += r.novas; existentes += r.existentes;
      if (!ini || r.inicio < ini) ini = r.inicio;
      if (!fim || r.fim > fim) fim = r.fim;
      arquivos.push({ nome: a.nome, status: 'ok', origem: r.origem, periodo_inicio: r.inicio, periodo_fim: r.fim, novas: r.novas, existentes: r.existentes, situacoes_ignoradas: r.situacoesIgnoradas, situacoes_desconhecidas: r.situacoesDesconhecidas, ignoradas_virada: r.ignoradasApi });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
      erros.push(`${a.nome}: ${msg}`);
      arquivos.push({ nome: a.nome, status: 'erro', erro: msg });
    }
  }
  if (ini && fim) {
    try { await d.reprocessar(ini, fim); } catch (e) { erros.push(`Conciliação: ${e instanceof Error ? e.message : 'falhou'}`); }
  }
  const importados = arquivos.filter(a => a.status === 'ok').length;
  if (!importados && !erros.length) erros.push('Nenhum anexo CSV de extrato encontrado');
  const status = erros.length ? 'erro' : 'ok';
  await d.atualizar(id, { status, fim: agora(), periodo_inicio: ini, periodo_fim: fim, linhas_novas: novas, linhas_existentes: existentes, mensagem_erro: erros.join(' | ') || null, detalhes: { ...base, arquivos } });
  return { status: 200, body: { ok: status === 'ok', status, importados, novas, existentes } };
}
