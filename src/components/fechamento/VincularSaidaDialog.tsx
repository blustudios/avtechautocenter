import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { formatCurrency } from '@/lib/format';
import { addDias, diffDias } from '@/lib/conciliacao/datas';
import { acharCombinacoes } from '@/lib/conciliacao/regras';
import { normalizarTexto } from '@/lib/fornecedores/match';
import { valorCusto, reprocessar } from '@/lib/conciliacao/servico';
import type { Pendencia } from '@/hooks/useFechamento';
import type { PreSelecao } from './PendenciaDialogs';

interface Candidato { ref_tipo: 'servico_custo' | 'lancamento'; ref_id: string; descricao: string; data: string; valor: number; fornecedor_id: string | null; servico_id?: string }
const chave = (c: Pick<Candidato, 'ref_tipo' | 'ref_id'>) => `${c.ref_tipo}:${c.ref_id}`;
const br = (d: string) => d.split('-').reverse().join('/');
async function todas(q: (a: number,b: number) => PromiseLike<any>) {
  const out: any[] = [];
  for (let a=0;;a+=1000) { const r=await q(a,a+999); if(r.error) throw r.error; out.push(...(r.data ?? [])); if((r.data?.length ?? 0)<1000) return out; }
}

export function VincularSaidaDialog({ p, pre, onClose }: { p: Pendencia; pre?: PreSelecao | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [ini,setIni] = useState(addDias(p.data,-3));
  const [fim,setFim] = useState(addDias(p.data,1));
  const [busca,setBusca] = useState('');
  const combo = p.pendencia_info?.combinacoes?.[0] ?? [];
  const [sel,setSel] = useState<Set<string>>(() => new Set(pre ? [`${pre.ref_tipo}:${pre.ref_id}`] : combo.map((c:any) => `${c.ref_tipo ?? 'servico_custo'}:${c.id}`)));
  const [linhasSel,setLinhasSel] = useState<Set<string>>(() => new Set([p.ref_id, ...(p.regra_quase === 'custo_dividido' ? p.pendencia_info?.linhas ?? [] : [])]));
  const [confirmar,setConfirmar] = useState<'insumo'|'ajustar'|null>(null);
  const query = useQuery({ queryKey:['fechamento','saidas-candidatos',p.ref_id,ini,fim], enabled: !!ini && !!fim && ini<=fim, queryFn:async () => {
    const { data:linha,error }=await supabase.from('extrato_linhas').select('*').eq('id',p.ref_id).single(); if(error) throw error;
    const [cs,ls,vs,extratos,fechados,origens]=await Promise.all([
      todas((a,b)=>supabase.from('servicos_custos').select('id,item,valor,quantidade,data_compra,fornecedor_id,servico_id').neq('forma_pagamento','Dinheiro').gte('data_compra',ini).lte('data_compra',fim).order('id').range(a,b)),
      todas((a,b)=>supabase.from('financeiro_lancamentos').select('id,data,descricao,valor_realizado,fornecedor_id,origem_id').eq('tipo','saida').eq('status_pagamento','pago').gt('valor_realizado',0).gte('data',ini).lte('data',fim).order('id').range(a,b)),
      todas((a,b)=>supabase.from('conciliacao_vinculos').select('ref_tipo,ref_id,extrato_linha_id').order('id').range(a,b)),
      todas((a,b)=>supabase.from('extrato_linhas').select('id,data,descricao,valor,fornecedor_id').eq('origem','inter').eq('status','pendente').lt('valor',0).gte('data',ini).lte('data',fim).order('id').range(a,b)),
      supabase.from('fechamentos_dia').select('data').eq('status','fechado').gte('data',ini).lte('data',fim),
      supabase.from('financeiro_origens').select('id').eq('nome','Dinheiro'),
    ]);
    if(fechados.error) throw fechados.error; if(origens.error) throw origens.error;
    const usados=new Set(vs.map(v=>`${v.ref_tipo}:${v.ref_id}`));
    const dias=new Set((fechados.data??[]).map(f=>f.data)); const cash=new Set((origens.data??[]).map(o=>o.id));
    const candidatos:Candidato[]=[...cs.map(c=>({ref_tipo:'servico_custo' as const,ref_id:c.id,descricao:`${c.item} · OS ${c.servico_id}`,data:c.data_compra,valor:valorCusto(c),fornecedor_id:c.fornecedor_id,servico_id:c.servico_id})),...ls.filter(l=>!cash.has(l.origem_id)).map(l=>({ref_tipo:'lancamento' as const,ref_id:l.id,descricao:l.descricao,data:l.data,valor:Number(l.valor_realizado),fornecedor_id:l.fornecedor_id}))]
      .filter(c=>!usados.has(chave(c)) && !dias.has(c.data)).sort((a,b)=>Number(b.fornecedor_id===linha.fornecedor_id && !!linha.fornecedor_id)-Number(a.fornecedor_id===linha.fornecedor_id && !!linha.fornecedor_id)||Math.abs(diffDias(a.data,linha.data))-Math.abs(diffDias(b.data,linha.data))||chave(a).localeCompare(chave(b)));
    const vinculadas=new Set(vs.flatMap(v=>[v.extrato_linha_id,v.ref_tipo==='extrato_linha'?v.ref_id:null]));
    return {linha,candidatos,outras:extratos.filter(l=>l.id!==p.ref_id && !!linha.fornecedor_id && l.fornecedor_id===linha.fornecedor_id && !dias.has(l.data) && !vinculadas.has(l.id))};
  }});
  const candidatos=query.data?.candidatos??[];
  const escolhidos=candidatos.filter(c=>sel.has(chave(c)));
  const outras=query.data?.outras??[];
  const selecionadas=outras.filter(l=>linhasSel.has(l.id));
  const alvo=Math.round((Math.abs(Number(p.valor))+selecionadas.reduce((s,l)=>s+Math.abs(Number(l.valor)),0))*100)/100;
  const soma=Math.round(escolhidos.reduce((s,c)=>s+c.valor,0)*100)/100;
  const dif=Math.round((alvo-soma)*100)/100;
  const toggle=(id:string,set:(f:(s:Set<string>)=>Set<string>)=>void)=>set(s=>{const n=new Set(s);n.has(id)?n.delete(id):n.add(id);return n;});
  const mutation=useMutation({mutationFn:async (acao:'vincular'|'insumo'|'ajustar')=>{
    const {error}=await supabase.rpc('vincular_saidas',{p_linhas:[p.ref_id,...selecionadas.map(l=>l.id)],p_refs:escolhidos.map(c=>({ref_tipo:c.ref_tipo,ref_id:c.ref_id})),p_acao:acao}); if(error) throw error;
    if(acao==='ajustar') { try { await reprocessar(ini,fim); } catch { toast.warning('Vínculo salvo; não foi possível reprocessar outras linhas.'); } }
  },onSuccess:()=>{qc.invalidateQueries({queryKey:['fechamento']});qc.invalidateQueries({queryKey:['fin']});qc.invalidateQueries({queryKey:['servicos']});qc.invalidateQueries({queryKey:['extratos']});toast.success('Saídas vinculadas');onClose();},onError:(e:any)=>{toast.error(e.message);setConfirmar(null);query.refetch();}});
  const sugerir=()=>{const base=candidatos.slice(0,20).filter(c=>c.valor>0);const combos=acharCombinacoes(base.map(c=>Math.round(c.valor*100)),Math.round(alvo*100),1,6,5,1);if(!combos.length){toast.info('Nenhuma combinação encontrada entre os 20 primeiros candidatos. Você pode selecionar manualmente.');return;}setSel(new Set(combos[0].map(i=>chave(base[i]))));};
  const lista=candidatos.filter(c=>!busca.trim()||normalizarTexto(c.descricao).includes(normalizarTexto(busca)));
  return <><Dialog open onOpenChange={o=>!o&&!mutation.isPending&&onClose()}><DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto bg-popover">
    <DialogHeader><DialogTitle>Vincular saídas a custos e lançamentos</DialogTitle></DialogHeader>
    <p className="text-sm break-words">{br(p.data)} · {p.descricao} · {formatCurrency(Math.abs(Number(p.valor)))}</p>
    <div className="grid grid-cols-2 gap-2"><div><Label htmlFor="saida-ini">De</Label><Input id="saida-ini" type="date" value={ini} onChange={e=>setIni(e.target.value)}/></div><div><Label htmlFor="saida-fim">Até</Label><Input id="saida-fim" type="date" value={fim} onChange={e=>setFim(e.target.value)}/></div></div>
    <Input aria-label="Buscar item, OS ou descrição" placeholder="Buscar item, OS ou descrição" value={busca} onChange={e=>setBusca(e.target.value)}/>
    {query.isError&&<p role="alert" className="text-destructive">Não foi possível carregar candidatos. <Button variant="outline" onClick={()=>query.refetch()}>Tentar novamente</Button></p>}
    {ini>fim&&<p role="alert">O início deve ser anterior ao fim.</p>}
    <div className="max-h-64 overflow-y-auto space-y-2" aria-label="Custos e lançamentos">
      {query.isLoading?<p>Buscando...</p>:!lista.length?<p className="text-muted-foreground">Nenhum registro disponível na janela.</p>:lista.map(c=><label key={chave(c)} className="flex items-center gap-2 rounded border border-border p-3 text-sm"><Checkbox checked={sel.has(chave(c))} onCheckedChange={()=>toggle(chave(c),setSel)}/><span className="flex-1 min-w-0 break-words">{c.descricao}<span className="block text-xs text-muted-foreground">{br(c.data)} · {c.ref_tipo==='servico_custo'?'Custo':'Lançamento'}{!c.fornecedor_id?' · Sem fornecedor':''}</span></span><b className="shrink-0">{formatCurrency(c.valor)}</b></label>)}
    </div>
    {outras.length>0&&<section className="space-y-2"><h3 className="text-sm font-medium">Outras saídas pendentes do mesmo fornecedor na janela</h3><div className="max-h-40 overflow-y-auto space-y-2">{outras.map(l=><label key={l.id} className="flex items-center gap-2 rounded border border-border p-2 text-sm"><Checkbox checked={linhasSel.has(l.id)} onCheckedChange={()=>toggle(l.id,setLinhasSel)}/><span className="flex-1 break-words">{br(l.data)} · {l.descricao}</span><b>{formatCurrency(Math.abs(Number(l.valor)))}</b></label>)}</div></section>}
    <div className="grid grid-cols-3 gap-2 rounded bg-muted p-3 text-xs sm:text-sm"><span>Selecionado<br/><b>{formatCurrency(soma)}</b></span><span>Extrato<br/><b>{formatCurrency(alvo)}</b></span><span className={Math.abs(dif)<=.05?'text-green-400':'text-yellow-400'}>Diferença<br/><b>{formatCurrency(dif)}</b></span></div>
    {candidatos.length>20&&<p className="text-xs text-muted-foreground">A sugestão considera os 20 primeiros candidatos; a seleção manual não tem esse limite.</p>}
    <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={sugerir} disabled={query.isFetching||!candidatos.length}>Sugerir combinação</Button>{dif>0&&<Button variant="outline" onClick={()=>setConfirmar('insumo')} disabled={selecionadas.length>0||query.isFetching}>Lançar diferença como insumo</Button>}{dif<0&&escolhidos.length===1&&escolhidos[0].ref_tipo==='servico_custo'&&<Button variant="outline" onClick={()=>setConfirmar('ajustar')}>Ajustar custo ao valor pago</Button>}</div>
    {selecionadas.length>0&&dif>0&&<p className="text-xs text-muted-foreground">Para lançar insumo de uma diferença, selecione apenas uma saída do extrato.</p>}
    <DialogFooter><Button variant="outline" onClick={onClose} disabled={mutation.isPending}>Cancelar</Button><Button disabled={!escolhidos.length||Math.abs(dif)>.05||query.isFetching||mutation.isPending} onClick={()=>mutation.mutate('vincular')}>Vincular ({escolhidos.length})</Button></DialogFooter>
  </DialogContent></Dialog>
  <Dialog open={!!confirmar} onOpenChange={o=>!o&&setConfirmar(null)}><DialogContent className="max-w-md bg-popover"><DialogHeader><DialogTitle>{confirmar==='insumo'?'Lançar diferença como insumo?':'Ajustar custo ao valor pago?'}</DialogTitle></DialogHeader><p className="text-sm">{confirmar==='insumo'?`Será criada uma saída paga de ${formatCurrency(dif)} na categoria Insumos, junto com o vínculo.`:`O custo será ajustado ao total de ${formatCurrency(alvo)}, respeitando sua quantidade. O lucro da OS será recalculado e a alteração ficará no histórico. Dias fechados impedem o ajuste.`}</p><DialogFooter><Button variant="outline" onClick={()=>setConfirmar(null)}>Cancelar</Button><Button disabled={mutation.isPending} onClick={()=>confirmar&&mutation.mutate(confirmar)}>Confirmar</Button></DialogFooter></DialogContent></Dialog></>;
}
