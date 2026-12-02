import { useQuery } from '@tanstack/react-query';
import { Mail } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';

interface Arquivo { nome: string; status: string; origem?: string; novas?: number; existentes?: number; motivo?: string; erro?: string }
interface Detalhes { remetente?: string; assunto?: string; arquivos?: Arquivo[] }

const COR: Record<string, string> = { ok: 'bg-green-500/15 text-green-400', erro: 'bg-red-500/15 text-red-400', rejeitado: 'bg-yellow-500/15 text-yellow-400', processando: 'bg-muted text-muted-foreground' };
const fmt = (s: string) => new Date(s).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function EmailImportCard() {
  const endereco = useQuery({ queryKey: ['config', 'email_inbound_endereco'], queryFn: async () => {
    const { data } = await supabase.from('config_integracoes').select('valor').eq('chave', 'email_inbound_endereco').maybeSingle();
    return typeof data?.valor === 'string' && data.valor.trim() ? data.valor : null;
  } });
  const remetentes = useQuery({ queryKey: ['extrato-email', 'remetentes'], retry: false, queryFn: async () => {
    const { data, error } = await supabase.functions.invoke('extrato-email', { method: 'GET' });
    if (error || !data?.ok) throw new Error('indisponível');
    return data.remetentes as string[];
  } });
  const execs = useQuery({ queryKey: ['integracao_execucoes', 'email'], refetchInterval: 60_000, queryFn: async () => {
    const { data, error } = await supabase.from('integracao_execucoes').select('id, inicio, status, mensagem_erro, linhas_novas, linhas_existentes, detalhes')
      .eq('integracao', 'email').order('inicio', { ascending: false }).limit(10);
    if (error) throw error;
    return data;
  } });

  return <div className="rounded-lg border border-border bg-card p-4 space-y-3">
    <div className="flex items-center gap-2"><Mail className="h-5 w-5 text-primary" /><h3 className="font-semibold">Importação por e-mail</h3></div>
    <div className="text-sm space-y-1">
      <p><span className="text-muted-foreground">Enviar para: </span>{endereco.data ? <span className="font-mono break-all">{endereco.data}</span> : <span className="text-muted-foreground">não configurado</span>}</p>
      <p><span className="text-muted-foreground">Remetentes permitidos: </span>
        {remetentes.isError ? 'não foi possível carregar' : remetentes.data ? (remetentes.data.length ? remetentes.data.join(', ') : 'nenhum cadastrado') : '…'}</p>
    </div>
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Últimas importações</p>
      {execs.data?.length === 0 && <p className="text-sm text-muted-foreground">Nenhum e-mail recebido ainda.</p>}
      {execs.data?.map(e => {
        const d = (e.detalhes ?? {}) as Detalhes;
        return <div key={e.id} className="rounded border border-border p-2 text-xs space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={COR[e.status] ?? ''} variant="outline">{e.status}</Badge>
            <span>{fmt(e.inicio)}</span><span className="text-muted-foreground truncate">{d.remetente}</span>
            {e.status === 'ok' && <span>{e.linhas_novas} novas · {e.linhas_existentes} já existentes</span>}
          </div>
          {d.assunto && <p className="text-muted-foreground truncate">{d.assunto}</p>}
          {d.arquivos?.map((a, i) => <p key={i}>{a.nome}: {a.status === 'ok' ? `${a.origem === 'inter' ? 'Inter' : a.origem === 'stone_vendas' ? 'Venda Stone' : 'Stone'} · ${a.novas} novas / ${a.existentes} existentes` : a.motivo ?? a.erro ?? a.status}</p>)}
          {e.mensagem_erro && <p className="text-red-400">{e.mensagem_erro}</p>}
        </div>;
      })}
    </div>
  </div>;
}
