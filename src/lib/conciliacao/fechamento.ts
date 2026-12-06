import { addDias, diffDias, diaSemana } from './datas';

export type StatusDia = 'sem_extrato' | 'pendente' | 'conciliado' | 'fechado';
/** A day can be closed when no open pendency remains (ignored ones carry a reason and do not count). */
export const podeFecharDia = (pendenciasAbertas: number, status: StatusDia) => status !== 'fechado' && pendenciasAbertas === 0;
export const diferencaDinheiro = (contado: number, sistema: number) => Math.round((contado - sistema) * 100) / 100;

/** Days after the last closed day up to today that are still not closed. */
export function diasSemFechamento(fechados: string[], hoje: string, primeiroDia?: string): { qtd: number; desde: string | null } {
  const ult = [...fechados].sort().pop();
  const inicio = ult ? addDias(ult, 1) : primeiroDia;
  if (!inicio || inicio > hoje) return { qtd: 0, desde: null };
  const set = new Set(fechados);
  let qtd = 0;
  for (let d = inicio; diffDias(hoje, d) >= 0; d = addDias(d, 1)) if (!set.has(d)) qtd++;
  return { qtd, desde: inicio };
}

export interface MovimentoDia { data: string; tem_extrato: boolean; tem_inter: boolean; tem_stone_vendas: boolean; tem_pagamento: boolean; tem_pagamento_stone: boolean; tem_lancamento: boolean; tem_caixa: boolean }
const temAlgo = (m?: MovimentoDia) => !!m && (m.tem_extrato || m.tem_pagamento || m.tem_lancamento || m.tem_caixa);

/** Weekend or holiday with no statement line, paid OS payment, paid expense or cash movement: no closing needed. */
export function semMovimento(d: string, feriados: Set<string>, mov?: MovimentoDia): boolean {
  const ds = diaSemana(d);
  return (ds === 0 || ds === 6 || feriados.has(d)) && !temAlgo(mov);
}

/** Not-closed days from `inicio` to `hoje` that need closing, oldest first. */
export function diasParaFechar(inicio: string | undefined, hoje: string, fechados: Set<string>, feriados: Set<string>, mov: Map<string, MovimentoDia>): string[] {
  const out: string[] = [];
  if (!inicio) return out;
  for (let d = inicio; diffDias(hoje, d) >= 0; d = addDias(d, 1)) if (!fechados.has(d) && !semMovimento(d, feriados, mov.get(d))) out.push(d);
  return out;
}

export type CorDia = 'fechado' | 'alterado' | 'acao' | 'sem_movimento' | 'futuro';
export function corDia(d: string, hoje: string, status: StatusDia | undefined, pendencias: number, feriados: Set<string>, mov?: MovimentoDia): CorDia {
  if (status === 'fechado') return pendencias > 0 ? 'alterado' : 'fechado';
  if (d > hoje) return 'futuro';
  return semMovimento(d, feriados, mov) ? 'sem_movimento' : 'acao';
}

export type Passo = 'ok' | 'aviso' | 'erro';
/** Step 1: Inter covers the day (line or API ok through the day) and, if a Stone machine was used, the Stone sales report has the day. */
export function passoExtratos(interCobre: boolean, pagamentoStone: boolean, temStoneVendas: boolean): { status: Passo; faltaInter: boolean; faltaStone: boolean } {
  const faltaInter = !interCobre, faltaStone = pagamentoStone && !temStoneVendas;
  return { status: faltaInter || faltaStone ? 'erro' : 'ok', faltaInter, faltaStone };
}
/** Step 2: missing deposit blocks; missing count or a difference only warns. */
export function passoDinheiro(osSemDeposito: number, contagem: number | null | undefined, diferenca: number | null | undefined): Passo {
  if (osSemDeposito > 0) return 'erro';
  if (contagem == null || Number(diferenca ?? 0) !== 0) return 'aviso';
  return 'ok';
}
export const podeFecharCartao = (extratos: Passo, pendencias: number, osSemDeposito: number, fechado: boolean) =>
  !fechado && extratos === 'ok' && pendencias === 0 && osSemDeposito === 0;
/** Confirmation needed before closing (no count or a difference), or null. */
export function confirmacaoFechar(contagem: number | null | undefined, diferenca: number | null | undefined, fmt: (n: number) => string): string | null {
  if (contagem == null) return 'Fechar sem contagem?';
  if (Number(diferenca ?? 0) !== 0) return `Fechar com diferença de ${fmt(Number(diferenca))}?`;
  return null;
}
