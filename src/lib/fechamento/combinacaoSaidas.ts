import { acharCombinacoes } from '@/lib/conciliacao/regras';
import { diffDias } from '@/lib/conciliacao/datas';
export interface CandidatoSoma { valor: number; fornecedor_id: string | null; data: string }
/** Limit only automatic suggestions; rank supplier compatibility, date distance, then fewer items. */
export function sugerirCombinacaoSaida(candidatos: CandidatoSoma[], alvo: number, fornecedor: string | null, data: string): number[] | null {
 const ids=candidatos.map((c,i)=>({c,i})).filter(x=>x.c.valor>0).slice(0,20);
 const combos=acharCombinacoes(ids.map(x=>Math.round(x.c.valor*100)),Math.round(alvo*100),1,6,5,Number.MAX_SAFE_INTEGER);
 const score=(combo:number[])=>[combo.filter(i=>!!fornecedor&&!!ids[i].c.fornecedor_id&&ids[i].c.fornecedor_id!==fornecedor).length,combo.filter(i=>!!fornecedor&&!ids[i].c.fornecedor_id).length,combo.reduce((s,i)=>s+Math.abs(diffDias(ids[i].c.data,data)),0),combo.length];
 combos.sort((a,b)=>{const x=score(a),y=score(b);for(let i=0;i<x.length;i++)if(x[i]!==y[i])return x[i]-y[i];return a.join(',').localeCompare(b.join(','));});
 return combos.length?combos[0].map(i=>ids[i].i):null;
}
