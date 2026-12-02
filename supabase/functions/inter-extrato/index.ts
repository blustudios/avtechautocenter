import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { normalizarPem, mapearTransacaoInter, type TransacaoInter } from '../_shared/conciliacao/inter.ts';
import { reprocessarCom, buscarApelidos, todas } from '../_shared/conciliacao/reprocessar.ts';
import { encontrarFornecedorPorTextoExtrato } from '../_shared/conciliacao/match.ts';
import { addDias } from '../_shared/conciliacao/datas.ts';

const BASE = 'https://cdpj.partners.bancointer.com.br';
const Body = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('teste') }),
  z.object({ acao: z.literal('comparar'), inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), fim: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  z.object({ acao: z.literal('sincronizar') }),
]);

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
class ErroLegivel extends Error {}
const todaySP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

let client: Deno.HttpClient | null = null;
let token: { valor: string; expira: number } | null = null;

function httpClient(): Deno.HttpClient {
  if (client) return client;
  let cert: string, key: string;
  try {
    cert = normalizarPem(Deno.env.get('INTER_CERT') ?? '', 'CERTIFICATE');
    key = normalizarPem(Deno.env.get('INTER_KEY') ?? '', 'PRIVATE KEY');
  } catch { throw new ErroLegivel('Certificado ou chave do Inter inválidos (verifique INTER_CERT e INTER_KEY).'); }
  try { client = Deno.createHttpClient({ cert, key }); } catch { throw new ErroLegivel('Certificado ou chave do Inter inválidos ou não combinam entre si.'); }
  return client;
}

async function inter(url: string, init: RequestInit): Promise<Response> {
  try { return await fetch(url, { ...init, client: httpClient() } as RequestInit); }
  catch (e) {
    if (e instanceof ErroLegivel) throw e;
    throw new ErroLegivel('Falha na conexão segura com o Inter (certificado recusado ou rede indisponível).');
  }
}

async function obterToken(): Promise<string> {
  if (token && token.expira > Date.now() + 30_000) return token.valor;
  const body = new URLSearchParams({ client_id: Deno.env.get('INTER_CLIENT_ID') ?? '', client_secret: Deno.env.get('INTER_CLIENT_SECRET') ?? '', grant_type: 'client_credentials', scope: 'extrato.read' });
  const r = await inter(`${BASE}/oauth/v2/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  if (!r.ok) {
    const txt = (await r.text()).toLowerCase();
    if (txt.includes('scope')) throw new ErroLegivel('A integração do Inter não tem o escopo "extrato.read" liberado.');
    if (r.status === 400 || r.status === 401) throw new ErroLegivel('Client ID ou Client Secret do Inter recusados.');
    throw new ErroLegivel(`Inter recusou a autenticação (HTTP ${r.status}).`);
  }
  const j = await r.json();
  token = { valor: j.access_token, expira: Date.now() + Number(j.expires_in ?? 3600) * 1000 };
  return token.valor;
}

async function getInter(path: string, params?: Record<string, string>) {
  const tk = await obterToken();
  const headers: Record<string, string> = { Authorization: `Bearer ${tk}` };
  const conta = Deno.env.get('INTER_CONTA_CORRENTE');
  if (conta) headers['x-conta-corrente'] = conta.replace(/\D/g, '');
  const qs = params ? `?${new URLSearchParams(params)}` : '';
  const r = await inter(`${BASE}${path}${qs}`, { headers });
  if (r.status === 403) throw new ErroLegivel('Acesso negado pelo Inter: verifique o escopo da integração e a conta corrente.');
  if (r.status === 429) throw new ErroLegivel('Limite de consultas do Inter atingido; tente em 1 minuto.');
  if (!r.ok) throw new ErroLegivel(`Inter respondeu HTTP ${r.status} em ${path}.`);
  return r.json();
}

/** All transactions in [inicio, fim], split in 90-day windows and paginated. */
async function buscarTransacoes(inicio: string, fim: string): Promise<TransacaoInter[]> {
  const out: TransacaoInter[] = [];
  for (let a = inicio; a <= fim; a = addDias(a, 90)) {
    const b = addDias(a, 89) < fim ? addDias(a, 89) : fim;
    for (let pagina = 0; pagina < 1000; pagina++) {
      const j = await getInter('/banking/v2/extrato/completo', { dataInicio: a, dataFim: b, pagina: String(pagina), tamanhoPagina: '1000' });
      out.push(...(j.transacoes ?? []));
      const total = Number(j.totalPaginas ?? 1);
      if (j.ultimaPagina === true || pagina + 1 >= total || !(j.transacoes?.length)) break;
    }
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  // Authorization: scheduled job (vault token) or a signed-in staff user.
  const cronToken = req.headers.get('x-cron-token');
  if (cronToken) {
    const { data: ok } = await admin.rpc('verificar_cron_token', { p_token: cronToken });
    if (ok !== true) return json({ error: 'Não autorizado' }, 401);
  } else {
    const auth = req.headers.get('Authorization');
    if (!auth?.startsWith('Bearer ')) return json({ error: 'Não autorizado' }, 401);
    const userDb = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: c, error } = await userDb.auth.getClaims(auth.slice(7));
    if (error || !c?.claims?.sub) return json({ error: 'Não autorizado' }, 401);
    const { data: staff } = await userDb.rpc('is_staff', { _user_id: c.claims.sub });
    if (staff !== true) return json({ error: 'Acesso restrito à equipe' }, 403);
  }

  let raw: unknown;
  try { raw = await req.json(); } catch { return json({ error: 'JSON inválido' }, 400); }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const body = parsed.data;

  const { data: exec } = await admin.from('integracao_execucoes').insert({ integracao: 'inter', acao: body.acao }).select('id').single();
  const finalizar = (campos: Record<string, unknown>) => exec ? admin.from('integracao_execucoes').update({ fim: new Date().toISOString(), ...campos }).eq('id', exec.id) : Promise.resolve();

  try {
    if (body.acao === 'teste') {
      const s = await getInter('/banking/v2/saldo');
      await finalizar({ status: 'ok' });
      return json({ ok: true, saldo: Number(s.disponivel ?? 0) });
    }

    const { data: cfg } = await admin.from('config_integracoes').select('valor').eq('chave', 'inter_api_inicio').maybeSingle();
    const virada = typeof cfg?.valor === 'string' ? cfg.valor : '2026-12-01';
    const hoje = todaySP();

    if (body.acao === 'comparar') {
      if (body.fim < body.inicio) return json({ error: 'Período inválido' }, 400);
      const api = (await buscarTransacoes(body.inicio, body.fim)).map((t, i) => mapearTransacaoInter(t, i));
      const csv = await todas<{ data: string; valor: number; movimento: string; descricao: string }>((a, b) => admin.from('extrato_linhas')
        .select('data, valor, movimento, descricao').eq('origem', 'inter').not('chave_unica', 'like', 'inter-api|%')
        .gte('data', body.inicio).lte('data', body.fim).order('id').range(a, b));
      type Item = { data: string; valor: number; movimento: string; descricao: string };
      const dias = new Map<string, { api: Item[]; csv: Item[] }>();
      const add = (k: 'api' | 'csv', l: Item) => { const d = dias.get(l.data) ?? { api: [], csv: [] }; d[k].push({ data: l.data, valor: Number(l.valor), movimento: l.movimento, descricao: l.descricao }); dias.set(l.data, d); };
      api.forEach(l => add('api', l)); csv.forEach(l => add('csv', l));
      const soma = (xs: Item[], s: 1 | -1) => Math.round(xs.filter(x => x.valor * s > 0).reduce((t, x) => t + x.valor, 0) * 100) / 100;
      const resultado = [...dias.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([data, d]) => {
        const restante = [...d.csv];
        const soApi: Item[] = [];
        for (const x of d.api) { const i = restante.findIndex(y => Math.abs(y.valor - x.valor) < 0.005); if (i >= 0) restante.splice(i, 1); else soApi.push(x); }
        return { data, api: { qtd: d.api.length, entradas: soma(d.api, 1), saidas: soma(d.api, -1) }, csv: { qtd: d.csv.length, entradas: soma(d.csv, 1), saidas: soma(d.csv, -1) }, so_api: soApi, so_csv: restante };
      });
      await finalizar({ status: 'ok', periodo_inicio: body.inicio, periodo_fim: body.fim });
      return json({ ok: true, dias: resultado });
    }

    // sincronizar: from (last API date − 1) or cutover, until today.
    const { data: ult } = await admin.from('extrato_linhas').select('data').eq('origem', 'inter').like('chave_unica', 'inter-api|%').order('data', { ascending: false }).limit(1).maybeSingle();
    let inicio = ult?.data ? addDias(ult.data, -1) : virada;
    if (inicio < virada) inicio = virada;
    const fim = hoje;
    if (fim < inicio) { await finalizar({ status: 'ok', periodo_inicio: inicio, periodo_fim: fim }); return json({ ok: true, novas: 0, existentes: 0 }); }
    const apelidos = await buscarApelidos(admin);
    const linhas = (await buscarTransacoes(inicio, fim)).map((t, i, arr) => mapearTransacaoInter(t, arr.length - i))
      .filter(l => l.data >= virada && l.data <= fim)
      .map(l => ({ ...l, fornecedor_id: encontrarFornecedorPorTextoExtrato(l.descricao, apelidos) }));
    let novas = 0, existentes = 0;
    for (let i = 0; i < linhas.length; i += 500) {
      const { data: r, error } = await admin.rpc('importar_extrato_linhas', { p_arquivo_id: null, p_linhas: linhas.slice(i, i + 500) });
      if (error) throw new ErroLegivel('Falha ao gravar as linhas do extrato.');
      novas += r?.[0]?.novas ?? 0; existentes += r?.[0]?.existentes ?? 0;
    }
    const rec = await reprocessarCom(admin, inicio, fim);
    await finalizar({ status: 'ok', periodo_inicio: inicio, periodo_fim: fim, linhas_novas: novas, linhas_existentes: existentes });
    return json({ ok: true, inicio, fim, novas, existentes, ...rec });
  } catch (e) {
    const msg = e instanceof ErroLegivel ? e.message : 'Erro inesperado na integração com o Inter.';
    if (!(e instanceof ErroLegivel)) console.error('inter-extrato erro', e instanceof Error ? e.name : 'unknown');
    await finalizar({ status: 'erro', mensagem_erro: msg });
    return json({ ok: false, error: msg }, 200);
  }
});
