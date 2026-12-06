import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { todaySP } from '@/lib/dates';
import { CAIXA_MOVIMENTOS_INICIO, calcSaldoDinheiro } from '@/lib/financeiro/caixaMovimentos';
import type { MovimentoDia } from '@/lib/conciliacao/fechamento';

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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const dbx = supabase as any;
/** Per-day movement flags (statement, paid OS payments, Stone machine use, paid expenses, cash) and holidays for a range. */
export function useMovimentoDias(ini: string, fim: string) {
  return useQuery({
    queryKey: ['fechamento', 'movimento', ini, fim],
    queryFn: async () => {
      const [m, f] = await Promise.all([
        dbx.from('vw_fechamento_movimento_dia').select('*').gte('data', ini).lte('data', fim).limit(2000),
        supabase.from('feriados').select('data').gte('data', ini).lte('data', fim),
      ]);
      if (m.error) throw m.error;
      if (f.error) throw f.error;
      return { mov: new Map<string, MovimentoDia>((m.data || []).map((x: MovimentoDia) => [x.data, x])), feriados: new Set<string>((f.data || []).map(x => x.data)) };
    },
  });
}
/** Source status line: last Stone sales line import and whether the e-mail inbox is configured. */
export function useStatusFontes() {
  return useQuery({
    queryKey: ['fechamento', 'fontes'],
    queryFn: async () => {
      const [s, e] = await Promise.all([
        supabase.from('extrato_linhas').select('created_at').eq('origem', 'stone_vendas').order('created_at', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('config_integracoes').select('valor').eq('chave', 'email_inbound_endereco').maybeSingle(),
      ]);
      return { stoneUltimo: (s.data?.created_at as string) ?? null, emailAtivo: typeof e.data?.valor === 'string' && !!(e.data.valor as string).trim() };
    },
  });
}
export interface OsDinheiro { id: string; servico_id: string; valor: number; cliente: string | null; depositado: boolean }
/** Cash received in OS on the day, which of them have a deposit (by servico_id), and the system cash balance at end of day. */
export function useDinheiroDia(dia: string) {
  return useQuery({
    queryKey: ['fin', 'fechamento-dinheiro', dia],
    queryFn: async () => {
      const mesRef = `${dia.slice(0, 7)}-01`;
      const [y, mm] = dia.split('-').map(Number);
      const prevRef = new Date(Date.UTC(y, mm - 2, 1)).toISOString().slice(0, 10);
      const { data: pags, error } = await supabase.from('servicos_pagamentos').select('id, servico_id, valor, servicos(clientes(nome))')
        .eq('tipo', 'Dinheiro').eq('pago', true).eq('data_pagamento', dia);
      if (error) throw error;
      const ids = [...new Set((pags || []).map(p => p.servico_id))];
      const dep = ids.length ? await dbx.from('financeiro_caixa_movimentos').select('servico_id').eq('tipo', 'deposito').in('servico_id', ids) : { data: [] };
      const comDep = new Set((dep.data || []).map((x: any) => x.servico_id));
      const os: OsDinheiro[] = (pags || []).map((p: any) => ({ id: p.id, servico_id: p.servico_id, valor: Number(p.valor), cliente: p.servicos?.clientes?.nome ?? null, depositado: comDep.has(p.servico_id) }));
      let saldo: number;
      if (mesRef >= CAIXA_MOVIMENTOS_INICIO) {
        const [{ data: prev }, { data: movs }] = await Promise.all([
          supabase.from('financeiro_caixa').select('saldo_dinheiro').eq('mes_referencia', prevRef).maybeSingle(),
          dbx.from('financeiro_caixa_movimentos').select('tipo, valor').eq('mes_referencia', mesRef).lte('data', dia),
        ]);
        saldo = calcSaldoDinheiro(Number(prev?.saldo_dinheiro ?? 0), movs || []);
      } else {
        const { data: cur } = await supabase.from('financeiro_caixa').select('saldo_dinheiro').eq('mes_referencia', mesRef).maybeSingle();
        saldo = Number(cur?.saldo_dinheiro ?? 0);
      }
      return { os, saldoSistema: saldo };
    },
  });
}
