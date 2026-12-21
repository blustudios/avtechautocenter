import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { useEmailImportHistorico } from '@/hooks/useEmailImportHistorico';
const mocks=vi.hoisted(()=>({calls:[] as any[]}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:(table:string)=>{mocks.calls.push(['from',table]);const q:any={};for(const method of ['select','eq','in','order','range'])q[method]=(...args:any[])=>{mocks.calls.push([method,...args]);return q;};q.then=(resolve:any)=>resolve({data:[{id:'1',status:'erro'}],count:53,error:null});return q;}}}));
const wrapper=({children}:any)=><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>{children}</QueryClientProvider>;
describe('Histórico paginado de e-mails',()=>{
 it('Consulta página completa no servidor e preserva o total',async()=>{mocks.calls.length=0;const {result}=renderHook(()=>useEmailImportHistorico(2,'todos',true),{wrapper});await waitFor(()=>expect(result.current.isSuccess).toBe(true));expect(mocks.calls).toContainEqual(['range',40,59]);expect(result.current.data?.total).toBe(53);expect(mocks.calls).toContainEqual(['eq','integracao','email']);});
 it('Erro inclui rejeitados e OK filtra somente sucesso',async()=>{mocks.calls.length=0;const {result}=renderHook(()=>useEmailImportHistorico(0,'erro',true),{wrapper});await waitFor(()=>expect(result.current.isSuccess).toBe(true));expect(mocks.calls).toContainEqual(['in','status',['erro','rejeitado']]);const ok=renderHook(()=>useEmailImportHistorico(0,'ok',true),{wrapper});await waitFor(()=>expect(ok.result.current.isSuccess).toBe(true));expect(mocks.calls).toContainEqual(['eq','status','ok']);});
});
