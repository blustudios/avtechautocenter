import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { EmailExecucao } from '@/components/fechamento/EmailImportLista';
export const STATUS_EMAIL_ERRO = ['erro','rejeitado'];
export function useEmailImportHistorico(pagina: number, status: string, enabled: boolean) {
 return useQuery({queryKey:['integracao_execucoes','email','historico',pagina,status],enabled,queryFn:async()=>{
  let q=supabase.from('integracao_execucoes').select('id,inicio,status,mensagem_erro,linhas_novas,linhas_existentes,detalhes',{count:'exact'}).eq('integracao','email');
  if(status==='ok')q=q.eq('status','ok'); if(status==='erro')q=q.in('status',STATUS_EMAIL_ERRO);
  const {data,count,error}=await q.order('inicio',{ascending:false}).order('id',{ascending:false}).range(pagina*20,pagina*20+19);if(error)throw error;return {itens:(data??[]) as EmailExecucao[],total:count??0};
 }});
}
