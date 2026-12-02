import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { tratarWebhook, listaRemetentes } from './logica.ts';
import { importarTextoExtrato } from '../_shared/conciliacao/importar.ts';
import { reprocessarCom } from '../_shared/conciliacao/reprocessar.ts';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const Payload = z.object({
  FromFull: z.object({ Email: z.string().max(320).optional() }).passthrough().optional(),
  From: z.string().max(500).optional(),
  Subject: z.string().max(2000).optional(),
  MessageID: z.string().max(500).optional(),
  Date: z.string().max(200).optional(),
  Attachments: z.array(z.object({ Name: z.string().max(500).optional(), Content: z.string().optional(), ContentType: z.string().max(200).optional(), ContentLength: z.number().optional() }).passthrough()).max(50).optional(),
}).passthrough();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  if (req.method === 'GET') {
    // Staff-only: list of allowed senders (e-mails only, never credentials).
    const auth = req.headers.get('Authorization');
    if (!auth?.startsWith('Bearer ')) return json(401, { error: 'Unauthorized' });
    const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data, error } = await user.auth.getClaims(auth.slice(7));
    if (error || !data?.claims?.sub) return json(401, { error: 'Unauthorized' });
    const { data: staff } = await admin.rpc('is_staff', { _user_id: data.claims.sub });
    if (!staff) return json(403, { error: 'Forbidden' });
    return json(200, { ok: true, remetentes: listaRemetentes(Deno.env.get('EXTRATO_REMETENTES')), configurado: !!(Deno.env.get('POSTMARK_WEBHOOK_USUARIO') && Deno.env.get('POSTMARK_WEBHOOK_SENHA')) });
  }
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });

  const authHeader = req.headers.get('Authorization');
  let payload: z.infer<typeof Payload> | null = null;
  try { const p = Payload.safeParse(await req.json()); payload = p.success ? p.data : null; } catch { payload = null; }

  const env = { usuario: Deno.env.get('POSTMARK_WEBHOOK_USUARIO'), senha: Deno.env.get('POSTMARK_WEBHOOK_SENHA'), remetentes: Deno.env.get('EXTRATO_REMETENTES') };
  try {
    const r = await tratarWebhook(authHeader, payload ?? {}, {
      env,
      registrar: async (row) => {
        const { data, error } = await admin.from('integracao_execucoes').insert(row).select('id').single();
        if (error) { if (error.code === '23505') return null; throw error; }
        return data.id;
      },
      atualizar: async (id, patch) => { const { error } = await admin.from('integracao_execucoes').update(patch).eq('id', id); if (error) throw error; },
      importar: (a) => importarTextoExtrato(admin, { texto: a.texto, nome: a.nome, conteudo: new Blob([a.bytes], { type: 'text/csv' }), createdBy: null }),
      reprocessar: (ini, fim) => reprocessarCom(admin, ini, fim),
    });
    console.log(JSON.stringify({ evento: 'extrato-email', http: r.status, status: r.body.status ?? null, duplicado: !!r.body.duplicado, anexos: payload?.Attachments?.length ?? 0 }));
    return json(r.status, r.body);
  } catch (e) {
    console.error('extrato-email falhou:', e instanceof Error ? e.message : 'erro');
    // 200 so Postmark does not keep retrying; failure is recorded where possible.
    return json(200, { ok: false, error: 'Falha ao processar' });
  }
});
