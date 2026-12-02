import { brParaISO } from './datas.ts';

export type OrigemExtrato = 'inter' | 'stone' | 'stone_vendas';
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
  /** Stone sales report: structured metadata (forma, bandeira, parcelas, bruto, liquido, taxa_real…). */
  raw?: Record<string, unknown> | null;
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
  const cab = semAcento(texto.slice(0, 2000));
  if (cab.includes('identificador da cobranca') && cab.includes('valor bruto')) return 'stone_vendas';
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

/** "1.090,000000" → 1090 (Stone sales report decimals). */
const numVenda = (s: string | undefined) => numeroBR(s);
const FORMA_ROTULO: Record<string, string> = { credito: 'Crédito', debito: 'Débito', 'debito pre-pago': 'Débito Pré-pago', 'pix qrcode': 'Pix QRcode' };
export const rotuloForma = (forma: string) => FORMA_ROTULO[semAcento(forma)] ?? forma;

/** Stone "relatório de vendas": one sale per line, dated by authorization; value = updated gross amount. */
export function parseStoneVendas(texto: string): ExtratoParsed {
  const rows = texto.replace(/^\uFEFF/, '').split(/\r?\n/).filter(r => r.trim());
  const h = rows.findIndex(r => semAcento(r).includes('identificador da cobranca'));
  if (h < 0) throw new Error('Cabeçalho do relatório de vendas Stone não encontrado');
  const head = splitCSV(rows[h], ';').map(c => semAcento(limpa(c)));
  const col = (n: string) => head.indexOf(n);
  const ix = {
    cob: col('identificador da cobranca'), data: col('data da autorizacao'), serie: col('numero de serie'), cartao: col('numero do cartao'),
    forma: col('forma de pagamento'), bandeira: col('bandeira'), parcelas: col('numero de parcelas'), bruto: col('valor bruto'),
    estornado: col('valor estornado'), atual: col('valor bruto atualizado'), dVenda: col('desconto de venda'), dAnt: col('desconto de antecipacao'),
    dUni: col('desconto unificado'), liquido: col('valor liquido'), status: col('ultimo status'), trans: col('identificador da transacao'),
  };
  const dados = rows.slice(h + 1).map(r => splitCSV(r, ';')).filter(c => /\d{2}\/\d{2}\/\d{4}/.test(c[ix.data] ?? '') && limpa(c[ix.cob]));
  const linhas: LinhaExtratoParsed[] = dados.map((c, i) => {
    const [d, hora] = limpa(c[ix.data]).split(' ');
    const data = brParaISO(d);
    const forma = limpa(c[ix.forma]), bandeira = limpa(c[ix.bandeira]);
    const parcelas = Math.max(1, Number(limpa(c[ix.parcelas])) || 1);
    const bruto = numVenda(c[ix.bruto]), atual = ix.atual >= 0 ? numVenda(c[ix.atual]) : bruto;
    const desconto = Math.abs(numVenda(c[ix.dVenda])) + Math.abs(numVenda(c[ix.dAnt])) + Math.abs(numVenda(c[ix.dUni]));
    const liquido = numVenda(c[ix.liquido]);
    const final = limpa(c[ix.cartao]).replace(/\D/g, '').slice(-4);
    const rot = rotuloForma(forma);
    const ehCartao = !semAcento(forma).startsWith('pix');
    const descricao = ehCartao ? [rot, bandeira, parcelas >= 2 ? `${parcelas}x` : '', final ? `•${final}` : ''].filter(Boolean).join(' ') : rot;
    const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
    return {
      origem: 'stone_vendas' as const, data, hora: hora || null, movimento: 'Venda', descricao, contraparte: null,
      valor: Math.round(atual * 100) / 100, tarifa: Math.round(desconto * 100) / 100, saldo: null, ordem: dados.length - i,
      chave_unica: `stone-venda|${limpa(c[ix.cob])}`,
      raw: {
        forma, bandeira: bandeira || null, parcelas, bruto: r6(bruto), bruto_atualizado: r6(atual), estornado: r6(numVenda(c[ix.estornado])),
        desconto: r6(desconto), liquido: r6(liquido), taxa_real: bruto ? Math.round(desconto / bruto * 1e6) / 1e4 : 0,
        hora: hora || null, serie: limpa(c[ix.serie]) || null, final_cartao: final || null, status: limpa(c[ix.status]) || null,
        id_cobranca: limpa(c[ix.cob]), id_transacao: limpa(c[ix.trans]) || null,
      },
    };
  });
  return { origem: 'stone_vendas', linhas, ...periodo(linhas) };
}

export function parseExtrato(texto: string): ExtratoParsed {
  const origem = detectarOrigem(texto);
  if (origem === 'inter') return parseInter(texto);
  if (origem === 'stone') return parseStone(texto);
  if (origem === 'stone_vendas') return parseStoneVendas(texto);
  throw new Error('Formato de extrato não reconhecido (esperado Inter ou Stone)');
}

/** extratos/AAAA-MM/ExtratoInter_DDMMAAAA[_a_DDMMAAAA].csv — month = month of the final date. */
export function caminhoArquivo(origem: OrigemExtrato, inicio: string, fim: string): string {
  const br = (d: string) => d.slice(8, 10) + d.slice(5, 7) + d.slice(0, 4);
  const nome = `${origem === 'stone_vendas' ? 'VendasStone' : `Extrato${origem === 'inter' ? 'Inter' : 'Stone'}`}_${br(inicio)}${inicio === fim ? '' : `_a_${br(fim)}`}.csv`;
  return `${fim.slice(0, 7)}/${nome}`;
}
