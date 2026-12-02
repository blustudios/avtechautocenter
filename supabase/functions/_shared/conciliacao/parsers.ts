import { brParaISO } from './datas.ts';

export type OrigemExtrato = 'inter' | 'stone';
export interface LinhaExtratoParsed {
  origem: OrigemExtrato;
  data: string;
  hora: string | null;
  movimento: string;
  descricao: string;
  contraparte: string | null;
  valor: number;
  tarifa: number;
  saldo: number | null;
  chave_unica: string;
  /** Higher = later inside the file (files list newest first). */
  ordem: number;
}
export interface ExtratoParsed { origem: OrigemExtrato; linhas: LinhaExtratoParsed[]; periodoInicio: string; periodoFim: string;
  /** Stone only: rows skipped by failure status, and imported rows with an unrecognized status. */
  situacoesIgnoradas?: Record<string, number>; situacoesDesconhecidas?: Record<string, number>; }

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const SIT_OK = new Set(['', 'finished', 'recebida', 'recebido', 'enviado', 'enviada', 'concluida', 'concluido', 'pago', 'paga']);
const SIT_FALHA = new Set(['failed', 'canceled', 'cancelled', 'cancelada', 'cancelado', 'estornada', 'estornado', 'recusada', 'recusado', 'rejeitada', 'rejeitado', 'pendente', 'processando', 'pending', 'processing', 'refused', 'rejected', 'reversed']);
export function classificarSituacaoStone(sit: string): 'ok' | 'falha' | 'desconhecida' {
  const n = semAcento(sit);
  return SIT_OK.has(n) ? 'ok' : SIT_FALHA.has(n) ? 'falha' : 'desconhecida';
}

/** "R$ 1.234,56", "-8.332,35", "Grátis" → number */
export function numeroBR(s: string | undefined | null): number {
  if (!s) return 0;
  const t = s.replace(/R\$/g, '').replace(/\s/g, '').trim();
  if (!t || !/\d/.test(t)) return 0;
  return Number(t.replace(/\./g, '').replace(',', '.'));
}
const limpa = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

export function detectarOrigem(texto: string): OrigemExtrato | null {
  if (/Data Lan[çc]amento\s*;\s*Hist[óo]rico/i.test(texto)) return 'inter';
  if (/Movimenta[çc][ãa]o\s*,\s*Tipo\s*,\s*Valor/i.test(texto)) return 'stone';
  return null;
}

/** Minimal RFC4180 CSV line splitter. */
export function splitCSV(line: string, sep = ','): string[] {
  const out: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const periodo = (linhas: LinhaExtratoParsed[]) => {
  const ds = linhas.map(l => l.data).sort();
  return { periodoInicio: ds[0] ?? '', periodoFim: ds[ds.length - 1] ?? '' };
};

export function parseInter(texto: string): ExtratoParsed {
  const rows = texto.split(/\r?\n/);
  const h = rows.findIndex(r => /^\s*Data Lan[çc]amento\s*;/i.test(r));
  if (h < 0) throw new Error('Cabeçalho do extrato Inter não encontrado');
  const dados = rows.slice(h + 1).filter(r => /^\s*\d{2}\/\d{2}\/\d{4}\s*;/.test(r));
  const linhas = dados.map((r, i) => {
    const [d, hist, desc, valor, saldo] = r.split(';');
    const data = brParaISO(d);
    const movimento = limpa(hist), descricao = limpa(desc);
    const v = numeroBR(valor), s = saldo?.trim() ? numeroBR(saldo) : null;
    return {
      origem: 'inter' as const, data, hora: null, movimento, descricao, contraparte: null,
      valor: v, tarifa: 0, saldo: s, ordem: dados.length - i,
      chave_unica: `inter|${data}|${movimento}|${descricao}|${v.toFixed(2)}|${s === null ? '' : s.toFixed(2)}`,
    };
  });
  return { origem: 'inter', linhas, ...periodo(linhas) };
}

export function parseStone(texto: string): ExtratoParsed {
  const rows = texto.split(/\r?\n/).filter(r => r.trim());
  const h = rows.findIndex(r => /^\s*"?Movimenta[çc][ãa]o/i.test(r));
  if (h < 0) throw new Error('Cabeçalho do extrato Stone não encontrado');
  const head = splitCSV(rows[h]).map(c => limpa(c).toLowerCase());
  const col = (n: string) => head.indexOf(n);
  const iMov = col('movimentação'), iTipo = col('tipo'), iValor = col('valor'), iDepois = col('saldo depois'),
    iTarifa = col('tarifa'), iData = col('data'), iHora = col('horário'), iSit = col('situação'),
    iDest = col('destino'), iOrig = col('origem'), iDesc = col('descrição');
  const dados = rows.slice(h + 1).map(r => splitCSV(r)).filter(c => c.length > 6 && /\d{2}\/\d{2}\/\d{4}/.test(c[iData] ?? ''));
  const linhas: LinhaExtratoParsed[] = [];
  const situacoesIgnoradas: Record<string, number> = {}, situacoesDesconhecidas: Record<string, number> = {};
  dados.forEach((c, i) => {
    const sit = iSit >= 0 ? limpa(c[iSit]) : '';
    const cls = classificarSituacaoStone(sit);
    if (cls === 'falha') { situacoesIgnoradas[sit] = (situacoesIgnoradas[sit] ?? 0) + 1; return; }
    if (cls === 'desconhecida') situacoesDesconhecidas[sit] = (situacoesDesconhecidas[sit] ?? 0) + 1;
    const [d, hm] = limpa(c[iData]).split(' ');
    const data = brParaISO(d);
    const movimento = limpa(c[iMov]);
    const tipo = limpa(c[iTipo]);
    const abs = Math.abs(numeroBR(c[iValor]));
    const valor = /^d[ée]bito/i.test(movimento) ? -abs : abs;
    const hora = limpa(c[iHora]) || hm || null;
    const contraparte = limpa(valor < 0 ? c[iDest] : c[iOrig]) || limpa(c[iDesc]) || null;
    linhas.push({
      origem: 'stone', data, hora, movimento, descricao: tipo, contraparte,
      valor, tarifa: Math.abs(numeroBR(c[iTarifa])), saldo: iDepois >= 0 && c[iDepois]?.trim() ? numeroBR(c[iDepois]) : null,
      ordem: dados.length - i,
      chave_unica: `stone|${data}|${hora ?? ''}|${tipo}|${valor.toFixed(2)}`,
    });
  });
  return { origem: 'stone', linhas, ...periodo(linhas), situacoesIgnoradas, situacoesDesconhecidas };
}

export function parseExtrato(texto: string): ExtratoParsed {
  const origem = detectarOrigem(texto);
  if (origem === 'inter') return parseInter(texto);
  if (origem === 'stone') return parseStone(texto);
  throw new Error('Formato de extrato não reconhecido (esperado Inter ou Stone)');
}

/** extratos/AAAA-MM/ExtratoInter_DDMMAAAA[_a_DDMMAAAA].csv — month = month of the final date. */
export function caminhoArquivo(origem: OrigemExtrato, inicio: string, fim: string): string {
  const br = (d: string) => d.slice(8, 10) + d.slice(5, 7) + d.slice(0, 4);
  const nome = `Extrato${origem === 'inter' ? 'Inter' : 'Stone'}_${br(inicio)}${inicio === fim ? '' : `_a_${br(fim)}`}.csv`;
  return `${fim.slice(0, 7)}/${nome}`;
}
