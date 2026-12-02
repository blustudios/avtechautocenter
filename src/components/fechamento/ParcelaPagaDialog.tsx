import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatCurrency } from '@/lib/format';
import type { Pendencia } from '@/hooks/useFechamento';

export interface CandidatoParcela { lancamento_id: string; descricao: string; data: string; valor_previsto: number; parcela: string | null; fornecedor: string | null }
const br = (d: string) => d.split('-').reverse().join('/');
export const candidatosDe = (p: Pendencia): CandidatoParcela[] => p.tipo_pendencia === 'parcela_em_aberto' ? (p.pendencia_info?.candidatos ?? []) : [];

export async function marcarParcelaPaga(linhaId: string, lancamentoId: string) {
  const { error } = await (supabase.rpc as any)('marcar_parcela_paga', { p_linha_id: linhaId, p_lancamento_id: lancamentoId });
  if (error) throw error;
}

function Resumo({ c, pago }: { c: CandidatoParcela; pago: number }) {
  return <div className="text-sm">
    <p className="font-medium">{c.descricao}{c.parcela && ` · ${c.parcela}`}</p>
    <p className="text-xs text-muted-foreground">Vencimento {br(c.data)}{c.fornecedor && ` · ${c.fornecedor}`}</p>
    <p className="text-xs">Previsto {formatCurrency(Number(c.valor_previsto))} × pago <span className="font-semibold">{formatCurrency(pago)}</span></p>
  </div>;
}

export function ParcelaPagaDialog({ p, onClose, onDone }: { p: Pendencia | null; onClose: () => void; onDone: () => void }) {
  const cands = p ? candidatosDe(p) : [];
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setSel(cands.length === 1 ? cands[0].lancamento_id : null); }, [p?.ref_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const pago = p ? Math.abs(Number(p.valor)) : 0;
  const confirmar = async () => {
    if (!p || !sel) return; setBusy(true);
    try { await marcarParcelaPaga(p.ref_id, sel); toast.success('Parcela marcada como paga'); onDone(); onClose(); }
    catch (e: any) { toast.error(e?.message || 'Erro'); } finally { setBusy(false); }
  };
  return <Dialog open={!!p} onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="max-w-md bg-popover border-border">
      <DialogHeader><DialogTitle>Marcar parcela como paga</DialogTitle>
        <DialogDescription>{p?.descricao} · {p && br(p.data)}</DialogDescription></DialogHeader>
      {cands.length === 1 ? <div className="rounded border border-border p-3"><Resumo c={cands[0]} pago={pago} /></div> :
        <ul className="space-y-2 max-h-72 overflow-auto">{cands.map(c => <li key={c.lancamento_id}>
          <button type="button" onClick={() => setSel(c.lancamento_id)} aria-pressed={sel === c.lancamento_id}
            className={`w-full text-left rounded border p-3 ${sel === c.lancamento_id ? 'border-primary bg-primary/10' : 'border-border'}`}><Resumo c={c} pago={pago} /></button>
        </li>)}</ul>}
      <p className="text-xs text-muted-foreground">O lançamento fica pago com o valor e a data do extrato e é vinculado a esta linha.</p>
      <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button>
        <Button onClick={confirmar} disabled={!sel || busy}>Confirmar pagamento</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function ParcelasLoteDialog({ itens, open, onClose, onDone }: { itens: Pendencia[]; open: boolean; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const confirmar = async () => {
    setBusy(true); let ok = 0; const erros: string[] = [];
    for (const p of itens) {
      try { await marcarParcelaPaga(p.ref_id, candidatosDe(p)[0].lancamento_id); ok++; } catch (e: any) { erros.push(`${candidatosDe(p)[0].descricao}: ${e?.message}`); }
    }
    setBusy(false); onDone();
    if (ok) toast.success(`${ok} parcela(s) marcada(s) como paga(s)`);
    if (erros.length) toast.error(erros.join('\n'));
    onClose();
  };
  return <Dialog open={open} onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="max-w-md bg-popover border-border">
      <DialogHeader><DialogTitle>Confirmar parcelas sugeridas ({itens.length})</DialogTitle></DialogHeader>
      <ul className="space-y-2 max-h-80 overflow-auto">{itens.map(p => <li key={p.ref_id} className="rounded border border-border p-3">
        <p className="text-xs text-muted-foreground break-words">{p.descricao}</p><Resumo c={candidatosDe(p)[0]} pago={Math.abs(Number(p.valor))} /></li>)}</ul>
      <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button>
        <Button onClick={confirmar} disabled={busy || !itens.length}>Confirmar todas</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
