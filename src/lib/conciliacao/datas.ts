/** Date-only helpers on YYYY-MM-DD strings (UTC math, no timezone drift). */
const toUTC = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
export const fromUTC = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDias = (d: string, n: number) => fromUTC(toUTC(d) + n * 86400000);
/** a − b in days. */
export const diffDias = (a: string, b: string) => Math.round((toUTC(a) - toUTC(b)) / 86400000);
export const diaSemana = (d: string) => new Date(toUTC(d)).getUTCDay();

/** Next business day after `data`, skipping Sat, Sun and holidays. */
export function proximoDiaUtil(data: string, feriados: Set<string>): string {
  let d = addDias(data, 1);
  while (diaSemana(d) === 0 || diaSemana(d) === 6 || feriados.has(d)) d = addDias(d, 1);
  return d;
}
/** dd/mm/aaaa → aaaa-mm-dd */
export const brParaISO = (s: string) => { const [d, m, y] = s.trim().split('/'); return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`; };
