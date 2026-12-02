
CREATE TABLE public.feriados (data date PRIMARY KEY, nome text NOT NULL);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.feriados TO authenticated;
GRANT ALL ON public.feriados TO service_role;
ALTER TABLE public.feriados ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff manage" ON public.feriados FOR ALL TO authenticated USING ((SELECT public.is_staff((SELECT auth.uid())))) WITH CHECK ((SELECT public.is_staff((SELECT auth.uid()))));
INSERT INTO public.feriados(data,nome) VALUES
('2026-01-01','Confraternização Universal'),('2026-02-16','Carnaval'),('2026-02-17','Carnaval'),('2026-04-03','Sexta-feira Santa'),('2026-04-21','Tiradentes'),('2026-05-01','Dia do Trabalho'),('2026-06-04','Corpus Christi'),('2026-09-07','Independência'),('2026-10-12','Nossa Senhora Aparecida'),('2026-11-02','Finados'),('2026-11-15','Proclamação da República'),('2026-11-20','Consciência Negra'),('2026-12-25','Natal'),
('2027-01-01','Confraternização Universal'),('2027-02-08','Carnaval'),('2027-02-09','Carnaval'),('2027-03-26','Sexta-feira Santa'),('2027-04-21','Tiradentes'),('2027-05-01','Dia do Trabalho'),('2027-05-27','Corpus Christi'),('2027-09-07','Independência'),('2027-10-12','Nossa Senhora Aparecida'),('2027-11-02','Finados'),('2027-11-15','Proclamação da República'),('2027-11-20','Consciência Negra'),('2027-12-25','Natal');

CREATE TABLE public.extratos_arquivos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  origem text NOT NULL CHECK (origem IN ('inter','stone')),
  nome_original text NOT NULL,
  storage_path text NOT NULL,
  periodo_inicio date NOT NULL,
  periodo_fim date NOT NULL,
  linhas_total integer NOT NULL DEFAULT 0,
  linhas_novas integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid DEFAULT auth.uid()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.extratos_arquivos TO authenticated;
GRANT ALL ON public.extratos_arquivos TO service_role;
ALTER TABLE public.extratos_arquivos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff manage" ON public.extratos_arquivos FOR ALL TO authenticated USING ((SELECT public.is_staff((SELECT auth.uid())))) WITH CHECK ((SELECT public.is_staff((SELECT auth.uid()))));

CREATE TABLE public.extrato_linhas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  arquivo_id uuid REFERENCES public.extratos_arquivos(id) ON DELETE SET NULL,
  origem text NOT NULL CHECK (origem IN ('inter','stone')),
  data date NOT NULL,
  hora text,
  movimento text NOT NULL DEFAULT '',
  descricao text NOT NULL DEFAULT '',
  contraparte text,
  valor numeric NOT NULL,
  tarifa numeric NOT NULL DEFAULT 0,
  saldo numeric,
  chave_unica text NOT NULL UNIQUE,
  ordem integer NOT NULL DEFAULT 0,
  fornecedor_id uuid REFERENCES public.fornecedores(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','conciliado','ignorado')),
  regra_aplicada text,
  regra_quase text,
  pendencia_info jsonb,
  motivo_ignorado text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX extrato_linhas_data_idx ON public.extrato_linhas(data);
CREATE INDEX extrato_linhas_arquivo_idx ON public.extrato_linhas(arquivo_id);
CREATE INDEX extrato_linhas_fornecedor_idx ON public.extrato_linhas(fornecedor_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.extrato_linhas TO authenticated;
GRANT ALL ON public.extrato_linhas TO service_role;
ALTER TABLE public.extrato_linhas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff manage" ON public.extrato_linhas FOR ALL TO authenticated USING ((SELECT public.is_staff((SELECT auth.uid())))) WITH CHECK ((SELECT public.is_staff((SELECT auth.uid()))));

CREATE TABLE public.conciliacao_vinculos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grupo uuid NOT NULL DEFAULT gen_random_uuid(),
  extrato_linha_id uuid REFERENCES public.extrato_linhas(id) ON DELETE CASCADE,
  ref_tipo text NOT NULL CHECK (ref_tipo IN ('servico_pagamento','lancamento','servico_custo','caixa_movimento','extrato_linha')),
  ref_id uuid NOT NULL,
  valor numeric NOT NULL DEFAULT 0,
  regra text NOT NULL,
  criado_por text NOT NULL DEFAULT 'manual' CHECK (criado_por IN ('auto','manual')),
  motivo text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX conciliacao_vinculos_ref_unico ON public.conciliacao_vinculos(ref_tipo, ref_id);
CREATE INDEX conciliacao_vinculos_linha_idx ON public.conciliacao_vinculos(extrato_linha_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conciliacao_vinculos TO authenticated;
GRANT ALL ON public.conciliacao_vinculos TO service_role;
ALTER TABLE public.conciliacao_vinculos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff manage" ON public.conciliacao_vinculos FOR ALL TO authenticated USING ((SELECT public.is_staff((SELECT auth.uid())))) WITH CHECK ((SELECT public.is_staff((SELECT auth.uid()))));

CREATE TABLE public.fechamentos_dia (
  data date PRIMARY KEY,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('sem_extrato','pendente','conciliado','fechado')),
  contagem_dinheiro numeric,
  contagem_em timestamptz,
  saldo_inter_extrato numeric,
  saldo_stone_extrato numeric,
  saldo_dinheiro_sistema numeric,
  diferenca_dinheiro numeric,
  pendencias_qtd integer NOT NULL DEFAULT 0,
  observacoes text,
  fechado_em timestamptz,
  fechado_por uuid,
  reaberto_em timestamptz,
  motivo_reabertura text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fechamentos_dia TO authenticated;
GRANT ALL ON public.fechamentos_dia TO service_role;
ALTER TABLE public.fechamentos_dia ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff manage" ON public.fechamentos_dia FOR ALL TO authenticated USING ((SELECT public.is_staff((SELECT auth.uid())))) WITH CHECK ((SELECT public.is_staff((SELECT auth.uid()))));
CREATE OR REPLACE FUNCTION public.touch_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END; $$;
CREATE TRIGGER fechamentos_dia_touch BEFORE UPDATE ON public.fechamentos_dia FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Storage: staff only
CREATE POLICY "Staff read extratos" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'extratos' AND (SELECT public.is_staff((SELECT auth.uid()))));
CREATE POLICY "Staff upload extratos" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'extratos' AND (SELECT public.is_staff((SELECT auth.uid()))));
CREATE POLICY "Staff update extratos" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'extratos' AND (SELECT public.is_staff((SELECT auth.uid()))));
CREATE POLICY "Staff delete extratos" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'extratos' AND (SELECT public.is_staff((SELECT auth.uid()))));

-- Import without duplicates (caller RLS)
CREATE OR REPLACE FUNCTION public.importar_extrato_linhas(p_arquivo_id uuid, p_linhas jsonb)
RETURNS TABLE(novas integer, existentes integer) LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_novas integer; v_total integer;
BEGIN
  v_total := jsonb_array_length(coalesce(p_linhas,'[]'::jsonb));
  WITH ins AS (
    INSERT INTO public.extrato_linhas(arquivo_id, origem, data, hora, movimento, descricao, contraparte, valor, tarifa, saldo, chave_unica, ordem, fornecedor_id)
    SELECT p_arquivo_id, l->>'origem', (l->>'data')::date, nullif(l->>'hora',''), coalesce(l->>'movimento',''), coalesce(l->>'descricao',''), nullif(l->>'contraparte',''),
      (l->>'valor')::numeric, coalesce((l->>'tarifa')::numeric,0), nullif(l->>'saldo','')::numeric, l->>'chave_unica', coalesce((l->>'ordem')::int,0), nullif(l->>'fornecedor_id','')::uuid
    FROM jsonb_array_elements(p_linhas) l
    ON CONFLICT (chave_unica) DO NOTHING
    RETURNING 1)
  SELECT count(*) INTO v_novas FROM ins;
  UPDATE public.extratos_arquivos SET linhas_total = v_total, linhas_novas = v_novas WHERE id = p_arquivo_id;
  RETURN QUERY SELECT v_novas, v_total - v_novas;
END; $$;

-- Atomic rewrite of automatic matches for a date range (manual links preserved)
CREATE OR REPLACE FUNCTION public.aplicar_conciliacao(p_data_inicio date, p_data_fim date, p_linhas jsonb, p_vinculos jsonb)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  DELETE FROM public.conciliacao_vinculos v USING public.extrato_linhas l
   WHERE v.extrato_linha_id = l.id AND v.criado_por = 'auto' AND l.data BETWEEN p_data_inicio AND p_data_fim;
  UPDATE public.extrato_linhas l SET
    status = x->>'status', regra_aplicada = nullif(x->>'regra_aplicada',''), regra_quase = nullif(x->>'regra_quase',''),
    pendencia_info = CASE WHEN x->'pendencia_info' = 'null'::jsonb THEN NULL ELSE x->'pendencia_info' END,
    fornecedor_id = coalesce(nullif(x->>'fornecedor_id','')::uuid, l.fornecedor_id)
  FROM jsonb_array_elements(coalesce(p_linhas,'[]'::jsonb)) x
  WHERE l.id = (x->>'id')::uuid AND l.status <> 'ignorado';
  INSERT INTO public.conciliacao_vinculos(grupo, extrato_linha_id, ref_tipo, ref_id, valor, regra, criado_por)
  SELECT (v->>'grupo')::uuid, (v->>'extrato_linha_id')::uuid, v->>'ref_tipo', (v->>'ref_id')::uuid, coalesce((v->>'valor')::numeric,0), v->>'regra', 'auto'
  FROM jsonb_array_elements(coalesce(p_vinculos,'[]'::jsonb)) v
  ON CONFLICT (ref_tipo, ref_id) DO NOTHING;
END; $$;

CREATE OR REPLACE FUNCTION public.proximo_dia_util(p_data date) RETURNS date LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE d date := p_data + 1;
BEGIN
  WHILE extract(isodow FROM d) >= 6 OR EXISTS (SELECT 1 FROM public.feriados f WHERE f.data = d) LOOP d := d + 1; END LOOP;
  RETURN d;
END; $$;

CREATE OR REPLACE VIEW public.vw_conciliacao_pendencias WITH (security_invoker = true) AS
SELECT l.data, 'extrato_'||l.origem AS lado, l.origem, trim(l.movimento||' '||l.descricao) AS descricao, l.valor,
  l.fornecedor_id AS fornecedor_sugerido_id, f.nome AS fornecedor_sugerido,
  CASE WHEN l.valor >= 0 THEN 'entrada_sem_vinculo' ELSE 'saida_sem_vinculo' END AS tipo_pendencia,
  l.regra_quase, l.pendencia_info, 'extrato_linha'::text AS ref_tipo, l.id AS ref_id
FROM public.extrato_linhas l LEFT JOIN public.fornecedores f ON f.id = l.fornecedor_id
WHERE l.status = 'pendente'
UNION ALL
SELECT p.data_pagamento, 'plataforma', CASE WHEN p.tipo = 'Pix Máquina' THEN 'stone' ELSE 'inter' END,
  p.tipo||' · OS '||p.servico_id, p.valor, NULL, NULL, 'pagamento_sem_extrato', NULL, NULL, 'servico_pagamento', p.id
FROM public.servicos_pagamentos p
WHERE p.pago AND p.tipo IN ('Pix CNPJ','Pix Máquina') AND p.data_pagamento IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.extrato_linhas x WHERE x.data = p.data_pagamento AND x.origem = CASE WHEN p.tipo='Pix Máquina' THEN 'stone' ELSE 'inter' END)
  AND NOT EXISTS (SELECT 1 FROM public.conciliacao_vinculos v WHERE v.ref_tipo='servico_pagamento' AND v.ref_id = p.id)
UNION ALL
SELECT lc.data, 'plataforma', 'inter', lc.descricao, -lc.valor_realizado, lc.fornecedor_id, fo.nome, 'lancamento_sem_extrato', NULL, NULL, 'lancamento', lc.id
FROM public.financeiro_lancamentos lc
LEFT JOIN public.financeiro_origens o ON o.id = lc.origem_id
LEFT JOIN public.fornecedores fo ON fo.id = lc.fornecedor_id
WHERE lc.tipo = 'saida' AND lc.status_pagamento = 'pago' AND lc.valor_realizado > 0
  AND coalesce(o.nome,'') <> 'Dinheiro'
  AND EXISTS (SELECT 1 FROM public.extrato_linhas x WHERE x.data = lc.data AND x.origem = 'inter')
  AND NOT EXISTS (SELECT 1 FROM public.conciliacao_vinculos v WHERE v.ref_tipo='lancamento' AND v.ref_id = lc.id);

CREATE OR REPLACE VIEW public.vw_fechamento_resumo_dia WITH (security_invoker = true) AS
WITH dias AS (
  SELECT data FROM public.extrato_linhas UNION SELECT data FROM public.fechamentos_dia
), ext AS (
  SELECT data,
    sum(valor) FILTER (WHERE origem='inter' AND valor>0) AS entradas_inter,
    sum(-valor) FILTER (WHERE origem='inter' AND valor<0) AS saidas_inter,
    sum(valor) FILTER (WHERE origem='stone' AND movimento ILIKE 'Crédito%' AND descricao='Transação') AS pix_stone,
    sum(valor) FILTER (WHERE origem='stone' AND descricao IN ('Recebível de Cartão','Transferência entre contas Stone')) AS cartoes_recebido,
    count(*) FILTER (WHERE status='ignorado') AS ignoradas
  FROM public.extrato_linhas GROUP BY data
), sal AS (
  SELECT DISTINCT ON (data, origem) data, origem, saldo FROM public.extrato_linhas WHERE saldo IS NOT NULL ORDER BY data, origem, ordem DESC
), cart AS (
  SELECT public.proximo_dia_util(data_pagamento) AS data, sum(valor * (1 - taxa_aplicada/100)) AS cartoes_esperado
  FROM public.servicos_pagamentos WHERE pago AND data_pagamento IS NOT NULL AND tipo IN ('Débito','Crédito à vista','Crédito Parcelado')
  GROUP BY 1
), din AS (
  SELECT data_pagamento AS data, sum(valor) AS dinheiro_os FROM public.servicos_pagamentos WHERE pago AND tipo='Dinheiro' AND data_pagamento IS NOT NULL GROUP BY 1
), dep AS (
  SELECT data, sum(valor) FILTER (WHERE tipo='deposito') AS depositos_caixa, sum(valor) FILTER (WHERE tipo='saque') AS saques_caixa FROM public.financeiro_caixa_movimentos GROUP BY data
), pend AS (
  SELECT data, count(*) AS pendencias_qtd FROM public.vw_conciliacao_pendencias GROUP BY data
)
SELECT d.data,
  CASE WHEN fd.status = 'fechado' THEN 'fechado'
       WHEN ext.data IS NULL THEN 'sem_extrato'
       WHEN coalesce(pend.pendencias_qtd,0) > 0 THEN 'pendente'
       ELSE 'conciliado' END AS status,
  coalesce(pend.pendencias_qtd,0)::int AS pendencias_qtd,
  coalesce(ext.ignoradas,0)::int AS ignoradas_qtd,
  coalesce(ext.entradas_inter,0) AS entradas_inter, coalesce(ext.saidas_inter,0) AS saidas_inter,
  coalesce(ext.pix_stone,0) AS pix_stone,
  coalesce(cart.cartoes_esperado,0) AS cartoes_esperado, coalesce(ext.cartoes_recebido,0) AS cartoes_recebido,
  coalesce(din.dinheiro_os,0) AS dinheiro_os, coalesce(dep.depositos_caixa,0) AS depositos_caixa, coalesce(dep.saques_caixa,0) AS saques_caixa,
  (SELECT saldo FROM sal WHERE sal.data=d.data AND sal.origem='inter') AS saldo_inter_extrato,
  (SELECT saldo FROM sal WHERE sal.data=d.data AND sal.origem='stone') AS saldo_stone_extrato,
  fd.contagem_dinheiro, fd.saldo_dinheiro_sistema, fd.diferenca_dinheiro,
  fd.fechado_em, fd.reaberto_em, fd.motivo_reabertura, fd.observacoes
FROM dias d
LEFT JOIN public.fechamentos_dia fd ON fd.data = d.data
LEFT JOIN ext ON ext.data = d.data
LEFT JOIN cart ON cart.data = d.data
LEFT JOIN din ON din.data = d.data
LEFT JOIN dep ON dep.data = d.data
LEFT JOIN pend ON pend.data = d.data;

GRANT SELECT ON public.vw_conciliacao_pendencias, public.vw_fechamento_resumo_dia TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.importar_extrato_linhas(uuid, jsonb), public.aplicar_conciliacao(date, date, jsonb, jsonb) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.importar_extrato_linhas(uuid, jsonb), public.aplicar_conciliacao(date, date, jsonb, jsonb), public.proximo_dia_util(date) TO authenticated, service_role;
