import { describe, it, expect } from 'vitest';
import { semMovimento, diasParaFechar, corDia, passoExtratos, passoDinheiro, podeFecharCartao, confirmacaoFechar, type MovimentoDia } from '@/lib/conciliacao/fechamento';
import { tituloPendencia, acaoPrincipal, temSugestao } from '@/lib/fechamento/pendencias';

const mv = (data: string, p: Partial<MovimentoDia> = {}): MovimentoDia => ({ data, tem_extrato: false, tem_inter: false, tem_stone_vendas: false, tem_pagamento: false, tem_pagamento_stone: false, tem_lancamento: false, tem_caixa: false, ...p });
const fmt = (n: number) => `R$ ${n.toFixed(2)}`;
const base = { origem: 'inter', ref_tipo: 'extrato_linha', fornecedor_sugerido_id: null, fornecedor_sugerido: null, regra_quase: null, pendencia_info: null };

describe('dia sem movimento', () => {
  it('fim de semana/feriado sem movimento não pede fechamento; dia útil sempre pede', () => {
    const fer = new Set(['2026-12-25']);
    expect(semMovimento('2026-12-05', fer)).toBe(true); // sábado
    expect(semMovimento('2026-12-25', fer)).toBe(true); // feriado
    expect(semMovimento('2026-12-05', fer, mv('2026-12-05', { tem_caixa: true }))).toBe(false);
    expect(semMovimento('2026-12-04', fer)).toBe(false); // sexta sem movimento
  });
  it('dias para fechar ignora fechados e fins de semana parados', () => {
    const mov = new Map([['2026-12-06', mv('2026-12-06', { tem_pagamento: true })]]);
    expect(diasParaFechar('2026-12-03', '2026-12-07', new Set(['2026-12-03']), new Set(), mov)).toEqual(['2026-12-04', '2026-12-06', '2026-12-07']);
  });
  it('cores do calendário', () => {
    const f = new Set<string>();
    expect(corDia('2026-12-04', '2026-12-06', 'fechado', 0, f)).toBe('fechado');
    expect(corDia('2026-12-04', '2026-12-06', 'fechado', 2, f)).toBe('alterado');
    expect(corDia('2026-12-05', '2026-12-06', undefined, 0, f)).toBe('sem_movimento');
    expect(corDia('2026-12-04', '2026-12-06', 'pendente', 1, f)).toBe('acao');
    expect(corDia('2026-12-08', '2026-12-06', undefined, 0, f)).toBe('futuro');
  });
});

describe('checklist do cartão', () => {
  it('extratos: Inter obrigatório; Stone só se houve pagamento na maquininha', () => {
    expect(passoExtratos(true, false, false).status).toBe('ok');
    expect(passoExtratos(true, true, false)).toMatchObject({ status: 'erro', faltaStone: true });
    expect(passoExtratos(false, false, false)).toMatchObject({ status: 'erro', faltaInter: true });
  });
  it('dinheiro: OS sem depósito bloqueia; sem contagem ou diferença só avisa', () => {
    expect(passoDinheiro(1, 100, 0)).toBe('erro');
    expect(passoDinheiro(0, null, null)).toBe('aviso');
    expect(passoDinheiro(0, 100, -5)).toBe('aviso');
    expect(passoDinheiro(0, 100, 0)).toBe('ok');
  });
  it('botão fechar e confirmações', () => {
    expect(podeFecharCartao('ok', 0, 0, false)).toBe(true);
    expect(podeFecharCartao('erro', 0, 0, false)).toBe(false);
    expect(podeFecharCartao('ok', 1, 0, false)).toBe(false);
    expect(podeFecharCartao('ok', 0, 1, false)).toBe(false);
    expect(confirmacaoFechar(null, null, fmt)).toBe('Fechar sem contagem?');
    expect(confirmacaoFechar(100, -5, fmt)).toBe('Fechar com diferença de R$ -5.00?');
    expect(confirmacaoFechar(100, 0, fmt)).toBeNull();
  });
});

describe('pendências em linguagem simples', () => {
  it('títulos por tipo', () => {
    expect(tituloPendencia({ ...base, ref_tipo: 'servico_pagamento', origem: 'stone_vendas', tipo_pendencia: 'pagamento_sem_extrato', descricao: 'Débito · OS 2612C14', valor: 840 }))
      .toMatch(/^Venda de R\$\s840,00 no débito \(OS 2612C14\) não apareceu no relatório da Stone$/);
    expect(tituloPendencia({ ...base, ref_tipo: 'servico_pagamento', tipo_pendencia: 'pagamento_sem_extrato', descricao: 'Pix CNPJ · OS 2611C65', valor: 500 }))
      .toMatch(/^Pix de R\$\s500,00 da OS 2611C65 não apareceu no extrato Inter$/);
    expect(tituloPendencia({ ...base, tipo_pendencia: 'saida_sem_vinculo', descricao: 'Pix enviado Mariaclaret', valor: -500 })).toMatch(/^Saída de R\$\s500,00 no Inter sem lançamento: Pix enviado Mariaclaret$/);
  });
  it('ação principal sugerida', () => {
    const parc = { ...base, tipo_pendencia: 'parcela_em_aberto', regra_quase: 'parcela_em_aberto', descricao: 'x', valor: -625.6, pendencia_info: { candidatos: [{ lancamento_id: 'L1', descricao: 'Qualipneus' }] } };
    expect(acaoPrincipal(parc)).toMatchObject({ tipo: 'parcela', rotulo: 'Confirmar parcela' });
    const quase = { ...base, tipo_pendencia: 'entrada_sem_vinculo', regra_quase: 'pix_nome_diferente', descricao: 'Pix', valor: 80, pendencia_info: { candidatos: [{ id: 'P1', servico_id: '2612C01', valor: 80 }] } };
    expect(acaoPrincipal(quase)).toMatchObject({ tipo: 'vincular_sugestao', rotulo: 'Vincular a OS 2612C01', sugestao: { ref_id: 'P1' } });
    expect(acaoPrincipal({ ...base, tipo_pendencia: 'saida_sem_vinculo', descricao: 'x', valor: -10, fornecedor_sugerido_id: 'F', fornecedor_sugerido: 'RB Autopeças' }).rotulo).toBe('Lançar como RB Autopeças');
    expect(acaoPrincipal({ ...base, tipo_pendencia: 'saida_sem_vinculo', descricao: 'x', valor: -10 }).rotulo).toBe('Lançar despesa');
    expect(acaoPrincipal({ ...base, tipo_pendencia: 'entrada_sem_vinculo', descricao: 'x', valor: 10 }).rotulo).toBe('Vincular');
    expect(temSugestao(parc) && temSugestao(quase)).toBe(true);
  });
});
