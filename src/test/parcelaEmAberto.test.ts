import { describe, it, expect } from 'vitest';
import { conciliar, origemPorMovimento, type LinhaC, type AbertoC, type EntradaConciliacao } from '@/lib/conciliacao/regras';

const L = (p: Partial<LinhaC> & { id: string }): LinhaC => ({ origem: 'inter', data: '2026-12-02', movimento: 'Pagamento de Título', descricao: 'QUALIBILDEN', contraparte: null, valor: -625.6, fornecedor_id: null, ...p });
const A = (p: Partial<AbertoC> & { id: string }): AbertoC => ({ data: '2026-12-02', descricao: 'Qualipneus NF12.467', valor_previsto: 625.6, fornecedor_id: null, parcela_atual: 2, parcela_total: 5, ...p });
const run = (p: Partial<EntradaConciliacao>) => { let n = 0; return conciliar({ linhas: [], pagamentos: [], lancamentos: [], custos: [], apelidos: [], feriados: new Set(), novoId: () => `g${++n}`, ...p }); };
const cands = (r: ReturnType<typeof conciliar>, id: string) => (r.linhas.find(l => l.id === id)!.pendencia_info as any)?.candidatos ?? [];

describe('regra i — parcela em aberto', () => {
  it('(a) −625,60 em 02/12 sugere o lançamento a pagar, sem vincular', () => {
    const r = run({ linhas: [L({ id: 'l1' })], abertos: [A({ id: 'x1' })] });
    const l = r.linhas[0];
    expect(l.status).toBe('pendente');
    expect(l.regra_quase).toBe('parcela_em_aberto');
    expect(cands(r, 'l1')).toEqual([expect.objectContaining({ lancamento_id: 'x1', parcela: '2/5', valor_previsto: 625.6 })]);
    expect(r.vinculos).toHaveLength(0);
  });
  it('(b) diferença de centavos ainda é candidato; fora da janela não', () => {
    const r = run({ linhas: [L({ id: 'l1', valor: -693.33, data: '2026-12-03' })], abertos: [A({ id: 'x1', valor_previsto: 693.34, data: '2026-12-03' }), A({ id: 'x2', valor_previsto: 693.34, data: '2026-11-22' })] });
    expect(cands(r, 'l1').map((c: any) => c.lancamento_id)).toEqual(['x1']);
  });
  it('(c) mesmo valor: fornecedor primeiro, depois data; sem reutilizar o principal', () => {
    const abertos = [A({ id: 'longe', data: '2026-11-28' }), A({ id: 'perto', data: '2026-12-02' }), A({ id: 'forn', data: '2026-11-25', fornecedor_id: 'f1' })];
    const r = run({ linhas: [L({ id: 'l1', fornecedor_id: 'f1' }), L({ id: 'l2' })], abertos });
    expect(cands(r, 'l1').map((c: any) => c.lancamento_id)).toEqual(['forn', 'perto', 'longe']);
    expect(cands(r, 'l2').map((c: any) => c.lancamento_id)).toEqual(['perto', 'longe']);
  });
  it('(d) lançamento já pago não é candidato (só entra em abertos; pago casa pela regra e)', () => {
    const r = run({ linhas: [L({ id: 'l1' })], lancamentos: [{ id: 'p1', data: '2026-12-02', valor_realizado: 625.6, fornecedor_id: null }], abertos: [] });
    expect(r.linhas[0].status).toBe('conciliado');
    expect(r.linhas[0].regra_quase).toBeNull();
  });
  it('(e) origem inferida do movimento', () => {
    expect(origemPorMovimento('Pagamento de Título')).toBe('Boleto Agendado Inter PJ');
    expect(origemPorMovimento('Pix enviado')).toBe('PIX Inter PJ');
    expect(origemPorMovimento('Compra no débito')).toBe('Débito Inter PJ');
    expect(origemPorMovimento('Compra - crédito debitado')).toBe('Débito Inter PJ');
  });
});
