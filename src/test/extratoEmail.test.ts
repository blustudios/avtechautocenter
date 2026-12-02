import { describe, it, expect, vi } from 'vitest';
import { tratarWebhook, type Deps, type PayloadPostmark } from '../../supabase/functions/extrato-email/logica.ts';
import { parseExtrato } from '../../supabase/functions/_shared/conciliacao/parsers.ts';

const HEAD = 'Movimentação,Tipo,Valor,Saldo antes,Saldo depois,Tarifa,Data,Horário,Situação,Nosso Número,Destino,Destino Documento,Destino Instituição,Destino Agência,Destino Conta,Origem,Origem Documento,Origem Instituição,Origem Agência,Origem Conta,Descrição';
const L1 = 'Crédito,Transferência entre contas Stone,"964,22","R$ 1.291,49","R$ 2.255,71","R$ 0,00",30/11/2026 03:15,03:15:06.997,Recebida,,Bruno Yuki Tomari Servicos Automotivos Ltda,64.201.313/0001-90,Stone Instituição de Pagamento S.A.,0001,43590646-6,Stone Principal,16.501.555/0001-57,STONE INSTITUIÇÃO DE PAGAMENTO S.A.,0001,30772-8,';
const L2 = 'Débito,Pix,"-8.332,35","R$ 8.332,35","R$ 0,00",Grátis,28/11/2026 11:02,11:02:31.967,Enviado,,BRUNO YUKI TOMARI SERVICOS AUTOMOTIVOS LTDA,64.201.313/0001-90,Banco Inter S.A.,Desconhecido,Desconhecido,Bruno Yuki Tomari Servicos Automotivos Ltda,64.201.313/0001-90,Stone Instituição de Pagamento S.A.,0001,43590646-6,';
const csv = [HEAD, L1, L2].join('\n');
const b64 = Buffer.from(csv, 'utf-8').toString('base64');
const AUTH = 'Basic ' + Buffer.from('postmark:s3nha').toString('base64');

const payload = (over: Partial<PayloadPostmark> = {}): PayloadPostmark => ({
  FromFull: { Email: 'Dono@AvTech.com' }, Subject: 'Extrato Stone', MessageID: 'msg-1', Date: 'Wed, 2 Dec 2026',
  Attachments: [{ Name: 'extrato.csv', Content: b64, ContentType: 'text/csv', ContentLength: csv.length }], ...over,
});

function deps() {
  const rows = new Map<string, Record<string, unknown>>();
  const d: Deps = {
    env: { usuario: 'postmark', senha: 's3nha', remetentes: 'outro@x.com, dono@avtech.com' },
    registrar: vi.fn(async (row) => {
      if ([...rows.values()].some(r => r.message_id === row.message_id)) return null;
      const id = `e${rows.size + 1}`; rows.set(id, { ...row }); return id;
    }),
    atualizar: vi.fn(async (id, patch) => { rows.set(id, { ...rows.get(id), ...patch }); }),
    importar: vi.fn(async (a) => {
      const p = parseExtrato(a.texto);
      return { origem: p.origem, nome: a.nome, novas: p.linhas.length, existentes: 0, inicio: p.periodoInicio, fim: p.periodoFim, situacoesIgnoradas: {}, situacoesDesconhecidas: {}, ignoradasApi: 0, atualizadas: 0, ignoradasStoneCorte: 0 };
    }),
    reprocessar: vi.fn(async () => ({})),
  };
  return { d, rows };
}

describe('webhook extrato-email', () => {
  it('importa anexo CSV da Stone e reprocessa o período', async () => {
    const { d, rows } = deps();
    const r = await tratarWebhook(AUTH, payload(), d);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, importados: 1, novas: 2 });
    expect(d.reprocessar).toHaveBeenCalledWith('2026-11-28', '2026-11-30');
    const row = rows.get('e1')!;
    expect(row.status).toBe('ok');
    expect((row.detalhes as any).arquivos[0]).toMatchObject({ origem: 'stone', periodo_inicio: '2026-11-28', periodo_fim: '2026-11-30' });
  });

  it('auth inválida → 401 e nada gravado', async () => {
    const { d, rows } = deps();
    const bad = 'Basic ' + Buffer.from('postmark:errada').toString('base64');
    expect((await tratarWebhook(bad, payload(), d)).status).toBe(401);
    expect((await tratarWebhook(null, payload(), d)).status).toBe(401);
    expect(rows.size).toBe(0);
    expect(d.importar).not.toHaveBeenCalled();
  });

  it('remetente não permitido → rejeitado sem importar', async () => {
    const { d, rows } = deps();
    const r = await tratarWebhook(AUTH, payload({ FromFull: { Email: 'estranho@x.com' } }), d);
    expect(r.status).toBe(200);
    expect(rows.get('e1')).toMatchObject({ status: 'rejeitado', mensagem_erro: 'rejeitado: remetente' });
    expect(d.importar).not.toHaveBeenCalled();
  });

  it('MessageID repetido → ignorado', async () => {
    const { d } = deps();
    await tratarWebhook(AUTH, payload(), d);
    const r = await tratarWebhook(AUTH, payload(), d);
    expect(r.body).toMatchObject({ duplicado: true });
    expect(d.importar).toHaveBeenCalledTimes(1);
  });

  it('anexo não-CSV → ignorado', async () => {
    const { d, rows } = deps();
    await tratarWebhook(AUTH, payload({ Attachments: [{ Name: 'foto.jpg', Content: 'aGVsbG8=', ContentType: 'image/jpeg' }] }), d);
    expect(d.importar).not.toHaveBeenCalled();
    expect((rows.get('e1')!.detalhes as any).arquivos[0]).toMatchObject({ status: 'ignorado', motivo: 'não é CSV' });
  });
});
