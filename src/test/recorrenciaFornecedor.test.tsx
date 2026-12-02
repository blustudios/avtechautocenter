import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EditRecorrenciaDialog } from '@/components/financeiro/EditRecorrenciaDialog';
import type { RecorrenciaItem } from '@/pages/financeiro/Recorrencias';
const mocks = vi.hoisted(() => ({ insert: vi.fn(), update: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (table: string) => ({
  insert: async (rows: unknown) => { mocks.insert(table, rows); return { error: null }; },
  update: (rows: unknown) => { mocks.update(table, rows); return { eq: () => ({ gte: async () => ({ error: null }), then: (resolve: (v: unknown) => void) => resolve({ error: null }) }) }; },
  delete: () => ({ eq: () => ({ gt: async () => ({ error: null }), gte: async () => ({ error: null }) }) }),
}) } }));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock('@/hooks/financeiro/useFinanceiroData', () => ({ useCategorias: () => ({ data: [] }), useOrigens: () => ({ data: [] }) }));
vi.mock('@/components/fornecedores/FavorecidoCombobox', () => ({ FavorecidoCombobox: () => null }));
vi.mock('@/components/ui/select', () => ({
  Select: ({ children, value, onValueChange }: { children: React.ReactNode; value: string; onValueChange: (v: string) => void }) => <select value={value} onChange={e => onValueChange(e.target.value)}>{children}</select>,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>, SelectTrigger: () => null, SelectValue: () => null,
}));
const item: RecorrenciaItem = { rec: { id: 'rec-1', fornecedor_id: 'fav-1', data_inicio: '2026-12-02', data_fim: '2027-01-02', frequencia: 'mensal' }, instance: { id: 'l-1', fornecedor_id: 'fav-1', tipo: 'saida', data: '2026-12-02', descricao: 'Ceará Baterias', observacoes: null, categoria_id: null, origem_id: null, valor_previsto: 100, recorrencia_id: 'rec-1' }, countMonth: 1 };
beforeEach(() => vi.clearAllMocks()); afterEach(cleanup);
const salvar = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Esta e todas as futuras' }));
  await waitFor(() => expect(mocks.insert).toHaveBeenCalled());
};
describe('Fornecedor em novas ocorrências', () => {
  it('estender a recorrência mantém o vínculo e não insere datas antigas', async () => {
    render(<EditRecorrenciaDialog open onOpenChange={() => {}} item={item} />);
    const date = document.querySelector('input[type="date"]'); if (!date) throw new Error('Data ausente');
    fireEvent.change(date, { target: { value: '2027-03-02' } }); await salvar();
    const rows = mocks.insert.mock.calls[0][1];
    expect(rows.map((r: { data: string }) => r.data)).toEqual(['2027-02-02', '2027-03-02']);
    for (const row of rows) expect(row).toMatchObject({ fornecedor_id: 'fav-1', descricao: 'Ceará Baterias', recorrencia_id: 'rec-1' });
  });
  it('regerar ao mudar a frequência mantém o fornecedor', async () => {
    render(<EditRecorrenciaDialog open onOpenChange={() => {}} item={item} />);
    const freq = Array.from(document.querySelectorAll('select')).find(s => s.value === 'mensal'); if (!freq) throw new Error('Frequência ausente');
    fireEvent.change(freq, { target: { value: 'anual' } }); await salvar();
    expect(mocks.insert.mock.calls[0][1]).toEqual([expect.objectContaining({ fornecedor_id: 'fav-1', data: '2026-12-02' })]);
    expect(mocks.update).toHaveBeenCalledWith('financeiro_recorrencias', expect.objectContaining({ fornecedor_id: 'fav-1' }));
  });
});
