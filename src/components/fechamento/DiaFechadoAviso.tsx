import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

/** Warning only: shows when any of the given business dates belongs to a closed day. */
export function DiaFechadoAviso({ datas }: { datas: (string | null | undefined)[] }) {
  const lista = [...new Set(datas.filter((d): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
  const { data: fechados = [] } = useQuery({
    queryKey: ['fechamento', 'fechados', lista],
    enabled: lista.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('fechamentos_dia').select('data').eq('status', 'fechado').in('data', lista);
      if (error) throw error;
      return (data || []).map(d => d.data);
    },
  });
  if (!fechados.length) return null;
  const br = fechados.map(d => d.split('-').reverse().join('/')).join(', ');
  return <div role="alert" className="flex items-start gap-2 rounded border border-yellow-500/40 bg-yellow-500/10 p-2 text-xs text-yellow-300">
    <Lock className="h-4 w-4 shrink-0" /><span>{fechados.length > 1 ? `Os dias ${br} estão fechados` : `Este dia (${br}) está fechado`}; reabra em Fechamento para alterar.</span>
  </div>;
}
