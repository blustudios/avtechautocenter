import { describe, it, expect } from 'vitest';
import { valorInicialPagamento } from '@/lib/financeiro/pagamento';

describe('valor inicial do PAGAR', () => {
  it('usa o valor realizado quando maior que zero', () => {
    expect(valorInicialPagamento({ valor_realizado: 80, valor_previsto: 100 })).toBe(80);
  });
  it('usa o valor previsto quando o realizado é zero', () => {
    expect(valorInicialPagamento({ valor_realizado: 0, valor_previsto: 100 })).toBe(100);
  });
});
