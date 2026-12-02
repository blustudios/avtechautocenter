import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Landmark, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const br = (d: string) => d.split('-').reverse().join('/');
interface Execucao { inicio: string; status: string; acao: string; linhas_novas: number; mensagem_erro: string | null }
interface DiaComp { data: string; api: { qtd: number; entradas: number; saidas: number }; csv: { qtd: number; entradas: number; saidas: number }; so_api: { valor: number; movimento: string; descricao: string }[]; so_csv: { valor: number; movimento: string; descricao: string }[] }

export function useInterApiInfo() {
  return useQuery({
    queryKey: ['inter-api'],
    queryFn: async () => {
      const [cfg, ult, ultOk] = await Promise.all([
        db.from('config_integracoes').select('valor').eq('chave', 'inter_api_inicio').maybeSingle(),
        db.from('integracao_execucoes').select('inicio, status, acao, linhas_novas, mensagem_erro').eq('integracao', 'inter').eq('acao', 'sincronizar').order('inicio', { ascending: false }).limit(1).maybeSingle(),
        db.from('integracao_execucoes').select('inicio').eq('integracao', 'inter').eq('acao', 'sincronizar').eq('status', 'ok').order('inicio', { ascending: false }).limit(1).maybeSingle(),
      ]);
      return { virada: (cfg.data?.valor as string) ?? null, ultima: (ult.data as Execucao) ?? null, ultimaOk: (ultOk.data?.inicio as string) ?? null };
    },
  });
}

async function chamar(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('inter-extrato', { body });
  if (error) throw new Error('Não foi possível falar com a integração do Inter.');
  if (!data?.ok) throw new Error(data?.error ?? 'Falha na integração do Inter.');
  return data;
}

export function InterApiCard() {
  const qc = useQueryClient();
  const { data } = useInterApiInfo();
  const [busy, setBusy] = useState<string | null>(null);
  const [comparar, setComparar] = useState(false);
  const [ini, setIni] = useState('2026-11-01');
  const [fim, setFim] = useState('2026-11-30');
  const [dias, setDias] = useState<DiaComp[] | null>(null);

  const run = async (nome: string, fn: () => Promise<void>) => {
    setBusy(nome);
    try { await fn(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); qc.invalidateQueries({ queryKey: ['inter-api'] }); }
  };
  const testar = () => run('teste', async () => { const r = await chamar({ acao: 'teste' }); toast.success(`Conexão OK. Saldo disponível: ${formatCurrency(r.saldo)}`); });
  const sincronizar = () => run('sync', async () => {
    const r = await chamar({ acao: 'sincronizar' });
    toast.success(`Sincronizado ${br(r.inicio ?? '')}–${br(r.fim ?? '')}: ${r.novas} linhas novas, ${r.existentes} já existiam.`);
    qc.invalidateQueries({ queryKey: ['fechamento'] });
  });
  const rodarComparacao = () => run('comp', async () => { const r = await chamar({ acao: 'comparar', inicio: ini, fim }); setDias(r.dias); });

  const u = data?.ultima;
  return <div className="rounded-lg border border-border bg-card p-4 space-y-3">
    <div className="flex items-center gap-2"><Landmark className="h-5 w-5 text-primary" /><h2 className="font-semibold">Banco Inter (automático)</h2></div>
    <div className="text-sm text-muted-foreground space-y-1">
      <p>Via API a partir de <span className="text-foreground">{data?.virada ? br(data.virada) : '—'}</span>. Antes disso, use o CSV.</p>
      <p>Última sincronização: {u ? <>
        <span className="text-foreground">{new Date(u.inicio).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</span>{' · '}
        {u.status === 'ok' ? <span className="text-green-400">ok, {u.linhas_novas} linhas novas</span>
          : u.status === 'erro' ? <span className="text-red-400">erro: {u.mensagem_erro}</span> : <span>em andamento</span>}
      </> : 'nenhuma ainda'}</p>
      <p className="text-xs">Automática todos os dias às 06:30 e 22:30.</p>
    </div>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={testar} disabled={!!busy}>{busy === 'teste' && <Loader2 className="h-4 w-4 animate-spin" />}Testar conexão</Button>
      <Button size="sm" onClick={sincronizar} disabled={!!busy}>{busy === 'sync' && <Loader2 className="h-4 w-4 animate-spin" />}Sincronizar agora</Button>
      <Button size="sm" variant="ghost" onClick={() => setComparar(true)} disabled={!!busy}>Comparar com CSV (período)</Button>
    </div>

    <Dialog open={comparar} onOpenChange={setComparar}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Comparar API do Inter com o CSV importado</DialogTitle></DialogHeader>
        <div className="flex flex-wrap items-end gap-2">
          <div><Label htmlFor="cmp-ini">De</Label><Input id="cmp-ini" type="date" value={ini} onChange={e => setIni(e.target.value)} /></div>
          <div><Label htmlFor="cmp-fim">Até</Label><Input id="cmp-fim" type="date" value={fim} onChange={e => setFim(e.target.value)} /></div>
          <Button onClick={rodarComparacao} disabled={!!busy || !ini || !fim}>{busy === 'comp' && <Loader2 className="h-4 w-4 animate-spin" />}Comparar</Button>
        </div>
        <p className="text-xs text-muted-foreground">Nada é gravado; serve só para validar.</p>
        {dias && (dias.length === 0 ? <p className="text-sm">Nenhuma transação no período.</p> :
          <div className="overflow-x-auto"><table className="w-full text-xs">
            <thead><tr className="text-muted-foreground text-left"><th className="p-1">Dia</th><th className="p-1">Qtd API/CSV</th><th className="p-1">Entradas API/CSV</th><th className="p-1">Saídas API/CSV</th><th className="p-1">Sem par</th></tr></thead>
            <tbody>{dias.map(d => {
              const ok = d.so_api.length === 0 && d.so_csv.length === 0;
              return <tr key={d.data} className={`border-t border-border ${ok ? '' : 'bg-yellow-500/10'}`}>
                <td className="p-1">{br(d.data)}</td><td className="p-1">{d.api.qtd}/{d.csv.qtd}</td>
                <td className="p-1">{formatCurrency(d.api.entradas)} / {formatCurrency(d.csv.entradas)}</td>
                <td className="p-1">{formatCurrency(d.api.saidas)} / {formatCurrency(d.csv.saidas)}</td>
                <td className="p-1">{ok ? <span className="text-green-400">ok</span> : <ul>
                  {d.so_api.map((x, i) => <li key={`a${i}`}>Só API: {x.movimento} · {x.descricao} · {formatCurrency(x.valor)}</li>)}
                  {d.so_csv.map((x, i) => <li key={`c${i}`}>Só CSV: {x.movimento} · {x.descricao} · {formatCurrency(x.valor)}</li>)}
                </ul>}</td>
              </tr>;
            })}</tbody>
          </table></div>)}
        <DialogFooter><Button variant="outline" onClick={() => setComparar(false)}>Fechar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
