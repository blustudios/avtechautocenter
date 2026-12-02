ALTER TABLE public.extrato_linhas DROP CONSTRAINT extrato_linhas_origem_check;
ALTER TABLE public.extrato_linhas ADD CONSTRAINT extrato_linhas_origem_check CHECK (origem = ANY (ARRAY['inter','stone','stone_vendas']));
ALTER TABLE public.extratos_arquivos DROP CONSTRAINT extratos_arquivos_origem_check;
ALTER TABLE public.extratos_arquivos ADD CONSTRAINT extratos_arquivos_origem_check CHECK (origem = ANY (ARRAY['inter','stone','stone_vendas']));

INSERT INTO public.config_integracoes(chave, valor) VALUES ('stone_vendas_inicio', '"2026-12-01"'::jsonb) ON CONFLICT (chave) DO NOTHING;

CREATE OR REPLACE FUNCTION public.stone_vendas_corte() RETURNS date LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT (valor #>> '{}')::date FROM public.config_integracoes WHERE chave = 'stone_vendas_inicio' $$;

DROP FUNCTION public.importar_extrato_linhas(uuid, jsonb);
CREATE FUNCTION public.importar_extrato_linhas(p_arquivo_id uuid, p_linhas jsonb)
 RETURNS TABLE(novas integer, existentes integer, atualizadas integer)
 LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE v_novas integer; v_atual integer; v_total integer;
BEGIN
  v_total := jsonb_array_length(coalesce(p_linhas,'[]'::jsonb));
  CREATE TEMP TABLE IF NOT EXISTS _imp(id uuid, inserido boolean) ON COMMIT DROP; DELETE FROM _imp;
  WITH ins AS (
    INSERT INTO public.extrato_linhas AS t (arquivo_id, origem, data, hora, movimento, descricao, contraparte, valor, tarifa, saldo, chave_unica, ordem, fornecedor_id, raw)
    SELECT p_arquivo_id, l->>'origem', (l->>'data')::date, nullif(l->>'hora',''), coalesce(l->>'movimento',''), coalesce(l->>'descricao',''), nullif(l->>'contraparte',''),
      (l->>'valor')::numeric, coalesce((l->>'tarifa')::numeric,0), nullif(l->>'saldo','')::numeric, l->>'chave_unica', coalesce((l->>'ordem')::int,0), nullif(l->>'fornecedor_id','')::uuid,
      CASE WHEN l ? 'raw' AND l->'raw' <> 'null'::jsonb THEN l->'raw' ELSE NULL END
    FROM jsonb_array_elements(coalesce(p_linhas,'[]'::jsonb)) l
    ON CONFLICT (chave_unica) DO UPDATE SET valor = EXCLUDED.valor, tarifa = EXCLUDED.tarifa, descricao = EXCLUDED.descricao, raw = EXCLUDED.raw
      WHERE t.origem = 'stone_vendas' AND EXCLUDED.origem = 'stone_vendas'
        AND (t.valor IS DISTINCT FROM EXCLUDED.valor OR t.raw->>'status' IS DISTINCT FROM EXCLUDED.raw->>'status' OR t.raw->>'estornado' IS DISTINCT FROM EXCLUDED.raw->>'estornado')
        AND NOT EXISTS (SELECT 1 FROM public.fechamentos_dia f WHERE f.data = t.data AND f.status = 'fechado')
    RETURNING t.id, (xmax = 0) AS inserido)
  INSERT INTO _imp SELECT id, inserido FROM ins;
  SELECT count(*) FILTER (WHERE inserido), count(*) FILTER (WHERE NOT inserido) INTO v_novas, v_atual FROM _imp;

  -- Cancelled/refunded sales: unlink (open days only) and ignore.
  CREATE TEMP TABLE IF NOT EXISTS _canc(id uuid) ON COMMIT DROP; DELETE FROM _canc;
  INSERT INTO _canc SELECT l.id FROM public.extrato_linhas l JOIN _imp i ON i.id = l.id
   WHERE l.origem = 'stone_vendas' AND l.status <> 'ignorado'
     AND (l.valor <= 0 OR public.normalizar_texto(l.raw->>'status') ~ '^(cancelad|estornad|negad|recusad)')
     AND NOT EXISTS (SELECT 1 FROM public.fechamentos_dia f WHERE f.data = l.data AND f.status = 'fechado');
  WITH g AS (SELECT DISTINCT grupo FROM public.conciliacao_vinculos v
              WHERE v.extrato_linha_id IN (SELECT id FROM _canc) OR (v.ref_tipo = 'extrato_linha' AND v.ref_id IN (SELECT id FROM _canc))),
   del AS (DELETE FROM public.conciliacao_vinculos v WHERE v.grupo IN (SELECT grupo FROM g) RETURNING extrato_linha_id, ref_tipo, ref_id)
  UPDATE public.extrato_linhas l SET status = 'pendente', regra_aplicada = NULL, regra_quase = NULL, pendencia_info = NULL
   WHERE l.id IN (SELECT extrato_linha_id FROM del UNION SELECT ref_id FROM del WHERE ref_tipo = 'extrato_linha') AND l.status = 'conciliado';
  UPDATE public.extrato_linhas SET status = 'ignorado', regra_aplicada = NULL, regra_quase = NULL, pendencia_info = NULL,
    motivo_ignorado = 'Venda cancelada/estornada na Stone' WHERE id IN (SELECT id FROM _canc);

  IF p_arquivo_id IS NOT NULL THEN
    UPDATE public.extratos_arquivos SET linhas_total = v_total, linhas_novas = v_novas WHERE id = p_arquivo_id;
  END IF;
  RETURN QUERY SELECT v_novas, v_total - v_novas - v_atual, v_atual;
END; $function$;

CREATE OR REPLACE FUNCTION public.saldo_estimado_stone()
 RETURNS TABLE(corte date, liquido_vendas numeric, transferencias numeric, saldo numeric)
 LANGUAGE sql STABLE SET search_path = public AS $$
  WITH c AS (SELECT public.stone_vendas_corte() AS d)
  SELECT c.d, v.s, t.s, v.s - t.s FROM c,
    LATERAL (SELECT coalesce(sum((raw->>'liquido')::numeric), 0) s FROM public.extrato_linhas
             WHERE origem = 'stone_vendas' AND status <> 'ignorado' AND data >= c.d) v,
    LATERAL (SELECT coalesce(sum(valor), 0) s FROM public.extrato_linhas
             WHERE origem = 'inter' AND data >= c.d AND valor > 0 AND public.normalizar_texto(movimento) = 'pix recebido'
               AND (public.normalizar_texto(descricao) LIKE '%av tech%' OR public.normalizar_texto(descricao) LIKE '%bruno yuki tomari%')) t
$$;
REVOKE EXECUTE ON FUNCTION public.saldo_estimado_stone() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.saldo_estimado_stone() TO authenticated, service_role;

CREATE OR REPLACE VIEW public.vw_conciliacao_pendencias WITH (security_invoker = true) AS
 SELECT l.data, ('extrato_'::text || l.origem) AS lado, l.origem,
    TRIM(BOTH FROM ((l.movimento || ' '::text) || l.descricao)) AS descricao, l.valor,
    l.fornecedor_id AS fornecedor_sugerido_id, f.nome AS fornecedor_sugerido,
    CASE WHEN l.regra_quase = 'parcela_em_aberto' THEN 'parcela_em_aberto'
         WHEN l.valor >= 0 THEN 'entrada_sem_vinculo' ELSE 'saida_sem_vinculo' END AS tipo_pendencia,
    l.regra_quase, l.pendencia_info, 'extrato_linha'::text AS ref_tipo, l.id AS ref_id
   FROM public.extrato_linhas l LEFT JOIN public.fornecedores f ON f.id = l.fornecedor_id
  WHERE l.status = 'pendente'
UNION ALL
 SELECT p.data_pagamento AS data, 'plataforma'::text AS lado, o.origem,
    ((p.tipo || ' · OS '::text) || p.servico_id) AS descricao, p.valor,
    NULL::uuid, NULL::text, 'pagamento_sem_extrato'::text, NULL::text, NULL::jsonb,
    'servico_pagamento'::text, p.id
   FROM public.servicos_pagamentos p
   LEFT JOIN public.maquininhas m ON m.id = p.maquininha_id
   CROSS JOIN LATERAL (SELECT CASE
       WHEN p.tipo <> 'Pix CNPJ' AND p.data_pagamento >= coalesce(public.stone_vendas_corte(), 'infinity'::date) THEN 'stone_vendas'
       WHEN p.tipo = 'Pix Máquina' THEN 'stone' ELSE 'inter' END AS origem) o
  WHERE p.pago AND p.data_pagamento IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.conciliacao_vinculos v WHERE v.ref_tipo = 'servico_pagamento' AND v.ref_id = p.id)
    AND ((o.origem IN ('stone','inter') AND p.tipo IN ('Pix CNPJ','Pix Máquina'))
      OR (o.origem = 'stone_vendas' AND p.tipo IN ('Pix Máquina','Débito','Crédito à vista','Crédito Parcelado')
          AND (upper(coalesce(m.nome,'')) = 'STONE' OR (m.id IS NULL AND p.tipo = 'Pix Máquina'))))
    AND EXISTS (SELECT 1 FROM public.extrato_linhas x WHERE x.data = p.data_pagamento AND x.origem = o.origem)
UNION ALL
 SELECT lc.data, 'plataforma'::text, 'inter'::text, lc.descricao, (- lc.valor_realizado),
    lc.fornecedor_id, fo.nome, 'lancamento_sem_extrato'::text, NULL::text, NULL::jsonb, 'lancamento'::text, lc.id
   FROM public.financeiro_lancamentos lc
     LEFT JOIN public.financeiro_origens o ON o.id = lc.origem_id
     LEFT JOIN public.fornecedores fo ON fo.id = lc.fornecedor_id
  WHERE lc.tipo = 'saida' AND lc.status_pagamento = 'pago' AND lc.valor_realizado > 0 AND COALESCE(o.nome, '') <> 'Dinheiro'
    AND EXISTS (SELECT 1 FROM public.extrato_linhas x WHERE x.data = lc.data AND x.origem = 'inter')
    AND NOT EXISTS (SELECT 1 FROM public.conciliacao_vinculos v WHERE v.ref_tipo = 'lancamento' AND v.ref_id = lc.id);

CREATE OR REPLACE VIEW public.vw_fechamento_resumo_dia WITH (security_invoker = true) AS
 WITH dias AS (SELECT data FROM public.extrato_linhas UNION SELECT data FROM public.fechamentos_dia),
 ext AS (
  SELECT data,
    sum(valor) FILTER (WHERE origem = 'inter' AND valor > 0) AS entradas_inter,
    sum(- valor) FILTER (WHERE origem = 'inter' AND valor < 0) AS saidas_inter,
    sum(valor) FILTER (WHERE origem = 'stone' AND movimento ~~* 'Crédito%' AND descricao = 'Transação') AS pix_stone,
    sum(valor) FILTER (WHERE origem = 'stone' AND descricao = ANY (ARRAY['Recebível de Cartão','Transferência entre contas Stone'])) AS cartoes_recebido,
    count(*) FILTER (WHERE status = 'ignorado') AS ignoradas,
    sum(valor) FILTER (WHERE origem = 'stone_vendas' AND status <> 'ignorado') AS vendas_bruto,
    sum((raw->>'liquido')::numeric) FILTER (WHERE origem = 'stone_vendas' AND status <> 'ignorado') AS vendas_liquido,
    count(*) FILTER (WHERE origem = 'stone_vendas' AND status <> 'ignorado') AS vendas_qtd,
    count(*) FILTER (WHERE pendencia_info ? 'taxa_divergente') AS taxa_div
  FROM public.extrato_linhas GROUP BY data
 ), sal AS (
  SELECT DISTINCT ON (data, origem) data, origem, saldo FROM public.extrato_linhas
  WHERE saldo IS NOT NULL ORDER BY data, origem, ordem DESC
 ), cart AS (
  SELECT public.proximo_dia_util(data_pagamento) AS data, sum(valor * (1 - taxa_aplicada / 100)) AS cartoes_esperado
  FROM public.servicos_pagamentos
  WHERE pago AND data_pagamento IS NOT NULL AND tipo = ANY (ARRAY['Débito','Crédito à vista','Crédito Parcelado'])
    AND public.proximo_dia_util(data_pagamento) < coalesce(public.stone_vendas_corte(), 'infinity'::date)
  GROUP BY 1
 ), din AS (
  SELECT data_pagamento AS data, sum(valor) AS dinheiro_os FROM public.servicos_pagamentos
  WHERE pago AND tipo = 'Dinheiro' AND data_pagamento IS NOT NULL GROUP BY data_pagamento
 ), dep AS (
  SELECT data, sum(valor) FILTER (WHERE tipo = 'deposito') AS depositos_caixa, sum(valor) FILTER (WHERE tipo = 'saque') AS saques_caixa
  FROM public.financeiro_caixa_movimentos GROUP BY data
 ), pend AS (
  SELECT data, count(*) AS pendencias_qtd FROM public.vw_conciliacao_pendencias GROUP BY data
 )
 SELECT d.data,
    CASE WHEN fd.status = 'fechado' THEN 'fechado' WHEN ext.data IS NULL THEN 'sem_extrato'
         WHEN COALESCE(pend.pendencias_qtd, 0) > 0 THEN 'pendente' ELSE 'conciliado' END AS status,
    COALESCE(pend.pendencias_qtd, 0)::integer AS pendencias_qtd,
    COALESCE(ext.ignoradas, 0)::integer AS ignoradas_qtd,
    COALESCE(ext.entradas_inter, 0) AS entradas_inter,
    COALESCE(ext.saidas_inter, 0) AS saidas_inter,
    COALESCE(ext.pix_stone, 0) AS pix_stone,
    COALESCE(cart.cartoes_esperado, 0) AS cartoes_esperado,
    COALESCE(ext.cartoes_recebido, 0) AS cartoes_recebido,
    COALESCE(din.dinheiro_os, 0) AS dinheiro_os,
    COALESCE(dep.depositos_caixa, 0) AS depositos_caixa,
    COALESCE(dep.saques_caixa, 0) AS saques_caixa,
    (SELECT sal.saldo FROM sal WHERE sal.data = d.data AND sal.origem = 'inter') AS saldo_inter_extrato,
    (SELECT sal.saldo FROM sal WHERE sal.data = d.data AND sal.origem = 'stone') AS saldo_stone_extrato,
    fd.contagem_dinheiro, fd.saldo_dinheiro_sistema, fd.diferenca_dinheiro, fd.fechado_em, fd.reaberto_em, fd.motivo_reabertura, fd.observacoes,
    COALESCE(ext.vendas_bruto, 0) AS vendas_stone_bruto,
    COALESCE(ext.vendas_liquido, 0) AS vendas_stone_liquido,
    COALESCE(ext.vendas_qtd, 0)::integer AS vendas_stone_qtd,
    COALESCE(ext.taxa_div, 0)::integer AS taxa_divergente_qtd
   FROM dias d
     LEFT JOIN public.fechamentos_dia fd ON fd.data = d.data
     LEFT JOIN ext ON ext.data = d.data
     LEFT JOIN cart ON cart.data = d.data
     LEFT JOIN din ON din.data = d.data
     LEFT JOIN dep ON dep.data = d.data
     LEFT JOIN pend ON pend.data = d.data;