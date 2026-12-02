import { useEffect, useState } from 'react';
import { DiaFechadoAviso } from '@/components/fechamento/DiaFechadoAviso';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CurrencyInput } from '@/components/ui/currency-input';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { useOrigens, Lancamento } from '@/hooks/financeiro/useFinanceiroData';
import { valorInicialPagamento } from '@/lib/financeiro/pagamento';
import { format, parseISO, startOfMonth } from 'date-fns';

interface Props {
  lancamento: Lancamento | null;
  onOpenChange: (v: boolean) => void;
}

export function PagarLancamentoDialog({ lancamento, onOpenChange }: Props) {
  const qc = useQueryClient();
  const { data: origens } = useOrigens();
  const [data, setData] = useState('');
  const [valor, setValor] = useState('0');
  const [origemId, setOrigemId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!lancamento) return;
    setData(lancamento.data);
    setValor(String(valorInicialPagamento(lancamento)));
    setOrigemId(lancamento.origem_id || '');
  }, [lancamento]);

  const origensSaida = (origens || []).filter(o => o.tipo === 'saida' && !o.is_system);

  const pagar = async () => {
    if (!lancamento) return;
    if (!data) { toast.error('Data de pagamento obrigatória'); return; }
    const v = parseFloat(valor) || 0;
    if (v <= 0) { toast.error('Informe um valor maior que zero'); return; }
    setSaving(true);
    const { error } = await supabase.from('financeiro_lancamentos').update({
      status_pagamento: 'pago',
      data,
      valor_realizado: v,
      origem_id: origemId || null,
      mes_referencia: format(startOfMonth(parseISO(data)), 'yyyy-MM-dd'),
    }).eq('id', lancamento.id);
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ['fin'] });
    toast.success('Pagamento registrado');
    onOpenChange(false);
  };

  return (
    <Dialog open={!!lancamento} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm bg-popover border-border">
        <DialogHeader>
          <DialogTitle>Dar baixa no pagamento</DialogTitle>
        </DialogHeader>
        {lancamento && <p className="text-sm text-muted-foreground truncate">{lancamento.descricao}</p>}
        <div className="space-y-3">
          <DiaFechadoAviso datas={[data]} />
          <div>
            <Label>Data de pagamento</Label>
            <Input type="date" value={data} onChange={e => setData(e.target.value)} className="bg-card border-border" />
          </div>
          <div>
            <Label>Valor realizado</Label>
            <CurrencyInput value={valor} onChange={setValor} />
          </div>
          <div>
            <Label>Origem da saída</Label>
            <Select value={origemId} onValueChange={setOrigemId}>
              <SelectTrigger className="bg-card border-border"><SelectValue placeholder="Selecione..." /></SelectTrigger>
              <SelectContent>
                {origensSaida.map(o => <SelectItem key={o.id} value={o.id}>{o.nome}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="destructive" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={pagar} disabled={saving} className="bg-green-600 hover:bg-green-700 text-white">
            {saving ? 'Salvando...' : 'Pagar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
