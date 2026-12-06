import { describe, it, expect } from 'vitest';
import { custoMudou } from '@/lib/custosServico';
const o = { valor: 350, quantidade: 1, data_compra: '2026-12-02', forma_pagamento: 'Débito', fornecedor_id: 'f1' };
const a = { valor: '350', quantidade: '1', data_compra: '2026-12-02', forma_pagamento: 'Débito', fornecedor_id: 'f1' };
describe('custoMudou', () => {
  it('não muda quando só o item muda', () => expect(custoMudou(o, a)).toBe(false));
  it('valor, quantidade, data, forma e fornecedor mudam', () => {
    expect(custoMudou(o, { ...a, valor: '351' })).toBe(true);
    expect(custoMudou(o, { ...a, quantidade: '2' })).toBe(true);
    expect(custoMudou(o, { ...a, data_compra: '2026-12-03' })).toBe(true);
    expect(custoMudou(o, { ...a, forma_pagamento: 'Dinheiro' })).toBe(true);
    expect(custoMudou(o, { ...a, fornecedor_id: '' })).toBe(true);
  });
});
