export interface CustoConcCampos { valor: number; quantidade: number; data_compra: string; forma_pagamento: string; fornecedor_id: string }

/** Fields that affect reconciliation of a service cost; item text does not. */
export function custoMudou(o: CustoConcCampos, a: { valor: string; quantidade: string; data_compra: string; forma_pagamento: string; fornecedor_id: string }): boolean {
  return Math.abs((parseFloat(a.valor) || 0) - o.valor) > 0.001
    || Math.abs((parseFloat(a.quantidade) || 1) - o.quantidade) > 0.0001
    || (a.data_compra || '') !== o.data_compra
    || (a.forma_pagamento || 'Débito') !== o.forma_pagamento
    || (a.fornecedor_id || '') !== o.fornecedor_id;
}

/** Legacy locked costs are read-only; all other non-cash costs require a supplier. */
export function custoPrecisaFornecedor(c: { item: string; fornecedor_id: string; forma_pagamento: string }, bloqueado = false): boolean {
  return !bloqueado && !!c.item.trim() && c.forma_pagamento !== 'Dinheiro' && !c.fornecedor_id;
}
