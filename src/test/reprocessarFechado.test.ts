import { describe, it, expect, vi } from 'vitest';
import { prepararReprocesso, reverterSemVinculo } from '@/lib/conciliacao/servico';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

describe('reprocessar com dia fechado', () => {
  const linhasDb = [
    { id: 'a', data: '2026-11-27', status: 'pendente', valor: '10' },
    { id: 'b', data: '2026-11-28', status: 'conciliado', valor: '20' },
    { id: 'c', data: '2026-11-29', status: 'pendente', valor: '30' },
  ];
  const vinculos = [
    { ref_tipo: 'lancamento', ref_id: 'L1', criado_por: 'auto', extrato_linha_id: 'b', extrato_linhas: { data: '2026-11-28' } },
    { ref_tipo: 'lancamento', ref_id: 'L2', criado_por: 'auto', extrato_linha_id: 'a', extrato_linhas: { data: '2026-11-27' } },
  ];
  it('não reprocessa linhas do dia fechado e reserva seus registros', () => {
    const r = prepararReprocesso(linhasDb, vinculos, '2026-11-27', '2026-11-29', new Set(['2026-11-28']));
    expect(r.linhas.map(l => l.id)).toEqual(['a', 'c']);
    expect(r.usados.has('lancamento:L1')).toBe(true);
    expect(r.usados.has('lancamento:L2')).toBe(false);
  });
});

describe('vínculo descartado por conflito', () => {
  it('linha conciliada sem vínculo volta para pendente', () => {
    const r = reverterSemVinculo([
      { id: 'x', data: '2026-11-27', status: 'conciliado' },
      { id: 'y', data: '2026-11-27', status: 'conciliado' },
      { id: 'z', data: '2026-11-28', status: 'conciliado' },
    ], new Set(['y']), new Set(['2026-11-28']));
    expect(r[0]).toMatchObject({ status: 'pendente', pendencia_info: { motivo: 'registro da plataforma já vinculado a outra linha' } });
    expect(r[1].status).toBe('conciliado');
    expect(r[2].status).toBe('conciliado');
  });
});
