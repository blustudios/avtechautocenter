import { addDias, diffDias } from './datas';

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
