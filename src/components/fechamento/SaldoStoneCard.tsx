import { useQuery } from '@tanstack/react-query';
import { Wallet } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrency } from '@/lib/format';

export interface SaldoStone { corte: string | null; liquido_vendas: number; transferencias: number; saldo: number }

export function useSaldoStone() {
  return useQuery({
    queryKey: ['fechamento', 'saldo-stone'],
    queryFn: async (): Promise<SaldoStone | null> => {
      const { data, error } = await (supabase.rpc as any)('saldo_estimado_stone');
      if (error) throw error;
      const r = (data as any[])?.[0];
      return r ? { corte: r.corte, liquido_vendas: Number(r.liquido_vendas), transferencias: Number(r.transferencias), saldo: Number(r.saldo) } : null;
    },
  });
}

export function SaldoStoneCard() {
  const { data, isLoading, error } = useSaldoStone();
  if (!isLoading && !error && !data?.corte) return null;
  const br = (d: string) => d.split('-').reverse().join('/');
  return <section aria-label="Saldo estimado na Stone" className="rounded-lg border border-border bg-card p-4">
    <div className="flex items-center gap-2 mb-2"><Wallet className="h-4 w-4 text-primary" /><h2 className="font-semibold">Saldo estimado na Stone</h2></div>
    {error ? <p className="text-sm text-red-400">Não foi possível calcular o saldo.</p> : isLoading ? <Skeleton className="h-16" /> : <>
      <p className="text-2xl font-bold">{formatCurrency(data!.saldo)}</p>
      <p className="text-xs text-muted-foreground">Desde {br(data!.corte!)}: vendas líquidas {formatCurrency(data!.liquido_vendas)} − transferências recebidas no Inter {formatCurrency(data!.transferencias)}. Confira com o app da Stone.</p>
    </>}
  </section>;
}
