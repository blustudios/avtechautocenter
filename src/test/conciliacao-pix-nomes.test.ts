import { describe, it, expect } from 'vitest';
import { conciliar, nomesBatem, type LinhaC, type EntradaConciliacao, type PagamentoC } from '@/lib/conciliacao/regras';

const L = (p: Partial<LinhaC> & { id: string }): LinhaC => ({ origem: 'inter', data: '2026-12-01', movimento: 'Pix recebido', descricao: '', contraparte: null, valor: 0, fornecedor_id: null, ...p });
const P = (p: Partial<PagamentoC> & { id: string }): PagamentoC => ({ tipo: 'Pix CNPJ', valor: 0, taxa_aplicada: 0, data_pagamento: '2026-12-01', cliente_nome: null, ...p });
const run = (p: Partial<EntradaConciliacao>) => { let n = 0; return conciliar({ linhas: [], pagamentos: [], lancamentos: [], custos: [], apelidos: [], feriados: new Set(), novoId: () => `g${++n}`, ...p }); };
const st = (r: ReturnType<typeof conciliar>, id: string) => r.linhas.find(l => l.id === id)!;

describe('Pix com nome do pagador', () => {
  it('(a) caso real 01/12: 280 do André liga às duas OS dele; 80 da Thayana fica pendente', () => {
    const r = run({
      linhas: [L({ id: 'andre', descricao: 'Andre Gas', valor: 280 }), L({ id: 'thay', descricao: 'Thayana Carvalho Lourenco', valor: 80 })],
      pagamentos: [P({ id: 'c37', servico_id: '2611C37', cliente_nome: 'Andre Gás', valor: 80 }), P({ id: 'c54', servico_id: '2611C54', cliente_nome: 'Andre Gás', valor: 200 })],
    });
    expect(st(r, 'andre')).toMatchObject({ status: 'conciliado', regra_aplicada: 'pix_varias_os' });
    expect(r.vinculos.filter(v => v.extrato_linha_id === 'andre').map(v => v.ref_id).sort()).toEqual(['c37', 'c54']);
    expect(new Set(r.vinculos.map(v => v.grupo)).size).toBe(1);
    expect(st(r, 'thay').status).toBe('pendente');
  });
  it('(b) valor igual a OS de outro cliente → pix_nome_diferente, sem vínculo', () => {
    const r = run({ linhas: [L({ id: 'l', descricao: 'Thayana Carvalho', valor: 80 })], pagamentos: [P({ id: 'p', cliente_nome: 'Andre Gás', valor: 80 })] });
    expect(r.vinculos).toHaveLength(0);
    expect(st(r, 'l')).toMatchObject({ status: 'pendente', regra_quase: 'pix_nome_diferente' });
    expect((st(r, 'l').pendencia_info as any).candidatos[0].id).toBe('p');
  });
  it('(c) OS sem cliente continua ligando só por valor', () => {
    const r = run({ linhas: [L({ id: 'l', descricao: 'Fulano', valor: 50 })], pagamentos: [P({ id: 'p', valor: 50 })] });
    expect(st(r, 'l')).toMatchObject({ status: 'conciliado', regra_aplicada: 'pix_inter' });
  });
  it('(d) duas combinações possíveis → só sugere', () => {
    const r = run({ linhas: [L({ id: 'l', descricao: 'Andre Gas', valor: 300 })],
      pagamentos: [100, 200, 100, 200].map((v, i) => P({ id: `p${i}`, cliente_nome: 'Andre Gas', valor: v })) });
    expect(r.vinculos).toHaveLength(0);
    expect(st(r, 'l')).toMatchObject({ status: 'pendente', regra_quase: 'pix_varias_os' });
  });
  it('(e) 2 Pix do mesmo pagador somando 1 OS → pix_parcial', () => {
    const r = run({ linhas: [L({ id: 'a', descricao: 'Andre Gas', valor: 150 }), L({ id: 'b', descricao: 'ANDRÉ GÁS', valor: 130 })],
      pagamentos: [P({ id: 'p', cliente_nome: 'Andre Gás', valor: 280 })] });
    expect(st(r, 'a')).toMatchObject({ status: 'conciliado', regra_aplicada: 'pix_parcial' });
    expect(st(r, 'b')).toMatchObject({ status: 'conciliado', regra_aplicada: 'pix_parcial' });
    expect(r.vinculos.filter(v => v.ref_id === 'p')).toHaveLength(1);
  });
  it('(f) nomes com acento e abreviação', () => {
    expect(nomesBatem('Andre Gás', 'ANDRE GAS')).toBe(true);
    expect(nomesBatem('João Paulo dos Reis Zanella', 'Joao Paulo Zanella')).toBe(true);
    expect(nomesBatem('Andre Gás', 'Thayana Carvalho Lourenco')).toBe(false);
    expect(nomesBatem('Maria Silva', 'Maria Souza')).toBe(false);
  });
});
