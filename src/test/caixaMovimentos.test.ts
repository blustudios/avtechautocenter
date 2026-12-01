import { describe, it, expect } from 'vitest';
import { calcSaldoDinheiro, usaMovimentos, validarEdicaoMovimento } from '@/lib/financeiro/caixaMovimentos';

describe('saldo do dinheiro', () => {
  it('soma anterior + depósitos − saques', () => {
    expect(calcSaldoDinheiro(100, [
      { tipo: 'deposito', valor: 50 }, { tipo: 'saque', valor: 30 },
    ])).toBe(120);
  });
  it('novo sistema só a partir de outubro/2026', () => {
    expect(usaMovimentos('2026-09-01')).toBe(false);
    expect(usaMovimentos('2026-10-01')).toBe(true);
  });
});

describe('edição de movimento', () => {
  const avulso = { mes_referencia: '2026-11-01', servico_pagamento_id: null };
  const servico = { mes_referencia: '2026-11-01', servico_pagamento_id: 'abc' };
  it('aceita edição válida', () => {
    expect(validarEdicaoMovimento(avulso, { valor: 10, data: '2026-11-15', descricao: 'x' })).toBeNull();
  });
  it('exige valor maior que zero', () => {
    expect(validarEdicaoMovimento(avulso, { valor: 0, data: '2026-11-15', descricao: 'x' })).not.toBeNull();
  });
  it('exige data dentro do mês do extrato', () => {
    expect(validarEdicaoMovimento(avulso, { valor: 10, data: '2026-12-01', descricao: 'x' })).not.toBeNull();
  });
  it('exige descrição só em avulsos', () => {
    expect(validarEdicaoMovimento(avulso, { valor: 10, data: '2026-11-15', descricao: ' ' })).not.toBeNull();
    expect(validarEdicaoMovimento(servico, { valor: 10, data: '2026-11-15' })).toBeNull();
  });
});
