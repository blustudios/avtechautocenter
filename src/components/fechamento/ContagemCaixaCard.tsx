import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Banknote } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { todaySP } from '@/lib/dates';
import { formatCurrency } from '@/lib/format';
import { diferencaDinheiro } from '@/lib/conciliacao/fechamento';
import { useSaldoDinheiroSistema, type ResumoDia } from '@/hooks/useFechamento';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Button } from '@/components/ui/button';

export function ContagemCaixaCard({ hoje }: { hoje?: ResumoDia }) {
  const qc = useQueryClient();
  const { data: sistema = 0 } = useSaldoDinheiroSistema();
  const [valor, setValor] = useState('0');
  const [saving, setSaving] = useState(false);
  const contado = parseFloat(valor) || 0;
  const salvar = async () => {
    setSaving(true);
    try {
      const { error } = await supabase.from('fechamentos_dia').upsert({
        data: todaySP(), contagem_dinheiro: contado, contagem_em: new Date().toISOString(),
        saldo_dinheiro_sistema: sistema, diferenca_dinheiro: diferencaDinheiro(contado, sistema),
      }, { onConflict: 'data' });
      if (error) throw error;
      toast.success('Contagem registrada');
      qc.invalidateQueries({ queryKey: ['fechamento'] });
    } catch (e: any) { toast.error(e?.message || 'Erro ao salvar'); } finally { setSaving(false); }
  };
  const ultima = hoje?.contagem_dinheiro;
  const dif = diferencaDinheiro(contado, sistema);
  return <div className="rounded-lg border border-border bg-card p-4 space-y-3">
    <div className="flex items-center gap-2"><Banknote className="h-5 w-5 text-primary" /><h2 className="font-semibold">Contagem do caixa (hoje)</h2></div>
    <div className="grid grid-cols-2 gap-2 text-sm">
      <div><p className="text-xs text-muted-foreground">Saldo no sistema</p><p className="font-semibold">{formatCurrency(sistema)}</p></div>
      <div><p className="text-xs text-muted-foreground">Última contagem</p><p className="font-semibold">{ultima == null ? '—' : formatCurrency(Number(ultima))}</p></div>
    </div>
    <div>
      <label className="text-xs text-muted-foreground" htmlFor="contagem">Valor contado</label>
      <CurrencyInput value={valor} onChange={setValor} className="bg-background text-lg h-12" />
      <p className={`mt-1 text-sm font-medium ${dif === 0 ? 'text-green-400' : 'text-red-400'}`}>Diferença: {formatCurrency(dif)}</p>
    </div>
    <Button className="w-full h-11" onClick={salvar} disabled={saving}>Registrar contagem</Button>
  </div>;
}
