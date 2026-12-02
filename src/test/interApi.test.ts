import { describe, it, expect } from 'vitest';
import { normalizarPem, mapearTransacaoInter, filtrarViradaInter } from '../../supabase/functions/_shared/conciliacao/inter.ts';

const corpo = 'MIIB' + 'A'.repeat(150) + 'xyz=';
const esperado = `-----BEGIN CERTIFICATE-----\n${corpo.match(/.{1,64}/g)!.join('\n')}\n-----END CERTIFICATE-----\n`;

describe('normalizarPem', () => {
  it('PEM multilinha fica igual', () => { expect(normalizarPem(esperado, 'CERTIFICATE')).toBe(esperado); });
  it('PEM em uma linha só é reconstruído', () => {
    expect(normalizarPem(`-----BEGIN CERTIFICATE----- ${corpo} -----END CERTIFICATE-----`, 'CERTIFICATE')).toBe(esperado);
  });
  it('PEM em base64 é decodificado', () => { expect(normalizarPem(btoa(esperado), 'CERTIFICATE')).toBe(esperado); });
  it('corpo sem cabeçalho recebe o tipo padrão', () => {
    expect(normalizarPem(corpo, 'PRIVATE KEY')).toBe(esperado.replace(/CERTIFICATE/g, 'PRIVATE KEY'));
  });
  it('mantém o tipo da chave (RSA PRIVATE KEY)', () => {
    expect(normalizarPem(`-----BEGIN RSA PRIVATE KEY-----${corpo}-----END RSA PRIVATE KEY-----`, 'PRIVATE KEY')).toContain('-----BEGIN RSA PRIVATE KEY-----\n');
  });
});

describe('mapearTransacaoInter', () => {
  it('Pix recebido da Av Tech', () => {
    const l = mapearTransacaoInter({ idTransacao: 'abc', dataEntrada: '2026-12-02', tipoTransacao: 'PIX', tipoOperacao: 'C', valor: '8332.35', titulo: 'Pix recebido', descricao: 'PIX RECEBIDO', detalhes: { nomePagador: 'Av Tech Autocenter' } });
    expect(l).toMatchObject({ movimento: 'Pix recebido', descricao: 'Av Tech Autocenter', valor: 8332.35, chave_unica: 'inter-api|abc', data: '2026-12-02' });
  });
  it('Pix enviado é negativo', () => {
    const l = mapearTransacaoInter({ idTransacao: 'p2', dataEntrada: '2026-12-02', tipoTransacao: 'PIX', tipoOperacao: 'D', valor: '50.00', titulo: 'Pix enviado', detalhes: { nomeRecebedor: 'Mariaclaret' } });
    expect(l).toMatchObject({ movimento: 'Pix enviado', descricao: 'Mariaclaret', valor: -50 });
  });
  it('Compra no débito usa o estabelecimento', () => {
    const l = mapearTransacaoInter({ idTransacao: 'c1', dataEntrada: '2026-12-02', tipoTransacao: 'OUTROS', tipoOperacao: 'D', valor: '66.5', titulo: 'Compra no débito', detalhes: { estabelecimento: 'Auto Pecas Marques    Itatiba      Bra' } });
    expect(l).toMatchObject({ movimento: 'Compra no débito', descricao: 'Auto Pecas Marques Itatiba Bra', valor: -66.5 });
  });
  it('Compra - crédito debitado', () => {
    const l = mapearTransacaoInter({ idTransacao: 'c2', dataEntrada: '2026-12-02', tipoTransacao: 'OUTROS', tipoOperacao: 'D', valor: '10', titulo: 'Compra - crédito debitado', detalhes: { estabelecimento: 'Posto X' } });
    expect(l.movimento).toBe('Compra - crédito debitado');
  });
  it('Pagamento de Título', () => {
    const l = mapearTransacaoInter({ idTransacao: 't1', dataEntrada: '2026-12-02', tipoTransacao: 'PAGAMENTO', tipoOperacao: 'D', valor: '395', titulo: 'Pagamento de Título', detalhes: { nomeBeneficiario: 'QUALIBILDEN COMERCIO IMPORTACAO E EXPORTACAO LTDA', codBarras: '123' } });
    expect(l).toMatchObject({ movimento: 'Pagamento de Título', descricao: 'QUALIBILDEN COMERCIO IMPORTACAO E EXPORTACAO LTDA', valor: -395 });
  });
  it('Pagamento efetuado', () => {
    const l = mapearTransacaoInter({ idTransacao: 't2', dataEntrada: '2026-12-02', tipoTransacao: 'PAGAMENTO', tipoOperacao: 'D', valor: '120', titulo: 'Pagamento efetuado', descricao: 'CPFL' });
    expect(l).toMatchObject({ movimento: 'Pagamento efetuado', descricao: 'CPFL', valor: -120 });
  });
  it('sem idTransacao gera chave estável', () => {
    const t = { dataEntrada: '2026-12-02', tipoTransacao: 'PIX', tipoOperacao: 'C', valor: '1', titulo: 'Pix recebido' };
    expect(mapearTransacaoInter(t).chave_unica).toBe(mapearTransacaoInter({ ...t }).chave_unica);
    expect(mapearTransacaoInter(t).chave_unica.startsWith('inter-api|')).toBe(true);
  });
});

describe('filtrarViradaInter', () => {
  const linhas = [{ origem: 'inter', data: '2026-11-30' }, { origem: 'inter', data: '2026-12-01' }, { origem: 'stone', data: '2026-12-02' }];
  it('descarta Inter a partir da virada e mantém Stone', () => {
    const r = filtrarViradaInter(linhas, '2026-12-01');
    expect(r.ignoradas).toBe(1);
    expect(r.linhas.map(l => l.data)).toEqual(['2026-11-30', '2026-12-02']);
  });
  it('sem virada não filtra', () => { expect(filtrarViradaInter(linhas, null).ignoradas).toBe(0); });
});
