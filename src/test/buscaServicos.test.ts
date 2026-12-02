import { describe, it, expect } from 'vitest';
import { valorBusca, normalizarPlaca } from '@/lib/buscaServicos';

describe('busca de serviços', () => {
  it('converte valores em formato BR', () => {
    expect(valorBusca('280')).toBe(280);
    expect(valorBusca('1.600')).toBe(1600);
    expect(valorBusca('1600,00')).toBe(1600);
    expect(valorBusca('R$ 1.600')).toBe(1600);
    expect(valorBusca('1.600,50')).toBe(1600.5);
    expect(valorBusca('gol')).toBeNull();
    expect(valorBusca('abc1d23')).toBeNull();
  });
  it('normaliza placa sem hífen/espaço', () => {
    expect(normalizarPlaca('ABC-1D23')).toBe('abc1d23');
    expect(normalizarPlaca('abc 1d23')).toBe('abc1d23');
  });
});
