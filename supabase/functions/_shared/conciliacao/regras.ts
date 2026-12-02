import { diffDias, proximoDiaUtil } from './datas.ts';
import { encontrarFornecedorPorTextoExtrato, normalizarTexto, type ApelidoExtrato } from './match.ts';

export type RefTipo = 'servico_pagamento' | 'lancamento' | 'servico_custo' | 'caixa_movimento' | 'extrato_linha';
export interface LinhaC {
  id: string; origem: 'inter' | 'stone'; data: string; movimento: string; descricao: string;
  contraparte: string | null; valor: number; fornecedor_id: string | null;
}
export interface PagamentoC { id: string; tipo: string; valor: number; taxa_aplicada: number; data_pagamento: string | null; }
export interface LancamentoC { id: string; data: string; valor_realizado: number; fornecedor_id: string | null; }
export interface AbertoC {
  id: string; data: string; descricao: string; valor_previsto: number; fornecedor_id: string | null;
  fornecedor_nome?: string | null; parcela_atual?: number | null; parcela_total?: number | null;
}
export interface CustoC { id: string; valor: number; data_compra: string | null; fornecedor_id: string | null; }
export interface VinculoC { grupo: string; extrato_linha_id: string; ref_tipo: RefTipo; ref_id: string; valor: number; regra: string; }
export interface LinhaResultado {
  id: string; status: 'pendente' | 'conciliado'; regra_aplicada: string | null;
  regra_quase: string | null; pendencia_info: Record<string, unknown> | null; fornecedor_id: string | null;
}
export interface EntradaConciliacao {
  linhas: LinhaC[];
  pagamentos: PagamentoC[];
  lancamentos: LancamentoC[];
  custos: CustoC[];
  /** Open expense entries (a_pagar/agendado, no realized value) for rule i. */
  abertos?: AbertoC[];
  apelidos: ApelidoExtrato[];
  feriados: Set<string>;
  /** "ref_tipo:ref_id" already linked elsewhere (manual links, other periods). */
  usados?: Set<string>;
  novoId?: () => string;
}

export const TOLERANCIA_CARTAO = 0.05;
export const TIPOS_CARTAO = ['Débito', 'Crédito à vista', 'Crédito Parcelado'];
const cents = (v: number) => Math.round(v * 100);
const igual = (a: number, b: number) => cents(a) === cents(b);
const r2 = (v: number) => Math.round(v * 100) / 100;

export const isTransferenciaStone = (l: LinhaC) => l.origem === 'stone' && l.valor < 0 && normalizarTexto(l.descricao) === 'pix';
export const isPixRecebidoInter = (l: LinhaC) => l.origem === 'inter' && normalizarTexto(l.movimento) === 'pix recebido';
export const isAvTech = (l: LinhaC) => normalizarTexto(l.descricao).includes('av tech');
export const isPixMaquina = (l: LinhaC) => l.origem === 'stone' && l.valor > 0 && normalizarTexto(l.descricao) === 'transacao';
export const isCartaoStone = (l: LinhaC) => l.origem === 'stone' && l.valor > 0 &&
  ['recebivel de cartao', 'transferencia entre contas stone'].includes(normalizarTexto(l.descricao));
export const valorLiquido = (p: PagamentoC) => p.valor * (1 - (p.taxa_aplicada || 0) / 100);

/** Pure reconciliation: applies rules a–g in order, never reusing a platform record (rule h). */
export function conciliar(e: EntradaConciliacao): { vinculos: VinculoC[]; linhas: LinhaResultado[] } {
  let seq = 0;
  const novoId = e.novoId ?? (() => globalThis.crypto?.randomUUID?.() ?? `g-${++seq}`);
  const usados = new Set(e.usados ?? []);
  const vinculos: VinculoC[] = [];
  const res = new Map<string, LinhaResultado>();
  for (const l of e.linhas) {
    const texto = l.origem === 'stone' ? (l.contraparte ?? '') : l.descricao;
    res.set(l.id, { id: l.id, status: 'pendente', regra_aplicada: null, regra_quase: null, pendencia_info: null,
      fornecedor_id: l.fornecedor_id ?? encontrarFornecedorPorTextoExtrato(texto, e.apelidos) });
  }
  const livre = (l: LinhaC) => res.get(l.id)!.status === 'pendente';
  const usar = (t: RefTipo, id: string) => usados.add(`${t}:${id}`);
  const usado = (t: RefTipo, id: string) => usados.has(`${t}:${id}`);
  /** Links N lines ↔ M records in one group: refs go on the first line, extra lines reference themselves. */
  const vincular = (ls: LinhaC[], refs: { tipo: RefTipo; id: string; valor: number }[], regra: string) => {
    const grupo = novoId();
    refs.forEach(r => { usar(r.tipo, r.id); vinculos.push({ grupo, extrato_linha_id: ls[0].id, ref_tipo: r.tipo, ref_id: r.id, valor: r2(r.valor), regra }); });
    ls.slice(1).forEach(l => { usar('extrato_linha', l.id); vinculos.push({ grupo, extrato_linha_id: l.id, ref_tipo: 'extrato_linha', ref_id: l.id, valor: r2(l.valor), regra }); });
    ls.forEach(l => Object.assign(res.get(l.id)!, { status: 'conciliado', regra_aplicada: regra, regra_quase: null, pendencia_info: null }));
  };
  const quase = (l: LinhaC, regra: string, info: Record<string, unknown>) => {
    const r = res.get(l.id)!; if (r.status === 'pendente' && !r.regra_quase) { r.regra_quase = regra; r.pendencia_info = info; }
  };
  const maisPerto = <T,>(arr: T[], data: (x: T) => string, alvo: string) =>
    [...arr].sort((a, b) => Math.abs(diffDias(data(a), alvo)) - Math.abs(diffDias(data(b), alvo)))[0];
  const pags = e.pagamentos.filter(p => p.data_pagamento);

  // a. Internal transfer Stone Pix out ↔ Inter Pix in from Av Tech, same value and day.
  for (const s of e.linhas.filter(l => isTransferenciaStone(l) && livre(l))) {
    const i = e.linhas.find(l => livre(l) && isPixRecebidoInter(l) && isAvTech(l) && l.data === s.data && igual(l.valor, -s.valor));
    if (i) { vincular([s], [{ tipo: 'extrato_linha', id: i.id, valor: i.valor }], 'transferencia_interna'); Object.assign(res.get(i.id)!, { status: 'conciliado', regra_aplicada: 'transferencia_interna' }); }
  }

  // b/d. Pix ↔ payment of the given type, same value, ±1 day.
  const regraPix = (filtro: (l: LinhaC) => boolean, tipo: string, regra: string) => {
    for (const l of e.linhas.filter(x => filtro(x) && livre(x))) {
      const cand = pags.filter(p => p.tipo === tipo && !usado('servico_pagamento', p.id) && igual(p.valor, l.valor));
      const ok = cand.filter(p => Math.abs(diffDias(p.data_pagamento!, l.data)) <= 1);
      if (ok.length) { const p = maisPerto(ok, x => x.data_pagamento!, l.data); vincular([l], [{ tipo: 'servico_pagamento', id: p.id, valor: p.valor }], regra); }
      else if (cand.length) { const p = maisPerto(cand, x => x.data_pagamento!, l.data); quase(l, `${regra}_data_diferente`, { pagamento_id: p.id, data_pagamento: p.data_pagamento }); }
    }
  };
  regraPix(isPixMaquina, 'Pix Máquina', 'pix_maquininha');

  // c. Cards: Stone settlement lines of day D ↔ card payments whose next business day is D (net of fees).
  const cartoesPorDia = new Map<string, LinhaC[]>();
  e.linhas.filter(l => isCartaoStone(l) && livre(l)).forEach(l => cartoesPorDia.set(l.data, [...(cartoesPorDia.get(l.data) ?? []), l]));
  for (const [dia, ls] of cartoesPorDia) {
    const esperados = pags.filter(p => TIPOS_CARTAO.includes(p.tipo) && !usado('servico_pagamento', p.id) && proximoDiaUtil(p.data_pagamento!, e.feriados) === dia);
    const recebido = ls.reduce((s, l) => s + l.valor, 0);
    const esperado = esperados.reduce((s, p) => s + valorLiquido(p), 0);
    if (esperados.length && Math.abs(recebido - esperado) <= TOLERANCIA_CARTAO + 1e-9) {
      vincular(ls, esperados.map(p => ({ tipo: 'servico_pagamento' as const, id: p.id, valor: valorLiquido(p) })), 'cartoes');
    } else {
      const info = { recebido: r2(recebido), esperado: r2(esperado), diferenca: r2(recebido - esperado),
        pagamentos: esperados.map(p => ({ id: p.id, tipo: p.tipo, valor: p.valor, liquido: r2(valorLiquido(p)), data_pagamento: p.data_pagamento })) };
      ls.forEach(l => quase(l, 'cartoes', info));
    }
  }

  regraPix(l => isPixRecebidoInter(l) && !isAvTech(l), 'Pix CNPJ', 'pix_inter');

  // e. Inter outflow ↔ expense entry, same value, −3/+5 days; prefer the alias supplier, then closest date.
  const janela = (linha: string, ref: string | null) => { if (!ref) return false; const d = diffDias(linha, ref); return d >= -3 && d <= 5; };
  const saidas = () => e.linhas.filter(l => l.origem === 'inter' && l.valor < 0 && livre(l));
  const escolherLanc = (l: LinhaC, valor: number, forn: string | null) => {
    const ok = e.lancamentos.filter(x => !usado('lancamento', x.id) && igual(x.valor_realizado, valor) && janela(l.data, x.data));
    const pref = forn ? ok.filter(x => x.fornecedor_id === forn) : [];
    return pref.length ? maisPerto(pref, x => x.data, l.data) : ok.length ? maisPerto(ok, x => x.data, l.data) : undefined;
  };
  for (const l of saidas()) {
    const forn = res.get(l.id)!.fornecedor_id;
    const x = escolherLanc(l, -l.valor, forn);
    if (x) vincular([l], [{ tipo: 'lancamento', id: x.id, valor: x.valor_realizado }], 'lancamento');
  }

  // f. Inter outflow ↔ one service cost, or 2–4 costs of the alias supplier, in the same window.
  for (const l of saidas()) {
    const alvo = cents(-l.valor);
    const disp = e.custos.filter(c => !usado('servico_custo', c.id) && janela(l.data, c.data_compra));
    const um = disp.filter(c => cents(c.valor) === alvo);
    if (um.length) { const c = maisPerto(um, x => x.data_compra!, l.data); vincular([l], [{ tipo: 'servico_custo', id: c.id, valor: c.valor }], 'custo'); continue; }
    const forn = res.get(l.id)!.fornecedor_id;
    if (!forn) continue;
    const doForn = disp.filter(c => c.fornecedor_id === forn).slice(0, 20);
    const combo = acharCombinacao(doForn.map(c => cents(c.valor)), alvo, 2, 4);
    if (combo) vincular([l], combo.map(i => ({ tipo: 'servico_custo' as const, id: doForn[i].id, valor: doForn[i].valor })), 'custo_soma');
  }

  // g. Several outflows of the same supplier on the same day summing to one expense entry.
  const grupos = new Map<string, LinhaC[]>();
  saidas().forEach(l => { const f = res.get(l.id)!.fornecedor_id; if (f) { const k = `${l.data}|${f}`; grupos.set(k, [...(grupos.get(k) ?? []), l]); } });
  for (const [k, ls] of grupos) {
    if (ls.length < 2) continue;
    const forn = k.split('|')[1];
    const total = -ls.reduce((s, l) => s + l.valor, 0);
    const x = escolherLanc(ls[0], total, forn);
    if (x) vincular(ls, [{ tipo: 'lancamento', id: x.id, valor: x.valor_realizado }], 'agrupamento');
  }

  // i. Remaining Inter outflows ↔ open instalments/bills: suggestion only, never linked or paid automatically.
  const principais = new Set<string>();
  for (const l of saidas()) {
    const cands = sugerirParcelas(l, e.abertos ?? [], res.get(l.id)!.fornecedor_id, id => principais.has(id) || usado('lancamento', id));
    if (!cands.length) continue;
    principais.add(cands[0].id);
    Object.assign(res.get(l.id)!, { regra_quase: 'parcela_em_aberto', pendencia_info: { candidatos: cands.slice(0, 5).map(c => ({
      lancamento_id: c.id, descricao: c.descricao, data: c.data, valor_previsto: c.valor_previsto,
      parcela: c.parcela_atual && c.parcela_total ? `${c.parcela_atual}/${c.parcela_total}` : null, fornecedor: c.fornecedor_nome ?? null })) } });
  }

  // Near misses for the remaining outflows: same supplier entry in the window with a different value.
  for (const l of saidas()) {
    const forn = res.get(l.id)!.fornecedor_id;
    if (!forn) continue;
    const x = e.lancamentos.find(y => !usado('lancamento', y.id) && y.fornecedor_id === forn && janela(l.data, y.data));
    if (x) quase(l, 'lancamento_valor_diferente', { lancamento_id: x.id, valor: x.valor_realizado, data: x.data });
  }

  return { vinculos, linhas: [...res.values()] };
}

export const TOLERANCIA_PARCELA = 0.05;
/** Rule i candidates: |previsto − |valor|| ≤ 0,05, entry date in [linha−10, linha+5]; alias supplier first, then date, then value distance. */
export function sugerirParcelas(l: LinhaC, abertos: AbertoC[], forn: string | null, excluir: (id: string) => boolean = () => false): AbertoC[] {
  const v = Math.abs(l.valor);
  return abertos.filter(x => { const d = diffDias(x.data, l.data);
    return !excluir(x.id) && Math.abs(x.valor_previsto - v) <= TOLERANCIA_PARCELA + 1e-9 && d >= -10 && d <= 5; })
    .sort((a, b) => (Number(b.fornecedor_id === forn && !!forn) - Number(a.fornecedor_id === forn && !!forn))
      || Math.abs(diffDias(a.data, l.data)) - Math.abs(diffDias(b.data, l.data))
      || Math.abs(a.valor_previsto - v) - Math.abs(b.valor_previsto - v));
}

/** Mirror of the origin inference in marcar_parcela_paga. */
export function origemPorMovimento(movimento: string): string | null {
  const m = normalizarTexto(movimento);
  if (m.startsWith('pagamento de titulo')) return 'Boleto Agendado Inter PJ';
  if (m.startsWith('pix enviado')) return 'PIX Inter PJ';
  if (m.startsWith('compra no debito') || m.startsWith('compra credito debitado')) return 'Débito Inter PJ';
  return null;
}

/** Indices of k (min..max) values summing exactly to alvo (all in cents). */
export function acharCombinacao(valores: number[], alvo: number, min: number, max: number): number[] | null {
  const rec = (start: number, rest: number, pick: number[]): number[] | null => {
    if (rest === 0 && pick.length >= min) return pick;
    if (pick.length === max || rest <= 0) return null;
    for (let i = start; i < valores.length; i++) { const r = rec(i + 1, rest - valores[i], [...pick, i]); if (r) return r; }
    return null;
  };
  return rec(0, alvo, []);
}
