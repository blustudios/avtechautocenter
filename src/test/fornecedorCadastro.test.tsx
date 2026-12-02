import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FornecedorCadastroDialog } from '@/components/fornecedores/FornecedorCadastroDialog';
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), buscar: vi.fn(), fornecedores: [{ id: 'existente', nome: 'Ceará Baterias', fornecedor_apelidos: [{ fornecedor_id: 'existente', apelido: 'CEARA BATERIA', apelido_normalizado: 'ceara bateria' }] }] }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: async () => {} }) }));
vi.mock('@/hooks/useFornecedores', () => ({ useFornecedores: () => ({ data: mocks.fornecedores }), buscarFornecedores: mocks.buscar, TIPOS_FORNECEDOR: { fornecedor: 'Fornecedor', pessoa: 'Pessoa', servico_conta: 'Serviço/Conta' } }));
vi.mock('@/hooks/financeiro/useFinanceiroData', () => ({ useCategorias: () => ({ data: [] }), useOrigens: () => ({ data: [] }) }));
beforeEach(() => { vi.clearAllMocks(); mocks.buscar.mockResolvedValue(mocks.fornecedores); mocks.rpc.mockResolvedValue({ data: 'novo', error: null }); }); afterEach(cleanup);
const add = (apelido: string) => { fireEvent.change(screen.getByLabelText('Como aparece no extrato'), { target: { value: apelido } }); fireEvent.keyDown(screen.getByLabelText('Como aparece no extrato'), { key: 'Enter' }); };
describe('Salvar fornecedor/favorecido', () => {
  it('salva vários apelidos e ignora duplicados normalizados da própria lista', async () => {
    render(<FornecedorCadastroDialog open onOpenChange={() => {}} initialName="Maria" />); add('Mariaclaret'); add(' MARIACLARET '); add('Infpay* Vinicius Henri');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('salvar_fornecedor_com_apelidos', expect.objectContaining({ p_apelidos: ['Mariaclaret', 'Infpay* Vinicius Henri'], p_dados: expect.objectContaining({ nome: 'Maria', ativo: true, tipo: 'fornecedor' }) })));
  });
  it('bloqueia apelido que pertence a outro fornecedor antes do salvamento', async () => {
    render(<FornecedorCadastroDialog open onOpenChange={() => {}} initialName="Outro" />); add('Ceará Bateria');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(mocks.buscar).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).not.toBeDisabled());
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('nome semelhante avisa mas não bloqueia o cadastro', async () => {
    render(<FornecedorCadastroDialog open onOpenChange={() => {}} initialName="ceara baterias " />);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('salvar_fornecedor_com_apelidos', expect.objectContaining({ p_dados: expect.objectContaining({ nome: 'ceara baterias ' }), p_apelidos: [] })));
  });
});
