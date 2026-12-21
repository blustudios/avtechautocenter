import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { EmailImportHistoricoDialog } from './EmailImportHistoricoDialog';
import { EmailImportLista } from './EmailImportLista';
import { useQuery } from '@tanstack/react-query';
import { Mail } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

export function EmailImportCard() {
  const [historico, setHistorico] = useState(false);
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
      .eq('integracao', 'email').order('inicio', { ascending: false }).order('id', { ascending: false }).limit(3);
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
      {execs.isError && <p role="alert">Não foi possível carregar as importações.</p>}
      <EmailImportLista itens={(execs.data ?? []) as any} />
      <Button variant="outline" onClick={() => setHistorico(true)}>Histórico</Button>
      {historico && <EmailImportHistoricoDialog onClose={() => setHistorico(false)} />}

    </div>
  </div>;
}
