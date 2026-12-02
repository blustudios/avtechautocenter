import { describe, it, expect } from 'vitest';
import { parseStoneVendas, detectarOrigem, parseExtrato } from '@/lib/conciliacao/parsers';
import { conciliar, tipoEsperadoVenda, type LinhaC, type PagamentoC, type EntradaConciliacao } from '@/lib/conciliacao/regras';
import { filtrarCorteStone } from '../../supabase/functions/_shared/conciliacao/importar.ts';

const CAB = 'CNPJ;LOJA;APELIDO DA LOJA;IDENTIFICADOR DO PEDIDO;IDENTIFICADOR DA COBRANÇA;IDENTIFICADOR DA TRANSAÇÃO;DATA DA AUTORIZAÇÃO;CÓDIGO DE AUTORIZAÇÃO;STATUS DO ANTIFRAUDE;DATA DE CAPTURA;MEIO DE CAPTURA;NÚMERO DE SÉRIE;NÚMERO DO CARTÃO;FORMA DE PAGAMENTO;BANDEIRA;NÚMERO DE PARCELAS;VALOR BRUTO;VALOR ESTORNADO;VALOR BRUTO ATUALIZADO;DESCONTO DE VENDA;DESCONTO DE ANTECIPAÇÃO;DESCONTO UNIFICADO;VALOR LÍQUIDO;ADQUIRENTE;ÚLTIMO STATUS;DATA DO ÚLTIMO STATUS';
const LINHAS = [
  '64201313000190;pp_03hb37mnp0sahmk4nc67h845c;BRUNO YUKI TOMARI SERVICOS AUTOMOTIVOS LTDA;;D4366uLwd22wu7jmpm6PTVrokvx;E00360305202612022037753a9a7e9b1;02/12/2026 17:38;;;02/12/2026 17:38;POS;4AD666B9E;;Pix QRcode;;;220,000000;0,000000;220,000000;1,070000;0,000000;0,000000;218,930000;;Aprovada;02/12/2026 17:38',
  '64201313000190;pp_03hb37mnp0sahmk4nc67h845c;BRUNO YUKI TOMARI SERVICOS AUTOMOTIVOS LTDA;;43662106488385;;02/12/2026 17:17;033776;;02/12/2026 17:17;POS;4AD666B9E;427167******7057;Credito;Visa;2;420,000000;0,000000;420,000000;0,000000;0,000000;-17,724000;402,280000;;Aprovada;02/12/2026 17:17',
  '64201313000190;pp_03hb37mnp0sahmk4nc67h845c;BRUNO YUKI TOMARI SERVICOS AUTOMOTIVOS LTDA;;43562091981098;;01/12/2026 19:31;GKTOQH;;01/12/2026 19:31;POS;4AJ65BF7O;417402******8238;Debito Pre-pago;Visa;1;820,000000;0,000000;820,000000;0,000000;0,000000;-7,298000;812,700000;;Aprovada;01/12/2026 19:31',
  '64201313000190;pp_03hb37mnp0sahmk4nc67h845c;BRUNO YUKI TOMARI SERVICOS AUTOMOTIVOS LTDA;;43562089558552;;01/12/2026 17:42;2N5PKV;;01/12/2026 17:42;POS;4AJ65BF7O;514868******8012;Credito;MasterCard;3;250,000000;0,000000;250,000000;0,000000;0,000000;-12,449997;237,550000;;Aprovada;01/12/2026 17:43',
  '64201313000190;pp_03hb37mnp0sahmk4nc67h845c;BRUNO YUKI TOMARI SERVICOS AUTOMOTIVOS LTDA;;43562089319257;;01/12/2026 17:33;R43146;;01/12/2026 17:33;POS;4AJ65BF7O;555507******5130;Credito;MasterCard;3;1.090,000000;0,000000;1.090,000000;0,000000;0,000000;-54,281997;1.035,720000;;Aprovada;01/12/2026 17:33',
];
const CSV = [CAB, ...LINHAS].join('\n');

describe('parseStoneVendas', () => {
  const r = parseStoneVendas(CSV);
  it('is detected by header and parses the 5 sales', () => {
    expect(detectarOrigem(CSV)).toBe('stone_vendas');
    expect(parseExtrato(CSV).origem).toBe('stone_vendas');
    expect(r.linhas).toHaveLength(5);
    expect(r.periodoInicio).toBe('2026-12-01'); expect(r.periodoFim).toBe('2026-12-02');
  });
  it('maps gross, net, real fee, instalments and description', () => {
    const [pix, cred2, deb, cred3, grande] = r.linhas;
    expect(pix).toMatchObject({ data: '2026-12-02', hora: '17:38', valor: 220, descricao: 'Pix QRcode', chave_unica: 'stone-venda|D4366uLwd22wu7jmpm6PTVrokvx' });
    expect(pix.raw).toMatchObject({ liquido: 218.93, parcelas: 1, serie: '4AD666B9E', status: 'Aprovada' });
    expect(cred2.descricao).toBe('Crédito Visa 2x •7057');
    expect(cred2.raw).toMatchObject({ parcelas: 2, bruto: 420, liquido: 402.28, final_cartao: '7057' });
    expect(deb.descricao).toBe('Débito Pré-pago Visa •8238');
    expect(cred3.descricao).toBe('Crédito MasterCard 3x •8012');
    expect(grande.valor).toBe(1090); expect(grande.raw!.liquido).toBe(1035.72);
    const taxa = (i: number) => Math.round(Number(r.linhas[i].raw!.taxa_real) * 100) / 100;
    expect([taxa(1), taxa(2), taxa(3), taxa(0)]).toEqual([4.22, 0.89, 4.98, 0.49]);
  });
  it('re-sending the same file yields the same keys (dedupe)', () => {
    const again = parseStoneVendas([CAB, ...LINHAS, ...LINHAS].join('\n'));
    expect(new Set(again.linhas.map(l => l.chave_unica)).size).toBe(5);
    expect(new Set(r.linhas.map(l => l.chave_unica))).toEqual(new Set(again.linhas.map(l => l.chave_unica)));
  });
});

describe('tipoEsperadoVenda', () => {
  it('maps Stone payment form to platform type', () => {
    expect(tipoEsperadoVenda('Pix QRcode', 1)).toEqual({ tipo: 'Pix Máquina', parcelas: null });
    expect(tipoEsperadoVenda('Debito', 1).tipo).toBe('Débito');
    expect(tipoEsperadoVenda('Debito Pre-pago', 1).tipo).toBe('Débito');
    expect(tipoEsperadoVenda('Credito', 1).tipo).toBe('Crédito à vista');
    expect(tipoEsperadoVenda('Credito', 3)).toEqual({ tipo: 'Crédito Parcelado', parcelas: 3 });
  });
});

const V = (p: Partial<LinhaC> & { id: string }): LinhaC => ({ origem: 'stone_vendas', data: '2026-12-01', movimento: 'Venda', descricao: '', contraparte: null, valor: 0, fornecedor_id: null, ...p });
const P = (p: Partial<PagamentoC> & { id: string }): PagamentoC => ({ tipo: 'Crédito Parcelado', valor: 0, taxa_aplicada: 0, data_pagamento: '2026-12-01', maquininha: 'STONE', parcelas: 3, ...p });
const base = (p: Partial<EntradaConciliacao>): EntradaConciliacao => { let n = 0; return { linhas: [], pagamentos: [], lancamentos: [], custos: [], apelidos: [], feriados: new Set(), corteStone: '2026-12-01', novoId: () => `g${++n}`, ...p }; };
const meta = (forma: string, parcelas: number, liquido: number) => ({ forma, parcelas, liquido });

describe('regra venda_stone', () => {
  it('links same day, value, type and instalments', () => {
    const r = conciliar(base({ linhas: [V({ id: 'v', valor: 1090, meta: meta('Credito', 3, 1035.72) })], pagamentos: [P({ id: 'p', valor: 1090, taxa_aplicada: 4.98 })] }));
    expect(r.linhas[0]).toMatchObject({ status: 'conciliado', regra_aplicada: 'venda_stone', pendencia_info: null });
    expect(r.vinculos[0]).toMatchObject({ ref_tipo: 'servico_pagamento', ref_id: 'p' });
  });
  it('on value tie prefers matching type + instalments', () => {
    const r = conciliar(base({ linhas: [V({ id: 'v', valor: 250, meta: meta('Credito', 3, 237.55) })],
      pagamentos: [P({ id: 'avista', tipo: 'Crédito à vista', parcelas: 1, valor: 250 }), P({ id: 'p3', valor: 250, taxa_aplicada: 4.98 })] }));
    expect(r.vinculos[0].ref_id).toBe('p3');
  });
  it('different instalments or ±1 day is only a suggestion', () => {
    const r = conciliar(base({ linhas: [V({ id: 'v', valor: 250, meta: meta('Credito', 3, 237.55) }), V({ id: 'w', valor: 820, meta: meta('Debito Pre-pago', 1, 812.7) })],
      pagamentos: [P({ id: 'p2', parcelas: 2, valor: 250 }), P({ id: 'd', tipo: 'Débito', parcelas: null, valor: 820, data_pagamento: '2026-12-02' })] }));
    expect(r.vinculos).toHaveLength(0);
    expect(r.linhas.map(l => l.regra_quase)).toEqual(['venda_stone_quase', 'venda_stone_quase']);
  });
  it('flags a divergent fee without blocking', () => {
    const r = conciliar(base({ linhas: [V({ id: 'v', valor: 420, meta: meta('Credito', 2, 402.28) })], pagamentos: [P({ id: 'p', parcelas: 2, valor: 420, taxa_aplicada: 3.5 })] }));
    expect(r.linhas[0].status).toBe('conciliado');
    expect(r.linhas[0].pendencia_info).toMatchObject({ taxa_divergente: { real_pct: 4.22, cadastrada_pct: 3.5 } });
  });
  it('2 sales (split card) ↔ 1 payment', () => {
    const r = conciliar(base({ linhas: [V({ id: 'a', valor: 600, meta: meta('Credito', 3, 570) }), V({ id: 'b', valor: 490, meta: meta('Credito', 3, 465.72) })],
      pagamentos: [P({ id: 'p', valor: 1090, taxa_aplicada: 4.98 })] }));
    expect(r.linhas.every(l => l.status === 'conciliado' && l.regra_aplicada === 'venda_stone_dividida')).toBe(true);
  });
  it('1 sale ↔ 2 payments of the same client', () => {
    const r = conciliar(base({ linhas: [V({ id: 'v', valor: 220, meta: meta('Pix QRcode', 1, 218.93) })],
      pagamentos: [P({ id: 'x', tipo: 'Pix Máquina', parcelas: null, valor: 80, cliente_nome: 'Andre Gás', taxa_aplicada: 0.49 }), P({ id: 'y', tipo: 'Pix Máquina', parcelas: null, valor: 140, cliente_nome: 'Andre Gas', taxa_aplicada: 0.49 })] }));
    expect(r.linhas[0].regra_aplicada).toBe('venda_stone_varias_os');
    expect(r.vinculos.map(v => v.ref_id).sort()).toEqual(['x', 'y']);
  });
});

describe('corte Stone', () => {
  it('drops old statement lines on/after the cut and sales before it', () => {
    const f = filtrarCorteStone([{ origem: 'stone', data: '2026-11-30' }, { origem: 'stone', data: '2026-12-01' }, { origem: 'stone_vendas', data: '2026-11-30' }, { origem: 'stone_vendas', data: '2026-12-01' }, { origem: 'inter', data: '2026-12-05' }], '2026-12-01');
    expect(f.linhas).toEqual([{ origem: 'stone', data: '2026-11-30' }, { origem: 'stone_vendas', data: '2026-12-01' }, { origem: 'inter', data: '2026-12-05' }]);
    expect(f.ignoradas).toBe(2);
  });
  it('after the cut, Inter Pix from the company is an internal transfer on its own', () => {
    const r = conciliar(base({ linhas: [{ id: 'i', origem: 'inter', data: '2026-12-02', movimento: 'Pix recebido', descricao: 'BRUNO YUKI TOMARI', contraparte: null, valor: 500, fornecedor_id: null }] }));
    expect(r.linhas[0]).toMatchObject({ status: 'conciliado', regra_aplicada: 'transferencia_interna' });
    expect(r.vinculos[0]).toMatchObject({ ref_tipo: 'extrato_linha', ref_id: 'i' });
  });
  it('old card rule does not run on/after the cut', () => {
    const r = conciliar(base({ linhas: [{ id: 's', origem: 'stone', data: '2026-12-02', movimento: 'Crédito', descricao: 'Recebível de Cartão', contraparte: null, valor: 98, fornecedor_id: null }],
      pagamentos: [P({ id: 'p', tipo: 'Débito', parcelas: null, valor: 100, taxa_aplicada: 2, data_pagamento: '2026-12-01' })] }));
    expect(r.linhas[0]).toMatchObject({ status: 'pendente', regra_quase: null });
  });
});
