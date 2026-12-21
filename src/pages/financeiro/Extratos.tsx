import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { todaySP } from '@/lib/dates';
import { formatCurrency } from '@/lib/format';
import { preencherSaidaExtrato } from '@/lib/fechamento/saida';
import { vincularManual } from '@/lib/conciliacao/servico';
import { useExtratos, useReverterExtrato, type ExtratoLinha, type ExtratoVinculo } from '@/hooks/financeiro/useExtratos';
import { useFornecedores } from '@/hooks/useFornecedores';
import { useCategorias, useOrigens } from '@/hooks/financeiro/useFinanceiroData';
import type { Pendencia } from '@/hooks/useFechamento';
import { ExtratoItem, STATUS_EXTRATO, type ExtratoAcao } from '@/components/financeiro/extratos/ExtratoItem';
import { VincularDialog, IgnorarDialog } from '@/components/fechamento/PendenciaDialogs';
import { LancamentoSaidaDialog } from '@/components/financeiro/LancamentoSaidaDialog';
import { ServiceViewDialog } from '@/components/services/ServiceViewDialog';
import { ServiceDialog } from '@/components/services/ServiceDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

export default function Extratos() {
 const [params,setParams]=useSearchParams();const hoje=todaySP();const mes=hoje.slice(0,7);const [y,m]=mes.split('-').map(Number);
 const origem=params.get('origem')==='stone_vendas'?'stone_vendas':'inter';const ini=params.get('inicio')??`${mes}-01`;const fim=params.get('fim')??`${mes}-${new Date(y,m,0).getDate()}`;
 const status=params.get('status')??'todos';const busca=params.get('busca')??'';const pagina=Math.max(0,Number(params.get('pagina'))||0);
 const mudar=(chave:string,valor:string)=>setParams(prev=>{const next=new URLSearchParams(prev);next.set(chave,valor);if(chave!=='pagina')next.set('pagina','0');return next;});
 const q=useExtratos(origem,ini,fim,status,busca,pagina);const qc=useQueryClient();const rev=useReverterExtrato();
 const {data:fornecedores=[]}=useFornecedores();const {data:categorias=[]}=useCategorias();const {data:origens=[]}=useOrigens();
 const [acao,setAcao]=useState<{linha:ExtratoLinha;tipo:ExtratoAcao}|null>(null);const [os,setOs]=useState<string|null>(null);const [editar,setEditar]=useState<string|null>(null);const [lancamento,setLancamento]=useState<string|null>(null);
 const ld=useQuery({queryKey:['fin','extrato-lancamento',lancamento],enabled:!!lancamento,queryFn:async()=>{const {data,error}=await supabase.from('financeiro_lancamentos').select('*').eq('id',lancamento!).single();if(error)throw error;return data;}});
 const pendencia=(l:ExtratoLinha):Pendencia=>({data:l.data,lado:l.valor<0?'saida':'entrada',origem:l.origem,descricao:l.descricao,valor:l.valor,fornecedor_sugerido_id:l.fornecedor_id,fornecedor_sugerido:fornecedores.find(f=>f.id===l.fornecedor_id)?.nome??null,tipo_pendencia:l.valor<0?'saida_sem_vinculo':'entrada_sem_vinculo',regra_quase:l.regra_quase,pendencia_info:l.pendencia_info,ref_tipo:'extrato_linha',ref_id:l.id});
 const p=acao?pendencia(acao.linha):null;const fornecedor=p?fornecedores.find(f=>f.id===p.fornecedor_sugerido_id):undefined;
 const initial=p?preencherSaidaExtrato(p,fornecedor,categorias,origens,acao?.tipo==='insumo',acao?.linha.movimento):null;
 const invalidar=()=>{qc.invalidateQueries({queryKey:['extratos']});qc.invalidateQueries({queryKey:['fechamento']});qc.invalidateQueries({queryKey:['fin']});};
 const fechar=()=>{setAcao(null);invalidar();};
 const abrirVinculo=(v:ExtratoVinculo)=>v.servico_id?setOs(v.servico_id):setLancamento(v.ref_id);
 const reverter=()=>{if(!acao)return;rev.mutate({id:acao.linha.id,acao:acao.tipo as 'reverter'|'desvincular'},{onSuccess:r=>{toast.success('Alteração registrada');if(r.aviso)toast.warning('Não foi possível reprocessar; tente abrir o dia no Fechamento.');fechar();},onError:(e:any)=>toast.error(e.message)});};
 return <div className="space-y-4 animate-fade-in"><div className="flex justify-between flex-wrap gap-2"><h1 className="text-2xl font-bold">Extratos</h1><Button asChild variant="outline"><Link to="/financeiro">Financeiro</Link></Button></div>
 <Tabs value={origem} onValueChange={v=>mudar('origem',v)}><TabsList className="bg-card border border-border"><TabsTrigger value="inter">Inter</TabsTrigger><TabsTrigger value="stone_vendas">Stone (vendas)</TabsTrigger></TabsList></Tabs>
 <div className="grid grid-cols-2 lg:grid-cols-4 gap-3"><div><Label htmlFor="extrato-inicio">De</Label><Input id="extrato-inicio" type="date" value={ini} onChange={e=>mudar('inicio',e.target.value)}/></div><div><Label htmlFor="extrato-fim">Até</Label><Input id="extrato-fim" type="date" value={fim} onChange={e=>mudar('fim',e.target.value)}/></div><div><Label>Status</Label><Select value={status} onValueChange={v=>mudar('status',v)}><SelectTrigger aria-label="Status do extrato"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="todos">Todos</SelectItem>{Object.entries(STATUS_EXTRATO).map(([id,s])=><SelectItem key={id} value={id}>{s.titulo}</SelectItem>)}</SelectContent></Select></div><div><Label htmlFor="extrato-busca">Descrição ou valor</Label><Input id="extrato-busca" placeholder="Buscar descrição ou valor" value={busca} onChange={e=>mudar('busca',e.target.value)}/></div></div>
 {ini>fim&&<p role="alert" className="text-destructive">O início deve ser anterior ao fim.</p>}
 {q.isError?<p role="alert" className="text-destructive">Não foi possível carregar os extratos. <Button variant="outline" onClick={()=>q.refetch()}>Tentar novamente</Button></p>:q.isLoading?<p>Carregando extratos...</p>:q.data&&<>
 <div className="grid grid-cols-2 lg:grid-cols-4 gap-2" aria-label="Totais por status">{Object.entries(STATUS_EXTRATO).map(([id,s])=>{const t=q.data.totais.find(t=>t.status_visual===id);return <div key={id} className={`rounded-lg border p-3 ${s.cor}`}><p className="text-xs">{s.titulo} · {t?.qtd??0}</p><b>{formatCurrency(Number(t?.valor??0))}</b></div>;})}</div>
 {origem==='inter'&&q.data.saldos.length>0&&<details className="rounded border border-border bg-card p-3"><summary className="text-sm cursor-pointer">Saldos do dia no Inter</summary><div className="max-h-48 overflow-auto mt-2 text-xs space-y-1">{q.data.saldos.map(s=><p key={s.data} className="flex justify-between gap-4"><span>{s.data.split('-').reverse().join('/')}</span><b>{formatCurrency(Number(s.saldo))}</b></p>)}</div></details>}
 <p className="text-xs text-muted-foreground">{q.data.total} registros · Totais de todo o resultado filtrado</p>
 <div className="space-y-3">{q.data.linhas.length?q.data.linhas.map(l=><ExtratoItem key={l.id} linha={l} onAcao={tipo=>setAcao({linha:l,tipo})} onVinculo={abrirVinculo}/>):<p className="text-muted-foreground py-8 text-center">Nenhuma linha neste período e filtro.</p>}</div>
 <div className="flex justify-between gap-3"><Button variant="outline" disabled={pagina===0||q.isFetching} onClick={()=>mudar('pagina',String(pagina-1))}>Anterior</Button><span className="self-center text-sm">Página {pagina+1}</span><Button variant="outline" disabled={(pagina+1)*30>=q.data.total||q.isFetching} onClick={()=>mudar('pagina',String(pagina+1))}>Próxima</Button></div></>}
 {p&&acao?.tipo==='vincular'&&<VincularDialog p={p} onClose={fechar}/>}{p&&acao?.tipo==='ignorar'&&<IgnorarDialog p={p} onClose={fechar}/>}
 <LancamentoSaidaDialog open={!!p&&['lancar','insumo'].includes(acao?.tipo??'')} onOpenChange={o=>!o&&fechar()} initial={initial} onSaved={async id=>{if(!p)return;try{const {error}=await supabase.rpc('vincular_saidas',{p_linhas:[p.ref_id],p_refs:[{ref_tipo:'lancamento',ref_id:id}],p_acao:'vincular'});if(error)throw error;toast.success('Lançamento vinculado');}catch(e:any){toast.error(`Saída salva, mas não vinculada: ${e.message}`);}invalidar();}}/>
 <Dialog open={!!acao&&['reverter','desvincular'].includes(acao.tipo)} onOpenChange={o=>!o&&!rev.isPending&&setAcao(null)}><DialogContent className="max-w-md bg-popover"><DialogHeader><DialogTitle>{acao?.tipo==='desvincular'?'Desvincular grupo?':'Reverter linha ignorada?'}</DialogTitle></DialogHeader><p className="text-sm">{acao?.tipo==='desvincular'?'Todos os vínculos do grupo serão desfeitos e os dias afetados serão reprocessados.':'O motivo será limpo e o dia será reprocessado; a linha poderá ser conciliada automaticamente.'} Dias fechados impedem a alteração.</p><DialogFooter><Button variant="outline" onClick={()=>setAcao(null)}>Cancelar</Button><Button onClick={reverter} disabled={rev.isPending}>Confirmar</Button></DialogFooter></DialogContent></Dialog>
 {os&&<ServiceViewDialog serviceId={os} open onClose={()=>setOs(null)} onEdit={id=>{setOs(null);setEditar(id);}}/>}{editar&&<ServiceDialog serviceId={editar} open onClose={()=>{setEditar(null);invalidar();}}/>}
 <Dialog open={!!lancamento} onOpenChange={o=>!o&&setLancamento(null)}><DialogContent className="max-w-md bg-popover"><DialogHeader><DialogTitle>Lançamento vinculado</DialogTitle></DialogHeader>{ld.isLoading?<p>Carregando...</p>:ld.isError?<p role="alert">Não foi possível carregar o lançamento.</p>:ld.data&&<div className="space-y-2 text-sm"><p>{ld.data.descricao}</p><p>{ld.data.data.split('-').reverse().join('/')} · {formatCurrency(Number(ld.data.valor_realizado))} · {ld.data.status_pagamento}</p>{ld.data.observacoes&&<p className="whitespace-pre-line">{ld.data.observacoes}</p>}<Button asChild variant="link"><Link to="/financeiro">Abrir Financeiro</Link></Button></div>}<DialogFooter><Button variant="outline" onClick={()=>setLancamento(null)}>Fechar</Button></DialogFooter></DialogContent></Dialog>
 </div>;
}
