import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { reprocessar } from '@/lib/conciliacao/servico';
export interface ExtratoVinculo { ref_tipo: string; ref_id: string; valor: number; servico_id: string | null; descricao: string | null; grupo: string }
export interface ExtratoLinha { id:string; data:string; hora:string|null; ordem:number; movimento:string; descricao:string; valor:number; status:string; status_visual:string; regra_quase:string|null; pendencia_info:any; motivo_ignorado:string|null; fornecedor_id:string|null; origem:string; fechado:boolean; manual:boolean; vinculados:ExtratoVinculo[] }
export interface ExtratosResultado { linhas:ExtratoLinha[]; total:number; totais:{status_visual:string;qtd:number;valor:number}[]; saldos:{data:string;saldo:number}[] }
export function useExtratos(origem:string,inicio:string,fim:string,status:string,busca:string,pagina:number) {
 return useQuery({queryKey:['extratos',origem,inicio,fim,status,busca,pagina],enabled:!!inicio&&!!fim&&inicio<=fim,queryFn:async()=>{
  const {data,error}=await supabase.rpc('listar_extratos',{p_origem:origem,p_inicio:inicio,p_fim:fim,p_status:status,p_busca:busca,p_pagina:pagina});if(error)throw error;return data as unknown as ExtratosResultado;
 }});
}
export function useReverterExtrato() {
 const qc=useQueryClient();return useMutation({mutationFn:async({id,acao}:{id:string;acao:'reverter'|'desvincular'})=>{
  const {data,error}=await supabase.rpc('reverter_extrato',{p_id:id,p_acao:acao});if(error)throw error;
  const dias=[...new Set(data??[])].sort();
  if(dias.length) { try { await reprocessar(dias[0],dias[dias.length-1]); } catch { return { aviso:true }; } }
  return {aviso:false};
 },onSuccess:()=>{qc.invalidateQueries({queryKey:['extratos']});qc.invalidateQueries({queryKey:['fechamento']});qc.invalidateQueries({queryKey:['fin']});}});
}
