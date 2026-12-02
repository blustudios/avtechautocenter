import { describe, it, expect } from 'vitest';
import { parseInter, parseStone, caminhoArquivo, detectarOrigem, numeroBR } from '@/lib/conciliacao/parsers';
import { proximoDiaUtil } from '@/lib/conciliacao/datas';
import { conciliar, type LinhaC, type EntradaConciliacao } from '@/lib/conciliacao/regras';
import { diasSemFechamento, podeFecharDia } from '@/lib/conciliacao/fechamento';

const INTER = `Extrato Conta Corrente
Conta ;123
Período ;01/11/2026 a 30/11/2026
Saldo ;10.431,43

Data Lançamento;Histórico;Descrição;Valor;Saldo
30/11/2026;Pagamento de Título;QUALIBILDEN COMERCIO IMPORTACAO E EXPORTACAO LTDA;-395,00;10.431,43
30/11/2026;Compra no débito;Auto Pecas Marques    Itatiba      Bra;-66,50;11.956,92
28/11/2026;Pix recebido;Av Tech Autocenter;8.332,35;8.618,42`;
const STONE = `Movimentação,Tipo,Valor,Saldo antes,Saldo depois,Tarifa,Data,Horário,Situação,Nosso Número,Destino,Destino Documento,Destino Instituição,Destino Agência,Destino Conta,Origem,Origem Documento,Origem Instituição,Origem Agência,Origem Conta,Descrição
Crédito,Transação,"212,00","R$ 6.075,95","R$ 6.286,92","R$ 1,03",30/11/2026 16:56,16:56:15.025,FINISHED,,,,,,,Guilherme Porto da Cruz,,,,,
Crédito,Recebível de Cartão,"118,93","R$ 0,00","R$ 118,93","R$ 0,00",30/11/2026 08:27,08:27:00.100,FINISHED,,,,,,,,,,,,
Débito,Pix,"-8.332,35","R$ 9.000,00","R$ 667,65",Grátis,28/11/2026 11:02,11:02:01.500,FINISHED,,Banco Inter S.A.,,,,,,,,,,`;

const L = (p: Partial<LinhaC> & { id: string }): LinhaC => ({ origem: 'inter', data: '2026-11-30', movimento: '', descricao: '', contraparte: null, valor: 0, fornecedor_id: null, ...p });
const base = (p: Partial<EntradaConciliacao>): EntradaConciliacao => {
  let n = 0;
  return { linhas: [], pagamentos: [], lancamentos: [], custos: [], apelidos: [], feriados: new Set(['2026-11-20']), novoId: () => `g${++n}`, ...p };
};
const st = (r: ReturnType<typeof conciliar>, id: string) => r.linhas.find(l => l.id === id)!;

describe('parsers', () => {
  it('detects formats and parses BR numbers', () => {
    expect(detectarOrigem(INTER)).toBe('inter');
    expect(detectarOrigem(STONE)).toBe('stone');
    expect(numeroBR('R$ 1.234,56')).toBe(1234.56);
    expect(numeroBR('Grátis')).toBe(0);
  });
  it('parses Inter rows skipping the header block', () => {
    const r = parseInter(INTER);
    expect(r.linhas).toHaveLength(3);
    expect(r.linhas[1]).toMatchObject({ data: '2026-11-30', movimento: 'Compra no débito', descricao: 'Auto Pecas Marques Itatiba Bra', valor: -66.5, saldo: 11956.92 });
    expect([r.periodoInicio, r.periodoFim]).toEqual(['2026-11-28', '2026-11-30']);
  });
  it('parses Stone rows with sign, fee and counterpart', () => {
    const r = parseStone(STONE);
    expect(r.linhas[0]).toMatchObject({ descricao: 'Transação', valor: 212, tarifa: 1.03, hora: '16:56:15.025', contraparte: 'Guilherme Porto da Cruz' });
    expect(r.linhas[2]).toMatchObject({ valor: -8332.35, tarifa: 0, contraparte: 'Banco Inter S.A.' });
  });
  it('unique key is stable across overlapping uploads', () => {
    expect(parseInter(INTER).linhas.map(l => l.chave_unica)).toEqual(parseInter(INTER).linhas.map(l => l.chave_unica));
    expect(parseStone(STONE).linhas[0].chave_unica).toBe('stone|2026-11-30|16:56:15.025|Transação|212.00');
  });
  it('names files by period, month of the final date', () => {
    expect(caminhoArquivo('inter', '2026-11-30', '2026-11-30')).toBe('2026-11/ExtratoInter_30112026.csv');
    expect(caminhoArquivo('stone', '2026-11-28', '2026-12-01')).toBe('2026-12/ExtratoStone_28112026_a_01122026.csv');
  });
});

describe('business days', () => {
  it('skips weekend and holidays (20/11)', () => {
    const f = new Set(['2026-11-20']);
    expect(proximoDiaUtil('2026-11-19', f)).toBe('2026-11-23');
    expect(proximoDiaUtil('2026-11-27', f)).toBe('2026-11-30');
    expect(proximoDiaUtil('2026-11-24', f)).toBe('2026-11-25');
  });
});

describe('rules', () => {
  it('a. internal transfer Stone Pix ↔ Inter Pix from Av Tech', () => {
    const r = conciliar(base({ linhas: [
      L({ id: 's', origem: 'stone', data: '2026-11-28', movimento: 'Débito', descricao: 'Pix', valor: -8332.35 }),
      L({ id: 'i', data: '2026-11-28', movimento: 'Pix recebido', descricao: 'Av Tech Autocenter', valor: 8332.35 }),
    ] }));
    expect(st(r, 's').status).toBe('conciliado');
    expect(st(r, 'i').status).toBe('conciliado');
    expect(r.vinculos[0]).toMatchObject({ extrato_linha_id: 's', ref_tipo: 'extrato_linha', ref_id: 'i' });
  });
  it('b. Pix maquininha ±1 day, and not beyond', () => {
    const linhas = [L({ id: 'x', origem: 'stone', movimento: 'Crédito', descricao: 'Transação', valor: 212 })];
    const ok = conciliar(base({ linhas, pagamentos: [{ id: 'p', tipo: 'Pix Máquina', valor: 212, taxa_aplicada: 0, data_pagamento: '2026-11-29' }] }));
    expect(ok.vinculos[0]).toMatchObject({ ref_tipo: 'servico_pagamento', ref_id: 'p', regra: 'pix_maquininha' });
    const far = conciliar(base({ linhas, pagamentos: [{ id: 'p', tipo: 'Pix Máquina', valor: 212, taxa_aplicada: 0, data_pagamento: '2026-11-27' }] }));
    expect(st(far, 'x')).toMatchObject({ status: 'pendente', regra_quase: 'pix_maquininha_data_diferente' });
  });
  it('c. cards match net value on next business day within R$ 0,05', () => {
    const linhas = [
      L({ id: 'c1', origem: 'stone', data: '2026-11-23', movimento: 'Crédito', descricao: 'Recebível de Cartão', valor: 98.0 }),
      L({ id: 'c2', origem: 'stone', data: '2026-11-23', movimento: 'Crédito', descricao: 'Transferência entre contas Stone', valor: 49.04 }),
    ];
    const pagamentos = [
      { id: 'p1', tipo: 'Débito', valor: 100, taxa_aplicada: 2, data_pagamento: '2026-11-19' },
      { id: 'p2', tipo: 'Crédito à vista', valor: 50, taxa_aplicada: 2, data_pagamento: '2026-11-21' },
    ];
    const r = conciliar(base({ linhas, pagamentos }));
    expect(st(r, 'c1').status).toBe('conciliado');
    expect(st(r, 'c2').status).toBe('conciliado');
    expect(r.vinculos.filter(v => v.ref_tipo === 'servico_pagamento').map(v => v.ref_id).sort()).toEqual(['p1', 'p2']);
    const miss = conciliar(base({ linhas: [{ ...linhas[0], valor: 97 }], pagamentos: [pagamentos[0]] }));
    expect(st(miss, 'c1')).toMatchObject({ status: 'pendente', regra_quase: 'cartoes' });
    expect(st(miss, 'c1').pendencia_info).toMatchObject({ esperado: 98, recebido: 97, diferenca: -1 });
  });
  it('d. Pix direct into Inter ↔ Pix CNPJ (not Av Tech)', () => {
    const r = conciliar(base({ linhas: [L({ id: 'i', movimento: 'Pix recebido', descricao: 'Fulano', valor: 300 })],
      pagamentos: [{ id: 'p', tipo: 'Pix CNPJ', valor: 300, taxa_aplicada: 0, data_pagamento: '2026-11-30' }] }));
    expect(r.vinculos[0]).toMatchObject({ ref_id: 'p', regra: 'pix_inter' });
  });
  it('e. outflow ↔ expense entry −3/+5 days preferring the alias supplier', () => {
    const r = conciliar(base({
      linhas: [L({ id: 'o', descricao: 'QUALIBILDEN COMERCIO', valor: -395 })],
      apelidos: [{ fornecedor_id: 'F', apelido_normalizado: 'qualibilden' }],
      lancamentos: [
        { id: 'outro', data: '2026-11-30', valor_realizado: 395, fornecedor_id: 'G' },
        { id: 'certo', data: '2026-11-26', valor_realizado: 395, fornecedor_id: 'F' },
        { id: 'fora', data: '2026-12-04', valor_realizado: 395, fornecedor_id: 'F' },
      ] }));
    expect(r.vinculos[0]).toMatchObject({ ref_tipo: 'lancamento', ref_id: 'certo' });
    expect(st(r, 'o').fornecedor_id).toBe('F');
  });
  it('f. outflow ↔ sum of 2–4 costs of the alias supplier', () => {
    const r = conciliar(base({
      linhas: [L({ id: 'o', descricao: 'Auto Pecas Marques', valor: -66.5 })],
      apelidos: [{ fornecedor_id: 'M', apelido_normalizado: 'auto pecas marques' }],
      custos: [
        { id: 'c1', valor: 40, data_compra: '2026-11-29', fornecedor_id: 'M' },
        { id: 'c2', valor: 26.5, data_compra: '2026-11-30', fornecedor_id: 'M' },
        { id: 'c3', valor: 26.5, data_compra: '2026-11-30', fornecedor_id: 'X' },
      ] }));
    expect(r.vinculos.map(v => v.ref_id).sort()).toEqual(['c1', 'c2']);
    expect(st(r, 'o').regra_aplicada).toBe('custo_soma');
  });
  it('g. groups same-day outflows of one supplier into one entry', () => {
    const r = conciliar(base({
      linhas: [L({ id: 'a', descricao: 'Pedagio', valor: -6.4 }), L({ id: 'b', descricao: 'Pedagio', valor: -6.4 })],
      apelidos: [{ fornecedor_id: 'P', apelido_normalizado: 'pedagio' }],
      lancamentos: [{ id: 'l', data: '2026-11-30', valor_realizado: 12.8, fornecedor_id: 'P' }] }));
    expect(st(r, 'a').status).toBe('conciliado');
    expect(st(r, 'b').status).toBe('conciliado');
    expect(r.vinculos.filter(v => v.ref_tipo === 'lancamento')).toHaveLength(1);
  });
  it('h. never links the same platform record to two lines', () => {
    const r = conciliar(base({
      linhas: [L({ id: 'a', valor: -50 }), L({ id: 'b', valor: -50 })],
      lancamentos: [{ id: 'l', data: '2026-11-30', valor_realizado: 50, fornecedor_id: null }],
      usados: new Set() }));
    expect(r.vinculos.filter(v => v.ref_id === 'l')).toHaveLength(1);
    expect(r.linhas.filter(l => l.status === 'pendente')).toHaveLength(1);
    const pre = conciliar(base({ linhas: [L({ id: 'a', valor: -50 })], lancamentos: [{ id: 'l', data: '2026-11-30', valor_realizado: 50, fornecedor_id: null }], usados: new Set(['lancamento:l']) }));
    expect(pre.vinculos).toHaveLength(0);
  });
});

describe('closing', () => {
  it('counts days without closing since the last closed day', () => {
    expect(diasSemFechamento(['2026-11-27', '2026-11-30'], '2026-12-02')).toEqual({ qtd: 2, desde: '2026-12-01' });
    expect(diasSemFechamento([], '2026-12-02', '2026-11-30')).toEqual({ qtd: 3, desde: '2026-11-30' });
  });
  it('only closes days without open pendencies', () => {
    expect(podeFecharDia(0, 'conciliado')).toBe(true);
    expect(podeFecharDia(1, 'pendente')).toBe(false);
    expect(podeFecharDia(0, 'fechado')).toBe(false);
  });
});
