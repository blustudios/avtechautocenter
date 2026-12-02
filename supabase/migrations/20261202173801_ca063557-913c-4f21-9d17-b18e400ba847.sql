CREATE TABLE public.config_integracoes (chave text PRIMARY KEY, valor jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.config_integracoes TO authenticated;
GRANT ALL ON public.config_integracoes TO service_role;
ALTER TABLE public.config_integracoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can read integration config" ON public.config_integracoes FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));
INSERT INTO public.config_integracoes(chave, valor) VALUES ('inter_api_inicio', '"2026-12-01"'::jsonb) ON CONFLICT DO NOTHING;

CREATE TABLE public.integracao_execucoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  integracao text NOT NULL,
  acao text NOT NULL,
  inicio timestamptz NOT NULL DEFAULT now(),
  fim timestamptz,
  status text NOT NULL DEFAULT 'executando',
  periodo_inicio date,
  periodo_fim date,
  linhas_novas integer NOT NULL DEFAULT 0,
  linhas_existentes integer NOT NULL DEFAULT 0,
  mensagem_erro text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.integracao_execucoes TO authenticated;
GRANT ALL ON public.integracao_execucoes TO service_role;
ALTER TABLE public.integracao_execucoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can read integration runs" ON public.integracao_execucoes FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))));
CREATE INDEX integracao_execucoes_inicio_idx ON public.integracao_execucoes (integracao, inicio DESC);

ALTER TABLE public.extrato_linhas ADD COLUMN IF NOT EXISTS raw jsonb;

CREATE OR REPLACE FUNCTION public.importar_extrato_linhas(p_arquivo_id uuid, p_linhas jsonb)
 RETURNS TABLE(novas integer, existentes integer)
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_novas integer; v_total integer;
BEGIN
  v_total := jsonb_array_length(coalesce(p_linhas,'[]'::jsonb));
  WITH ins AS (
    INSERT INTO public.extrato_linhas(arquivo_id, origem, data, hora, movimento, descricao, contraparte, valor, tarifa, saldo, chave_unica, ordem, fornecedor_id, raw)
    SELECT p_arquivo_id, l->>'origem', (l->>'data')::date, nullif(l->>'hora',''), coalesce(l->>'movimento',''), coalesce(l->>'descricao',''), nullif(l->>'contraparte',''),
      (l->>'valor')::numeric, coalesce((l->>'tarifa')::numeric,0), nullif(l->>'saldo','')::numeric, l->>'chave_unica', coalesce((l->>'ordem')::int,0), nullif(l->>'fornecedor_id','')::uuid,
      CASE WHEN l ? 'raw' AND l->'raw' <> 'null'::jsonb THEN l->'raw' ELSE NULL END
    FROM jsonb_array_elements(coalesce(p_linhas,'[]'::jsonb)) l
    ON CONFLICT (chave_unica) DO NOTHING
    RETURNING 1)
  SELECT count(*) INTO v_novas FROM ins;
  IF p_arquivo_id IS NOT NULL THEN
    UPDATE public.extratos_arquivos SET linhas_total = v_total, linhas_novas = v_novas WHERE id = p_arquivo_id;
  END IF;
  RETURN QUERY SELECT v_novas, v_total - v_novas;
END; $function$;

CREATE OR REPLACE FUNCTION public.verificar_cron_token(p_token text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(length(p_token) >= 32 AND EXISTS (
    SELECT 1 FROM vault.decrypted_secrets WHERE name = 'inter_cron_token' AND decrypted_secret = p_token), false)
$function$;
REVOKE EXECUTE ON FUNCTION public.verificar_cron_token(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verificar_cron_token(text) TO service_role;