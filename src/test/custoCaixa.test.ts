import { describe, it, expect, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { montarSaquesCusto } from '@/lib/financeiro/custoCaixa';

const base = { item: 'Óleo', quantidade: 2, valor: 50, data_compra: '2026-11-10', forma_pagamento: 'Dinheiro' };

describe('montarSaquesCusto', () => {
  it('gera saque só para custos em Dinheiro', () => {
    expect(montarSaquesCusto('X', [base, { ...base, forma_pagamento: 'Débito' }, { ...base, forma_pagamento: 'PIX' }])).toHaveLength(1);
  });
  it('valor do saque é valor × quantidade, no mês da data de compra', () => {
    const [m] = montarSaquesCusto('2611C1', [base]);
    expect(m.valor).toBe(100);
    expect(m.tipo).toBe('saque');
    expect(m.mes_referencia).toBe('2026-11-01');
    expect(m.origem).toBe('custo');
  });
  it('ignora custos sem data ou antes de Outubro/2026', () => {
    expect(montarSaquesCusto('X', [{ ...base, data_compra: null }, { ...base, data_compra: '2026-09-30' }])).toHaveLength(0);
  });
});
