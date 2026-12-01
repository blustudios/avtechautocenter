import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useFormasPagamentoCusto } from '@/hooks/financeiro/useFormasPagamentoCusto';
import { FORMA_DINHEIRO } from '@/lib/financeiro/custoCaixa';

interface Props { value: string; onChange: (v: string) => void; className?: string }

export function FormaPagamentoCustoSelect({ value, onChange, className }: Props) {
  const { data: formas = [] } = useFormasPagamentoCusto();
  const [pending, setPending] = useState<string | null>(null);
  const opcoes = value && !formas.includes(value) ? [...formas, value] : formas;

  const handle = (v: string) => {
    if (v === value) return;
    if (v === FORMA_DINHEIRO || value === FORMA_DINHEIRO) setPending(v);
    else onChange(v);
  };

  const entrando = pending === FORMA_DINHEIRO;
  return (
    <>
      <Select value={value} onValueChange={handle}>
        <SelectTrigger className={className} aria-label="Forma de Pagamento"><SelectValue placeholder="Forma de Pagamento" /></SelectTrigger>
        <SelectContent>
          {opcoes.map(f => <SelectItem key={f} value={f}>{f}</SelectItem>)}
        </SelectContent>
      </Select>
      <AlertDialog open={pending !== null} onOpenChange={o => { if (!o) setPending(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-primary" /> Confirmar forma de pagamento
            </AlertDialogTitle>
            <AlertDialogDescription>
              {entrando
                ? 'Este custo vai entrar como saque no caixa em dinheiro.'
                : 'Este custo será excluído do histórico do caixa em dinheiro.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (pending) onChange(pending); setPending(null); }}>Confirmar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
