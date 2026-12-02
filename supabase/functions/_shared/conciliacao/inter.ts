/** Pure helpers for the Banco Inter Banking v2 API (shared with the browser for tests). */

/** Rebuilds a valid PEM from multiline PEM, single-line PEM or base64 (of the PEM or of the DER body). */
export function normalizarPem(entrada: string, tipoPadrao: 'CERTIFICATE' | 'PRIVATE KEY'): string {
  let t = (entrada ?? '').trim().replace(/\\n/g, '\n');
  if (!t) throw new Error('Conteúdo vazio');
  if (!/-----BEGIN /.test(t)) {
    const b64 = t.replace(/\s+/g, '');
    try {
      const dec = atob(b64);
      if (/-----BEGIN /.test(dec)) t = dec.trim();
    } catch { /* not base64 of a PEM: treat as DER body */ }
  }
  let tipo: string = tipoPadrao;
  let corpo = t;
  const m = t.match(/-----BEGIN ([A-Z0-9 ]+?)-----([\s\S]*?)-----END \1-----/);
  if (m) { tipo = m[1]; corpo = m[2]; }
  corpo = corpo.replace(/[^A-Za-z0-9+/=]/g, '');
  if (!corpo) throw new Error('Conteúdo PEM inválido');
  const linhas = corpo.match(/.{1,64}/g)!.join('\n');
  return `-----BEGIN ${tipo}-----\n${linhas}\n-----END ${tipo}-----\n`;
}

export interface TransacaoInter {
  idTransacao?: string; dataEntrada?: string; dataTransacao?: string; tipoTransacao?: string; tipoOperacao?: string;
  valor?: string | number; titulo?: string; descricao?: string;
  detalhes?: Record<string, unknown> | null; [k: string]: unknown;
}
export interface LinhaInterApi {
  origem: 'inter'; data: string; hora: null; movimento: string; descricao: string; contraparte: null;
  valor: number; tarifa: number; saldo: number | null; chave_unica: string; ordem: number; raw: TransacaoInter;
}

const limpa = (s: unknown) => (typeof s === 'string' ? s : '').replace(/\s+/g, ' ').trim();
const sem = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const primeiro = (...v: unknown[]) => v.map(limpa).find(Boolean) ?? '';

function hashTexto(s: string): string {
  let h1 = 0x811c9dc5, h2 = 0;
  for (let i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619); h2 = (h2 * 31 + s.charCodeAt(i)) | 0; }
  return (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
}

/** Maps one API transaction to an extrato_linhas row using the same movimento/descricao as the CSV export. */
export function mapearTransacaoInter(t: TransacaoInter, ordem = 0): LinhaInterApi {
  const d = (t.detalhes ?? {}) as Record<string, unknown>;
  const tipo = sem(limpa(t.tipoTransacao));
  const titulo = limpa(t.titulo);
  const tituloN = sem(titulo);
  const credito = sem(limpa(t.tipoOperacao)) === 'c';
  const abs = Math.abs(Number(String(t.valor ?? '0').replace(',', '.')) || 0);
  const valor = Math.round((credito ? abs : -abs) * 100) / 100;
  const data = limpa(t.dataEntrada || t.dataTransacao).slice(0, 10);
  let movimento: string; let descricao: string;
  const tipoDet = sem(limpa(d.tipoDetalhe));
  if (tipo === 'pix' || /^pix/.test(tituloN)) {
    movimento = credito ? 'Pix recebido' : 'Pix enviado';
    descricao = credito ? primeiro(d.nomePagador, d.nomeEmpresaPagador, t.descricao) : primeiro(d.nomeRecebedor, d.nomeEmpresaRecebedor, t.descricao);
  } else if (/credito debitado/.test(tituloN) || /credito/.test(tipoDet) && /compra/.test(tipoDet)) {
    movimento = 'Compra - crédito debitado';
    descricao = primeiro(d.estabelecimento, t.descricao);
  } else if (/compra/.test(tituloN) || /compra|debito/.test(tipoDet) || d.estabelecimento) {
    movimento = 'Compra no débito';
    descricao = primeiro(d.estabelecimento, t.descricao);
  } else if (tipo === 'pagamento' || tipo === 'boleto_cobranca' || /pagamento/.test(tituloN)) {
    movimento = /efetuad/.test(tituloN) ? 'Pagamento efetuado' : /titulo/.test(tituloN) || d.codBarras || tipo === 'boleto_cobranca' ? 'Pagamento de Título' : 'Pagamento efetuado';
    descricao = primeiro(d.nomeBeneficiario, d.nomeRecebedor, d.nomeEmpresa, d.detalheDescricao, t.descricao);
  } else {
    movimento = titulo || limpa(t.tipoTransacao) || (credito ? 'Crédito' : 'Débito');
    descricao = primeiro(t.descricao, d.nomeRecebedor, d.nomePagador);
  }
  const id = limpa(t.idTransacao) || `h${hashTexto(JSON.stringify([data, t.tipoTransacao, t.tipoOperacao, t.valor, t.titulo, t.descricao]))}`;
  return { origem: 'inter', data, hora: null, movimento, descricao, contraparte: null, valor, tarifa: 0, saldo: null, chave_unica: `inter-api|${id}`, ordem, raw: t };
}

/** CSV import: Inter lines on/after the API cutover are covered by the API and dropped. */
export function filtrarViradaInter<T extends { origem: string; data: string }>(linhas: T[], virada: string | null): { linhas: T[]; ignoradas: number } {
  if (!virada) return { linhas, ignoradas: 0 };
  const ok = linhas.filter(l => l.origem !== 'inter' || l.data < virada);
  return { linhas: ok, ignoradas: linhas.length - ok.length };
}
