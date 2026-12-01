export function valorInicialPagamento(l: { valor_realizado: number | null; valor_previsto: number | null }): number {
  const realizado = Number(l.valor_realizado || 0);
  return realizado > 0 ? realizado : Number(l.valor_previsto || 0);
}
