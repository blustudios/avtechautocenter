import { describe, expect, it } from 'vitest';
import { normalizarTexto, encontrarFornecedorPorTextoExtrato, encontrarConflitoApelido, nomesParecidos } from '@/lib/fornecedores/match';
describe('Normalização dos apelidos de extrato', () => {
  it('remove acentos, converte caixa e colapsa espaços', () => expect(normalizarTexto('  Ceará   Baterias  ')).toBe('ceara baterias'));
  it('substitui caracteres especiais por espaços', () => expect(normalizarTexto('Infpay* Vinicius Henri')).toBe('infpay vinicius henri'));
  it('normaliza símbolos e quebras de linha', () => expect(normalizarTexto('PIX\nÁgua-123 / ÇÃ')).toBe('pix agua 123 ca'));
});
describe('Reconhecimento de fornecedor no extrato', () => {
  const apelidos = [{ fornecedor_id: 'pessoa', apelido_normalizado: 'infpay vinicius henri' }, { fornecedor_id: 'empresa', apelido_normalizado: 'infpay' }];
  it('prefere o apelido mais longo, independentemente da ordem', () => {
    expect(encontrarFornecedorPorTextoExtrato('PIX Infpay* Vinicius Henri recebido', apelidos)).toBe('pessoa');
    expect(encontrarFornecedorPorTextoExtrato('PIX Infpay* Vinicius Henri recebido', [...apelidos].reverse())).toBe('pessoa');
  });
  it('reconhece Mariaclaret e QUALIBILDEN', () => {
    expect(encontrarFornecedorPorTextoExtrato('PIX Mariaclaret 123', [{ fornecedor_id: 'maria', apelido_normalizado: 'mariaclaret' }])).toBe('maria');
    expect(encontrarFornecedorPorTextoExtrato('Compra QUALIBILDEN', [{ fornecedor_id: 'pneus', apelido_normalizado: 'qualibilden' }])).toBe('pneus');
  });
  it('retorna null sem correspondência ou com apelidos vazios', () => {
    expect(encontrarFornecedorPorTextoExtrato('Energia', apelidos)).toBeNull();
    expect(encontrarFornecedorPorTextoExtrato('Energia', [{ fornecedor_id: 'vazio', apelido_normalizado: '' }])).toBeNull();
  });
});
describe('Duplicidade de cadastro', () => {
  const fornecedores = [{ id: '1', nome: 'Ceará Baterias', fornecedor_apelidos: [{ fornecedor_id: '1', apelido_normalizado: 'ceara baterias' }] }];
  it('identifica a qual fornecedor pertence o apelido normalizado', () => {
    expect(encontrarConflitoApelido([' CEARÁ BATERIAS '], fornecedores, '2')?.fornecedor.nome).toBe('Ceará Baterias');
  });
  it('permite manter o apelido do próprio fornecedor', () => expect(encontrarConflitoApelido(['ceara baterias'], fornecedores, '1')).toBeNull());
  it('avisa nomes equivalentes ou muito parecidos', () => {
    expect(nomesParecidos('Ceará Baterias', 'ceara baterias ')).toBe(true);
    expect(nomesParecidos('Ceará Baterias', 'Ceara Bateria')).toBe(true);
    expect(nomesParecidos('Ceará Baterias', 'Contabilidade Souza')).toBe(false);
  });
});
