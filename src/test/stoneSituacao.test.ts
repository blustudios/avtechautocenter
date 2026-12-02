import { describe, it, expect, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { parseStone } from '@/lib/conciliacao/parsers';
import { valorCusto } from '@/lib/conciliacao/servico';
import { conciliar } from '@/lib/conciliacao/regras';

const HEAD = 'Movimentação,Tipo,Valor,Saldo antes,Saldo depois,Tarifa,Data,Horário,Situação,Nosso Número,Destino,Destino Documento,Destino Instituição,Destino Agência,Destino Conta,Origem,Origem Documento,Origem Instituição,Origem Agência,Origem Conta,Descrição';
const L1 = 'Crédito,Transferência entre contas Stone,"964,22","R$ 1.291,49","R$ 2.255,71","R$ 0,00",30/11/2026 03:15,03:15:06.997,Recebida,,Bruno Yuki Tomari Servicos Automotivos Ltda,64.201.313/0001-90,Stone Instituição de Pagamento S.A.,0001,43590646-6,Stone Principal,16.501.555/0001-57,STONE INSTITUIÇÃO DE PAGAMENTO S.A.,0001,30772-8,';
const L2 = 'Débito,Pix,"-8.332,35","R$ 8.332,35","R$ 0,00",Grátis,28/11/2026 11:02,11:02:31.967,Enviado,,BRUNO YUKI TOMARI SERVICOS AUTOMOTIVOS LTDA,64.201.313/0001-90,Banco Inter S.A.,Desconhecido,Desconhecido,Bruno Yuki Tomari Servicos Automotivos Ltda,64.201.313/0001-90,Stone Instituição de Pagamento S.A.,0001,43590646-6,';

describe('parseStone situações', () => {
  it('importa Recebida e Enviado com os valores certos', () => {
    const r = parseStone([HEAD, L1, L2].join('\n'));
    expect(r.linhas.map(l => l.valor).sort((a, b) => a - b)).toEqual([-8332.35, 964.22]);
    expect(r.situacoesIgnoradas).toEqual({});
  });
  it('descarta Cancelada e conta situações desconhecidas', () => {
    const r = parseStone([HEAD, L1.replace('Recebida', 'Cancelada'), L2.replace('Enviado', 'Agendada')].join('\n'));
    expect(r.linhas).toHaveLength(1);
    expect(r.situacoesIgnoradas).toEqual({ Cancelada: 1 });
    expect(r.situacoesDesconhecidas).toEqual({ Agendada: 1 });
  });
});

describe('custo com quantidade', () => {
  it('valor do custo = unitário × quantidade e concilia a saída', () => {
    const v = valorCusto({ valor: 33.25, quantidade: 2 });
    expect(v).toBe(66.5);
    const r = conciliar({
      linhas: [{ id: 'l', origem: 'inter', data: '2026-11-30', movimento: 'Compra no débito', descricao: 'Auto Pecas Marques', contraparte: null, valor: -66.5, fornecedor_id: null } as any],
      apelidos: [], usados: new Set(), feriados: new Set(), pagamentos: [], lancamentos: [],
      custos: [{ id: 'c', valor: v, data_compra: '2026-11-30', fornecedor_id: null }],
    });
    expect(r.vinculos.some((x: any) => x.ref_tipo === 'servico_custo' && x.ref_id === 'c')).toBe(true);
  });
});
