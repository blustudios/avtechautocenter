import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { formatCurrency } from '@/lib/format';
import { acaoPrincipal, candidatosParcela, DICA_QUASE, podeLancar, tituloPendencia } from '@/lib/fechamento/pendencias';
import type { Pendencia } from '@/hooks/useFechamento';

export type AcaoPendencia = 'principal' | 'vincular' | 'lancar' | 'ignorar' | 'apelido' | 'parcela' | 'insumo';

export function PendenciaItem({ p, somenteLeitura, onAcao }: { p: Pendencia; somenteLeitura: boolean; onAcao: (a: AcaoPendencia) => void }) {
  const acao = acaoPrincipal(p);
  const extrato = p.ref_tipo === 'extrato_linha';
  const info = p.pendencia_info;
  const dica = p.regra_quase && p.regra_quase !== 'parcela_em_aberto' ? `${DICA_QUASE[p.regra_quase] ?? p.regra_quase}${p.regra_quase === 'cartoes' && info ? ` — esperado ${formatCurrency(info.esperado)}, recebido ${formatCurrency(info.recebido)}` : ''}` : null;
  const extras: { k: AcaoPendencia; label: string }[] = [
    podeLancar(p) && { k: 'insumo' as const, label: 'Lançar como insumo' },
    acao.tipo !== 'vincular' && { k: 'vincular' as const, label: 'Vincular manualmente' },
    acao.tipo !== 'lancar' && podeLancar(p) && { k: 'lancar' as const, label: 'Lançar' },
    { k: 'ignorar' as const, label: 'Ignorar' },
    extrato && !p.fornecedor_sugerido_id && { k: 'apelido' as const, label: 'Salvar apelido' },
    acao.tipo !== 'parcela' && extrato && candidatosParcela(p).length > 0 && { k: 'parcela' as const, label: 'Marcar parcela paga' },
  ].filter(Boolean) as { k: AcaoPendencia; label: string }[];
  return <li className="rounded-lg border border-border p-3 space-y-2">
    <p className="text-sm break-words">{tituloPendencia(p)}</p>
    {dica && <p className="text-xs text-yellow-300">{dica}</p>}
    {!somenteLeitura && <div className="flex items-center gap-2">
      <Button size="sm" className="flex-1 sm:flex-none h-10" onClick={() => onAcao('principal')}>{acao.rotulo}</Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button size="icon" variant="outline" className="h-10 w-10" aria-label="Mais ações"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">{extras.map(e => <DropdownMenuItem key={e.k} onSelect={() => onAcao(e.k)}>{e.label}</DropdownMenuItem>)}</DropdownMenuContent>
      </DropdownMenu>
    </div>}
  </li>;
}
