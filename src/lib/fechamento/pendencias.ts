import { formatCurrency } from '@/lib/format';

export interface PendenciaTexto {
  tipo_pendencia: string; origem: string; descricao: string; valor: number; ref_tipo: string;
  fornecedor_sugerido_id: string | null; fornecedor_sugerido: string | null; regra_quase: string | null; pendencia_info: any;
}
export interface Sugestao { ref_tipo: string; ref_id: string; valor: number; rotulo: string }
export type AcaoPrincipal =
  | { tipo: 'parcela'; rotulo: string; lancamento_id: string }
  | { tipo: 'vincular_sugestao'; rotulo: string; sugestao: Sugestao }
  | { tipo: 'lancar'; rotulo: string }
  | { tipo: 'vincular'; rotulo: string };

const TIPO_VENDA: Record<string, string> = { 'Débito': 'no débito', 'Crédito à vista': 'no crédito à vista', 'Crédito Parcelado': 'no crédito parcelado', 'Pix Máquina': 'no Pix da maquininha' };
const R = (v: number) => formatCurrency(Math.abs(Number(v)));
const br = (d?: string | null) => d ? d.split('-').reverse().slice(0, 2).join('/') : '';

export const DICA_QUASE: Record<string, string> = {
  custo_soma: 'Pode corresponder a vários custos; confira a combinação', custo_dividido: 'Pode corresponder a um custo pago em várias saídas',
  cartoes: 'Cartões: soma não bateu', pix_maquininha_data_diferente: 'Pix maquininha com data diferente',
  pix_inter_data_diferente: 'Pix CNPJ com data diferente', lancamento_valor_diferente: 'Lançamento do fornecedor com valor diferente',
  venda_stone_quase: 'Pagamento parecido com data ou tipo/parcelas diferente', venda_stone_varias_os: 'Pode corresponder a várias OS',
  pix_nome_diferente: 'Pix com nome de outro cliente', pix_varias_os: 'Pode corresponder a várias OS',
};

export const candidatosParcela = (p: PendenciaTexto): { lancamento_id: string; descricao: string; parcela?: string | null }[] =>
  p.tipo_pendencia === 'parcela_em_aberto' ? (p.pendencia_info?.candidatos ?? []) : [];

/** Plain-language title for a pendency. */
export function tituloPendencia(p: PendenciaTexto): string {
  switch (p.tipo_pendencia) {
    case 'pagamento_sem_extrato': {
      const m = /^(.+?) · OS (\S+)$/.exec(p.descricao);
      const tipo = m?.[1] ?? p.descricao, os = m?.[2] ?? '';
      if (tipo === 'Pix CNPJ') return `Pix de ${R(p.valor)} da OS ${os} não apareceu no extrato Inter`;
      if (p.origem === 'stone') return `Pix de ${R(p.valor)} da OS ${os} não apareceu no extrato Stone`;
      return `Venda de ${R(p.valor)} ${TIPO_VENDA[tipo] ?? tipo} (OS ${os}) não apareceu no relatório da Stone`;
    }
    case 'entrada_sem_vinculo': return `Entrada de ${R(p.valor)} no ${p.origem === 'inter' ? 'Inter' : 'Stone'} sem OS: ${p.descricao}`;
    case 'saida_sem_vinculo': return `Saída de ${R(p.valor)} no ${p.origem === 'inter' ? 'Inter' : 'Stone'} sem lançamento: ${p.descricao}`;
    case 'lancamento_sem_extrato': return `Lançamento ${p.descricao} (${R(p.valor)}) não apareceu no extrato`;
    case 'parcela_em_aberto': {
      const c = candidatosParcela(p);
      const nome = c.length === 1 ? `${c[0].descricao}${c[0].parcela ? ` ${c[0].parcela}` : ''}` : `de uma conta em aberto (${c.length} opções)`;
      return `Saída de ${R(p.valor)} parece ser a parcela ${nome}`;
    }
    default: return `${p.descricao} (${R(p.valor)})`;
  }
}

/** Single linkable candidate from a near-miss suggestion, or null. */
export function sugestaoUnica(p: PendenciaTexto): Sugestao | null {
  const i = p.pendencia_info ?? {};
  switch (p.regra_quase) {
    case 'venda_stone_quase': case 'pix_nome_diferente': {
      const c = i.candidatos ?? [];
      return c.length === 1 ? { ref_tipo: 'servico_pagamento', ref_id: c[0].id, valor: Number(c[0].valor), rotulo: c[0].servico_id ? `OS ${c[0].servico_id}` : 'pagamento' } : null;
    }
    case 'pix_maquininha_data_diferente': case 'pix_inter_data_diferente':
      return i.pagamento_id ? { ref_tipo: 'servico_pagamento', ref_id: i.pagamento_id, valor: Math.abs(Number(p.valor)), rotulo: `pagamento de ${br(i.data_pagamento)}` } : null;
    case 'lancamento_valor_diferente':
      return i.lancamento_id ? { ref_tipo: 'lancamento', ref_id: i.lancamento_id, valor: Number(i.valor), rotulo: `lançamento de ${br(i.data)}` } : null;
    case 'pix_varias_os': case 'venda_stone_varias_os': {
      const c = i.combinacoes ?? [];
      return c.length === 1 && c[0].length === 1 ? { ref_tipo: 'servico_pagamento', ref_id: c[0][0].id, valor: Number(c[0][0].valor), rotulo: `OS ${c[0][0].servico_id}` } : null;
    }
    default: return null;
  }
}

export const podeLancar = (p: PendenciaTexto) => p.ref_tipo === 'extrato_linha' && p.origem === 'inter' && Number(p.valor) < 0;

/** The one suggested action shown as the main button. */
export function acaoPrincipal(p: PendenciaTexto): AcaoPrincipal {
  const parc = candidatosParcela(p);
  if (p.ref_tipo === 'extrato_linha' && parc.length === 1) return { tipo: 'parcela', rotulo: 'Confirmar parcela', lancamento_id: parc[0].lancamento_id };
  const s = p.ref_tipo === 'extrato_linha' ? sugestaoUnica(p) : null;
  if (s) return { tipo: 'vincular_sugestao', rotulo: `Vincular a ${s.rotulo}`, sugestao: s };
  if (p.ref_tipo === 'extrato_linha' && ['custo_soma','custo_dividido'].includes(p.regra_quase ?? '')) return { tipo: 'vincular', rotulo: 'Conferir combinação' };
  if (podeLancar(p)) return { tipo: 'lancar', rotulo: p.fornecedor_sugerido ? `Lançar como ${p.fornecedor_sugerido}` : 'Lançar despesa' };
  return { tipo: 'vincular', rotulo: 'Vincular' };
}
export const temSugestao = (p: PendenciaTexto) => { const a = acaoPrincipal(p); return a.tipo === 'parcela' || a.tipo === 'vincular_sugestao'; };
