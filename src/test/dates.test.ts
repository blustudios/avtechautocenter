import { describe, it, expect } from 'vitest';
import { todaySP, resolveDataEncerramento } from '@/lib/dates';

describe('todaySP', () => {
  it('returns the São Paulo day after 21h local time', () => {
    // 23:30 in Brasília on Dec 2 = 02:30 UTC on Dec 3
    expect(todaySP(new Date('2026-12-03T02:30:00Z'))).toBe('2026-12-02');
  });
});

describe('resolveDataEncerramento', () => {
  const now = new Date('2026-12-03T02:30:00Z');
  it('keeps an existing closing date', () => {
    expect(resolveDataEncerramento('2026-10-05', [{ data_pagamento: '2026-11-20' }], now)).toBe('2026-10-05');
  });
  it('uses the latest payment date when empty', () => {
    expect(resolveDataEncerramento('', [{ data_pagamento: '2026-11-01' }, { data_pagamento: '2026-11-20' }, { data_pagamento: null }], now)).toBe('2026-11-20');
  });
  it('falls back to today in São Paulo without payments', () => {
    expect(resolveDataEncerramento(null, [], now)).toBe('2026-12-02');
  });
});
