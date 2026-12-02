import { describe, expect, it } from 'vitest';
import { conciliar, type EntradaConciliacao, type LinhaC } from '@/lib/conciliacao/regras';

const linha = (id: string, data: string, valor: number): LinhaC => ({
  id, data, valor, origem: 'inter', movimento: 'Pix enviado', descricao: 'Mariaclaret', contraparte: null, fornecedor_id: 'RB',
});
const entrada = (p: Partial<EntradaConciliacao>): EntradaConciliacao => ({
  linhas: [], pagamentos: [], lancamentos: [], custos: [], apelidos: [], feriados: new Set(), ...p,
});
const custo = (id: string, valor: number, data_compra: string) => ({ id, valor, data_compra, fornecedor_id: 'RB' });

describe('prioridade global de matches exatos', () => {
  it.each([false, true])('reserva 350@02/12 e deixa -500@01/12 pendente, ordem invertida=%s', invertida => {
    const linhas = [linha('inter500', '2026-12-01', -500), linha('inter350', '2026-12-02', -350)];
    const r = conciliar(entrada({ linhas: invertida ? linhas.reverse() : linhas,
      custos: [custo('150', 150, '2026-12-01'), custo('350-2612C02', 350, '2026-12-02')] }));
    expect(r.vinculos).toHaveLength(1);
    expect(r.vinculos[0]).toMatchObject({ extrato_linha_id: 'inter350', ref_id: '350-2612C02', regra: 'custo', valor: 350 });
    expect(r.linhas.find(l => l.id === 'inter500')?.status).toBe('pendente');
  });

  it('soma não rouba custo exato nem quando todos têm data anterior à linha', () => {
    const r = conciliar(entrada({ linhas: [linha('soma', '2026-12-02', -500), linha('exato', '2026-12-02', -350)],
      custos: [custo('150', 150, '2026-12-01'), custo('350', 350, '2026-12-02')] }));
    expect(r.vinculos.map(v => [v.extrato_linha_id, v.ref_id])).toEqual([['exato', '350']]);
  });

  it.each(['2026-11-28', '2026-12-02'])('soma exclui compra fora de linha−2 até linha: %s', data => {
    const r = conciliar(entrada({ linhas: [linha('soma', '2026-12-01', -500)],
      custos: [custo('150', 150, '2026-12-01'), custo('350', 350, data)] }));
    expect(r.vinculos).toHaveLength(0);
    expect(r.linhas[0].status).toBe('pendente');
  });

  it('soma aceita exatamente o limite linha−2', () => {
    const r = conciliar(entrada({ linhas: [linha('soma', '2026-12-01', -500)],
      custos: [custo('150', 150, '2026-12-01'), custo('350', 350, '2026-11-29')] }));
    expect(r.vinculos.map(v => v.ref_id).sort()).toEqual(['150', '350']);
    expect(r.linhas[0].regra_aplicada).toBe('custo_soma');
  });

  it('lançamento exato de 02/12 precede tolerância de data de 01/12', () => {
    const r = conciliar(entrada({ linhas: [linha('antes', '2026-12-01', -350), linha('exato', '2026-12-02', -350)],
      lancamentos: [{ id: 'conta', data: '2026-12-02', valor_realizado: 350, fornecedor_id: 'RB' }] }));
    expect(r.vinculos.map(v => [v.extrato_linha_id, v.ref_id])).toEqual([['exato', 'conta']]);
    expect(r.linhas.find(l => l.id === 'antes')?.status).toBe('pendente');
  });

  it('custo exato precede lançamento com tolerância na mesma linha', () => {
    const r = conciliar(entrada({ linhas: [linha('exato', '2026-12-02', -350)],
      custos: [custo('custo', 350, '2026-12-02')],
      lancamentos: [{ id: 'conta', data: '2026-12-01', valor_realizado: 350, fornecedor_id: 'RB' }] }));
    expect(r.vinculos[0]).toMatchObject({ ref_tipo: 'servico_custo', ref_id: 'custo' });
  });

  it('pagamento Pix exato precede tolerância e soma de várias OS', () => {
    const linhas = [linha('soma', '2026-12-01', 500), linha('antes', '2026-12-01', 350), linha('exato', '2026-12-02', 350)]
      .map(l => ({ ...l, movimento: 'Pix recebido' }));
    const r = conciliar(entrada({ linhas, pagamentos: [
      { id: '150', tipo: 'Pix CNPJ', valor: 150, taxa_aplicada: 0, data_pagamento: '2026-12-01', cliente_nome: 'Mariaclaret' },
      { id: '350', tipo: 'Pix CNPJ', valor: 350, taxa_aplicada: 0, data_pagamento: '2026-12-02', cliente_nome: 'Mariaclaret' },
    ] }));
    expect(r.vinculos.map(v => [v.extrato_linha_id, v.ref_id])).toEqual([['exato', '350']]);
    expect(r.linhas.find(l => l.id === 'soma')?.status).toBe('pendente');
  });

  it('venda Stone com valor exato precede tolerância de R$0,05', () => {
    const linhas = [linha('tolerancia', '2026-12-01', 350.03), linha('exato', '2026-12-01', 350)]
      .map(l => ({ ...l, origem: 'stone_vendas' as const, meta: { forma: 'Debito', parcelas: 1 } }));
    const r = conciliar(entrada({ linhas, pagamentos: [
      { id: '350', tipo: 'Débito', valor: 350, taxa_aplicada: 0, data_pagamento: '2026-12-01', maquininha: 'STONE' },
    ] }));
    expect(r.vinculos.map(v => [v.extrato_linha_id, v.ref_id])).toEqual([['exato', '350']]);
  });
});