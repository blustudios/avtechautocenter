import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Plus, Trash2, Pencil, Check, X } from 'lucide-react';
import { toast } from 'sonner';
import { useFormasPagamentoCusto, FORMAS_CUSTO_KEY } from '@/hooks/financeiro/useFormasPagamentoCusto';
import { FORMA_DINHEIRO } from '@/lib/financeiro/custoCaixa';

export function FormasPagamentoCustoSection() {
  const qc = useQueryClient();
  const { data: formas = [] } = useFormasPagamentoCusto();
  const [nova, setNova] = useState('');
  const [editing, setEditing] = useState<{ old: string; nome: string } | null>(null);

  const salvarLista = async (lista: string[]) => {
    const { error } = await supabase.from('configuracoes_app')
      .upsert({ chave: 'formas_pagamento_custo', valor: lista as any }, { onConflict: 'chave' });
    if (error) throw error;
    qc.invalidateQueries({ queryKey: FORMAS_CUSTO_KEY });
  };

  const existe = (n: string) => formas.some(f => f.toLowerCase() === n.toLowerCase());

  const add = async () => {
    const n = nova.trim();
    if (!n) return;
    if (existe(n)) { toast.error('Essa forma já existe.'); return; }
    try { await salvarLista([...formas, n]); setNova(''); toast.success('Forma adicionada'); }
    catch (e: any) { toast.error(e?.message || 'Erro'); }
  };

  const remover = async (f: string) => {
    const { count } = await (supabase as any).from('servicos_custos').select('id', { count: 'exact', head: true }).eq('forma_pagamento', f);
    if ((count || 0) > 0) { toast.error('Esta forma está em uso e não pode ser removida.'); return; }
    if (!confirm(`Excluir forma "${f}"?`)) return;
    try { await salvarLista(formas.filter(x => x !== f)); toast.success('Forma removida'); }
    catch (e: any) { toast.error(e?.message || 'Erro'); }
  };

  const salvarEdicao = async () => {
    if (!editing) return;
    const n = editing.nome.trim();
    if (!n) return;
    if (n !== editing.old && existe(n)) { toast.error('Essa forma já existe.'); return; }
    try {
      await (supabase as any).from('servicos_custos').update({ forma_pagamento: n }).eq('forma_pagamento', editing.old);
      await salvarLista(formas.map(x => x === editing.old ? n : x));
      setEditing(null); toast.success('Atualizado');
    } catch (e: any) { toast.error(e?.message || 'Erro'); }
  };

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-foreground">Formas de pagamento de custos</h2>
      <p className="text-xs text-muted-foreground">"Dinheiro" é fixa: custos em dinheiro entram como saque no caixa.</p>
      <div className="flex gap-2">
        <Input value={nova} onChange={e => setNova(e.target.value)} placeholder="Nova forma" className="bg-card border-border" />
        <Button onClick={add} aria-label="Adicionar forma"><Plus className="w-4 h-4" /></Button>
      </div>
      <div className="space-y-2">
        {formas.map(f => {
          const fixa = f === FORMA_DINHEIRO;
          const isEd = editing?.old === f;
          return (
            <div key={f} className="flex items-center gap-2 bg-card border border-border rounded-md px-3 py-2">
              {isEd ? (
                <>
                  <Input value={editing!.nome} onChange={e => setEditing({ ...editing!, nome: e.target.value })} className="h-8 bg-background border-border" />
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={salvarEdicao}><Check className="w-4 h-4" /></Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditing(null)}><X className="w-4 h-4" /></Button>
                </>
              ) : (
                <>
                  <span className="flex-1 text-sm text-foreground">{f}</span>
                  {fixa ? <Badge variant="secondary" className="text-xs">Sistema</Badge> : (
                    <>
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditing({ old: f, nome: f })}><Pencil className="w-3.5 h-3.5" /></Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:bg-destructive/10" onClick={() => remover(f)}><Trash2 className="w-3.5 h-3.5" /></Button>
                    </>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
