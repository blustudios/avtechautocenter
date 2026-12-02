const SP_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today's business date in America/Sao_Paulo as YYYY-MM-DD. */
export function todaySP(now: Date = new Date()): string {
  return SP_FORMATTER.format(now);
}

/**
 * Keeps an existing closing date; otherwise uses the latest payment date,
 * falling back to today (São Paulo).
 */
export function resolveDataEncerramento(
  atual: string | null | undefined,
  pagamentos: { data_pagamento?: string | null }[],
  now: Date = new Date(),
): string {
  if (atual) return atual;
  const datas = pagamentos.map(p => p.data_pagamento).filter((d): d is string => !!d).sort();
  return datas.length ? datas[datas.length - 1] : todaySP(now);
}
