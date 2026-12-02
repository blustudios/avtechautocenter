import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
export type FornecedorCadastro = Tables<'fornecedores'> & { fornecedor_apelidos: Tables<'fornecedor_apelidos'>[] };
export const TIPOS_FORNECEDOR = { fornecedor: 'Fornecedor', pessoa: 'Pessoa', servico_conta: 'Serviço/Conta' } as const;
export async function buscarFornecedores(): Promise<FornecedorCadastro[]> {
  const rows: FornecedorCadastro[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('fornecedores').select('*, fornecedor_apelidos(*)').order('nome').order('id').range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}
export function useFornecedores() {
  return useQuery({ queryKey: ['fornecedores'], staleTime: Infinity, queryFn: buscarFornecedores });
}
