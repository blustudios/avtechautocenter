import { normalizarTexto } from '@/lib/fornecedores/match';

/** Mirror of SQL valor_busca: "280", "1.600", "1600,00", "R$ 1.600" → number; anything else → null. */
export function valorBusca(p: string): number | null {
  const t = (p || '').replace(/r\$|\s/gi, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  if (/^\d+(,\d{1,2})?$/.test(t)) return Number(t.replace(',', '.'));
  if (/^\d+\.\d{1,2}$/.test(t)) return Number(t);
  return null;
}

/** Plate compare key used by buscar_servicos: normalized, without hyphen/spaces ("ABC-1D23" → "abc1d23"). */
export const normalizarPlaca = (p: string) => normalizarTexto(p).replace(/ /g, '');
