import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LancamentoSaidaDialog } from '@/components/financeiro/LancamentoSaidaDialog';
import type { Lancamento } from '@/hooks/financeiro/useFinanceiroData';
const mocks = vi.hoisted(() => ({ insert: vi.fn(), update: vi.fn(), invalidate: vi.fn(), month: new Date(2026, 11, 1) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (table: string) => ({
  insert: (rows: unknown) => {
    mocks.insert(table, rows);
    return { error: null, select: () => ({ single: async () => ({ data: { id: 'rec-1' }, error: null }) }) };
  },
  update: (row: unknown) => ({ eq: async () => { mocks.update(table, row); return { error: null }; } }),
}) } }));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: mocks.invalidate }) }));
vi.mock('@/contexts/MonthContext', () => ({ useMonth: () => ({ month: mocks.month }) }));
vi.mock('@/hooks/financeiro/useFinanceiroData', () => ({ useCategorias: () => ({ data: [] }), useOrigens: () => ({ data: [] }) }));
vi.mock('@/components/fechamento/DiaFechadoAviso', () => ({ DiaFechadoAviso: () => null }));
vi.mock('@/components/fornecedores/FornecedorCadastroDialog', () => ({ FornecedorCadastroDialog: () => null }));
vi.mock('@/components/fornecedores/FavorecidoCombobox', () => ({ FavorecidoCombobox: ({ onSelect }: { onSelect: (f: unknown) => void }) => <button onClick={() => onSelect({ id: 'fav-1', nome: 'Ceará Baterias', categoria_padrao_id: 'cat-1', origem_padrao_id: 'orig-1' })}>Escolher favorecido</button> }));
const base: Lancamento = { id: 'l-1', tipo: 'saida', descricao: 'Saída antiga', data: '2026-12-02', categoria_id: null, origem_id: null, valor_previsto: 100, valor_realizado: 0, status_pagamento: 'a_pagar', recorrencia_id: null, is_auto: false, mes_referencia: '2026-12-01' };
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);
const rows = () => mocks.insert.mock.calls.filter(c => c[0] === 'financeiro_lancamentos').flatMap(c => Array.isArray(c[1]) ? c[1] : [c[1]]);
const select = () => fireEvent.click(screen.getByRole('button', { name: 'Escolher favorecido' }));
const save = async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar Saída' })); await waitFor(() => expect(rows().length).toBeGreaterThan(0)); };
describe('Vínculo do fornecedor nas saídas', () => {
  it('saída única grava nome, vínculo e padrões selecionados', async () => {
    render(<LancamentoSaidaDialog open onOpenChange={() => {}} />); select(); await save();
    expect(rows()[0]).toMatchObject({ descricao: 'Ceará Baterias', fornecedor_id: 'fav-1', categoria_id: 'cat-1', origem_id: 'orig-1' });
  });
  it('edição antiga abre manual e preserva o texto com vínculo null', async () => {
    render(<LancamentoSaidaDialog open onOpenChange={() => {}} edit={base} />);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar Saída' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('financeiro_lancamentos', expect.objectContaining({ descricao: 'Saída antiga', fornecedor_id: null })));
  });
  it('opção manual limpa o vínculo na saída', async () => {
    render(<LancamentoSaidaDialog open onOpenChange={() => {}} />); select();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Inserir manualmente' })); await save();
    expect(rows()[0]).toMatchObject({ fornecedor_id: null, descricao: 'Ceará Baterias' });
  });
  it('recorrência e todas as ocorrências herdam o fornecedor', async () => {
    render(<LancamentoSaidaDialog open onOpenChange={() => {}} initial={base} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Inserir manualmente' })); select();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Recorrência' }));
    const dates = document.querySelectorAll('input[type="date"]');
    fireEvent.change(dates[dates.length - 1], { target: { value: '2027-02-02' } }); await save();
    expect(mocks.insert).toHaveBeenCalledWith('financeiro_recorrencias', expect.objectContaining({ fornecedor_id: 'fav-1' }));
    expect(rows()).toHaveLength(3);
    for (const row of rows()) expect(row).toMatchObject({ fornecedor_id: 'fav-1', descricao: 'Ceará Baterias', recorrencia_id: 'rec-1' });
  });
  it('parcelas futuras também recebem o fornecedor', async () => {
    render(<LancamentoSaidaDialog open onOpenChange={() => {}} />); select();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Parcelado' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar Saída' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sim, replicar' }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    for (const row of rows()) expect(row.fornecedor_id).toBe('fav-1');
  });
  it('faturas recebem o fornecedor', async () => {
    render(<LancamentoSaidaDialog open onOpenChange={() => {}} />); select();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Faturado' }));
    const input = document.querySelector('input[inputmode="numeric"]');
    if (!input) throw new Error('Campo de valor ausente');
    for (const key of ['1', '0', '0']) fireEvent.keyDown(input, { key });
    await save(); expect(rows()[0]).toMatchObject({ fornecedor_id: 'fav-1', valor_previsto: 1 });
  });
  it('saída simples informa o id criado (usado para vincular ao extrato)', async () => {
    const onSaved = vi.fn();
    render(<LancamentoSaidaDialog open onOpenChange={() => {}} onSaved={onSaved} />); select(); await save();
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('rec-1'));
  });
});
