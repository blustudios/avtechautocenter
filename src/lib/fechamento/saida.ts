import type { Lancamento, Categoria, Origem } from '@/hooks/financeiro/useFinanceiroData';
import type { Pendencia } from '@/hooks/useFechamento';
import { normalizarTexto } from '@/lib/fornecedores/match';
/** Supplier category first; explicit insumo uses the Insumos category. Bank source comes from the movement. */
export function preencherSaidaExtrato(p: Pendencia, fornecedor: { id: string; nome: string; categoria_padrao_id: string | null } | undefined, categorias: Pick<Categoria,'id'|'nome'>[], origens: Pick<Origem,'id'|'nome'|'tipo'>[], insumo = false, movimento = ''): Lancamento {
  const categoria=categorias.find(c=>normalizarTexto(c.nome).startsWith('insumos'))?.id ?? null;
  const nomeOrigem=normalizarTexto(movimento || p.descricao).includes('pix') ? 'pix inter pj' : 'debito inter pj';
  const origem=origens.find(o=>o.tipo==='saida' && normalizarTexto(o.nome)===nomeOrigem)?.id ?? null;
  return {id:'',tipo:'saida',data:p.data,descricao:fornecedor?.nome??p.descricao,categoria_id:insumo?categoria:fornecedor?.categoria_padrao_id??categoria,origem_id:origem,valor_previsto:Math.abs(Number(p.valor)),valor_realizado:Math.abs(Number(p.valor)),status_pagamento:'pago',recorrencia_id:null,is_auto:false,mes_referencia:p.data.slice(0,7)+'-01',fornecedor_id:fornecedor?.id??p.fornecedor_sugerido_id};
}
