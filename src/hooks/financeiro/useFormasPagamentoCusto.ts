import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { FORMAS_PADRAO } from '@/lib/financeiro/custoCaixa';

export const FORMAS_CUSTO_KEY = ['formas_pagamento_custo'];

export function useFormasPagamentoCusto() {
  return useQuery({
    queryKey: FORMAS_CUSTO_KEY,
    staleTime: Infinity,
    queryFn: async () => {
      const { data } = await supabase.from('configuracoes_app').select('valor').eq('chave', 'formas_pagamento_custo').maybeSingle();
      const v = data?.valor;
      return Array.isArray(v) && v.length ? (v as string[]) : FORMAS_PADRAO;
    },
  });
}
