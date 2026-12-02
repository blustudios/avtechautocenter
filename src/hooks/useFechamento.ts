import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { todaySP } from '@/lib/dates';

export interface ResumoDia {
  data: string; status: 'sem_extrato' | 'pendente' | 'conciliado' | 'fechado'; pendencias_qtd: number; ignoradas_qtd: number;
  entradas_inter: number; saidas_inter: number; pix_stone: number; cartoes_esperado: number; cartoes_recebido: number;
  dinheiro_os: number; depositos_caixa: number; saques_caixa: number;
  saldo_inter_extrato: number | null; saldo_stone_extrato: number | null;
  contagem_dinheiro: number | null; saldo_dinheiro_sistema: number | null; diferenca_dinheiro: number | null;
  fechado_em: string | null; reaberto_em: string | null; motivo_reabertura: string | null; observacoes: string | null;
  vendas_stone_bruto: number; vendas_stone_liquido: number; vendas_stone_qtd: number; taxa_divergente_qtd: number;
}
export const ROTULO_ORIGEM: Record<string, string> = { inter: 'Inter', stone: 'Stone', stone_vendas: 'Venda Stone' };
export interface Pendencia {
  data: string; lado: string; origem: string; descricao: string; valor: number;
  fornecedor_sugerido_id: string | null; fornecedor_sugerido: string | null; tipo_pendencia: string;
  regra_quase: string | null; pendencia_info: any; ref_tipo: string; ref_id: string;
}

export function useResumoDias() {
  return useQuery({
    queryKey: ['fechamento', 'resumo'],
    queryFn: async () => {
      const { data, error } = await supabase.from('vw_fechamento_resumo_dia').select('*').order('data', { ascending: false }).limit(1000);
      if (error) throw error;
      return (data || []) as unknown as ResumoDia[];
    },
  });
}
export function usePendenciasDia(dia: string | null) {
  return useQuery({
    queryKey: ['fechamento', 'pendencias', dia],
    enabled: !!dia,
    queryFn: async () => {
      const { data, error } = await supabase.from('vw_conciliacao_pendencias').select('*').eq('data', dia!).order('valor');
      if (error) throw error;
      return (data || []) as unknown as Pendencia[];
    },
  });
}
/** Current system cash balance (financeiro_caixa of the current month). */
export function useSaldoDinheiroSistema() {
  return useQuery({
    queryKey: ['fin', 'caixa-saldo-hoje'],
    queryFn: async () => {
      const mes = todaySP().slice(0, 7) + '-01';
      const { data, error } = await supabase.from('financeiro_caixa').select('saldo_dinheiro').eq('mes_referencia', mes).maybeSingle();
      if (error) throw error;
      return Number(data?.saldo_dinheiro ?? 0);
    },
  });
}
