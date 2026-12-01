import { supabase } from '@/integrations/supabase/client';
import { CAIXA_MOVIMENTOS_INICIO, recalcSaldoDinheiro } from './caixaMovimentos';

export const FORMA_DINHEIRO = 'Dinheiro';
export const FORMA_PADRAO = 'Débito';
export const FORMAS_PADRAO = ['Débito', 'Dinheiro', 'PIX'];

export interface CustoLike {
  item: string;
  quantidade: number | string | null;
  valor: number | string | null;
  data_compra: string | null;
  forma_pagamento: string | null;
}

export function montarSaquesCusto(servicoId: string, custos: CustoLike[]) {
  return custos
    .filter(c => c.forma_pagamento === FORMA_DINHEIRO && c.data_compra && c.data_compra >= CAIXA_MOVIMENTOS_INICIO)
    .map(c => {
      const total = Math.round((Number(c.valor) || 0) * (Number(c.quantidade) || 1) * 100) / 100;
      return {
        mes_referencia: `${c.data_compra!.slice(0, 7)}-01`,
        data: c.data_compra!,
        tipo: 'saque' as const,
        valor: total,
        descricao: `Custo — ${c.item} (Serviço ${servicoId})`,
        servico_pagamento_id: null,
        servico_id: servicoId,
        origem: 'custo',
      };
    })
    .filter(m => m.valor > 0);
}

const db = supabase as any;

/** Recria os saques derivados dos custos em dinheiro de um serviço e recalcula os meses afetados. */
export async function syncSaquesCusto(servicoId: string, opts: { apagarApenas?: boolean } = {}) {
  const { data: antigos } = await db.from('financeiro_caixa_movimentos')
    .select('id, mes_referencia').eq('servico_id', servicoId).eq('origem', 'custo');
  const meses = new Set<string>((antigos || []).map((m: any) => m.mes_referencia));
  if (antigos?.length) {
    const { error } = await db.from('financeiro_caixa_movimentos').delete().eq('servico_id', servicoId).eq('origem', 'custo');
    if (error) throw error;
  }
  if (!opts.apagarApenas) {
    const { data: custos } = await db.from('servicos_custos')
      .select('item, quantidade, valor, data_compra, forma_pagamento').eq('servico_id', servicoId);
    const novos = montarSaquesCusto(servicoId, custos || []);
    if (novos.length) {
      const { error } = await db.from('financeiro_caixa_movimentos').insert(novos);
      if (error) throw error;
      novos.forEach(n => meses.add(n.mes_referencia));
    }
  }
  for (const m of [...meses].sort()) await recalcSaldoDinheiro(m);
}
