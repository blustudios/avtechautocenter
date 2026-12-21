import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/format';
import type { ExtratoLinha, ExtratoVinculo } from '@/hooks/financeiro/useExtratos';
export const STATUS_EXTRATO:Record<string,{titulo:string;cor:string}>= {conciliado:{titulo:'Conciliado',cor:'text-green-400 border-green-500/40 bg-green-500/10'},sugestao:{titulo:'Sugestão',cor:'text-yellow-400 border-yellow-500/40 bg-yellow-500/10'},pendente:{titulo:'Pendente',cor:'text-red-400 border-red-500/40 bg-red-500/10'},ignorado:{titulo:'Ignorado',cor:'text-muted-foreground border-border bg-muted/30'}};
export type ExtratoAcao='vincular'|'lancar'|'ignorar'|'reverter'|'desvincular'|'insumo';
export function ExtratoItem({linha:l,onAcao,onVinculo}:{linha:ExtratoLinha;onAcao:(a:ExtratoAcao)=>void;onVinculo:(v:ExtratoVinculo)=>void}) {
 const s=STATUS_EXTRATO[l.status_visual]??STATUS_EXTRATO.pendente;
 return <article className="rounded-lg border border-border bg-card p-4 space-y-2"><div className="flex justify-between gap-3"><div className="min-w-0 space-y-1"><p className="text-xs text-muted-foreground">{l.data.split('-').reverse().join('/')}{l.hora?` · ${l.hora}`:''}</p><p className="text-sm break-words">{l.descricao}</p>{l.movimento&&<p className="text-xs text-muted-foreground">{l.movimento}</p>}</div><div className="text-right shrink-0 space-y-1"><p className="font-semibold">{formatCurrency(l.valor)}</p><Badge variant="outline" className={s.cor}>{s.titulo}</Badge></div></div>
 {l.vinculados.length>0&&<div className="flex flex-wrap gap-2">{l.vinculados.map(v=><Button key={v.ref_tipo+v.ref_id} variant="link" className="h-auto p-0 text-xs whitespace-normal text-left" onClick={()=>onVinculo(v)}>{v.servico_id?`OS ${v.servico_id} · ${v.ref_tipo==='servico_custo'?'Custo':'Pagamento'}`:`Lançamento · ${v.descricao??v.ref_id}`} · {formatCurrency(Number(v.valor))}</Button>)}</div>}
 {l.regra_quase&&l.status==='pendente'&&<p className="text-xs text-yellow-300">Sugestão: {l.regra_quase.replace(/_/g,' ')}{l.pendencia_info?.motivo?` · ${l.pendencia_info.motivo}`:''}</p>}
 {l.status==='ignorado'&&<p className="text-xs text-muted-foreground">Motivo: {l.motivo_ignorado??'—'}</p>}
 {l.fechado?<p className="text-xs text-red-300">Dia fechado — somente leitura. <Link className="underline" to="/fechamento">Reabra em Fechamento para alterar.</Link></p>:<div className="flex flex-wrap gap-2">{l.status==='ignorado'&&<Button size="sm" variant="outline" onClick={()=>onAcao('reverter')}>Reverter</Button>}{l.status==='conciliado'&&l.manual&&<Button size="sm" variant="outline" onClick={()=>onAcao('desvincular')}>Desvincular</Button>}{l.status==='pendente'&&<><Button size="sm" onClick={()=>onAcao('vincular')}>Vincular</Button>{l.origem==='inter'&&l.valor<0&&<><Button size="sm" variant="outline" onClick={()=>onAcao('lancar')}>Lançar despesa</Button><Button size="sm" variant="outline" onClick={()=>onAcao('insumo')}>Lançar como insumo</Button></>}<Button size="sm" variant="ghost" onClick={()=>onAcao('ignorar')}>Ignorar</Button></>}</div>}
 </article>;
}
