CREATE OR REPLACE FUNCTION public.importar_extrato_linhas(p_arquivo_id uuid, p_linhas jsonb)
 RETURNS TABLE(novas integer, existentes integer, atualizadas integer)
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_novas integer; v_atual integer; v_total integer;
BEGIN
  v_total := jsonb_array_length(coalesce(p_linhas,'[]'::jsonb));
  CREATE TEMP TABLE IF NOT EXISTS _imp(id uuid, inserido boolean) ON COMMIT DROP; DELETE FROM _imp WHERE true;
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
  CREATE TEMP TABLE IF NOT EXISTS _canc(id uuid) ON COMMIT DROP; DELETE FROM _canc WHERE true;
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

CREATE OR REPLACE FUNCTION public.desfazer_conciliacao_refs(p_ref_tipo text, p_ids uuid[])
 RETURNS SETOF date
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_dia date;
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS _grp(grupo uuid) ON COMMIT DROP; DELETE FROM _grp WHERE true;
  INSERT INTO _grp SELECT DISTINCT grupo FROM public.conciliacao_vinculos WHERE ref_tipo = p_ref_tipo AND ref_id = ANY(coalesce(p_ids, '{}'));
  SELECT min(l.data) INTO v_dia FROM public.conciliacao_vinculos v JOIN public.extrato_linhas l ON l.id = v.extrato_linha_id
    JOIN public.fechamentos_dia f ON f.data = l.data AND f.status = 'fechado' WHERE v.grupo IN (SELECT grupo FROM _grp);
  IF v_dia IS NOT NULL THEN RAISE EXCEPTION 'Conciliado no fechamento de % (dia fechado). Reabra o dia para alterar.', to_char(v_dia, 'DD/MM'); END IF;
  RETURN QUERY WITH apagados AS (
    DELETE FROM public.conciliacao_vinculos WHERE grupo IN (SELECT grupo FROM _grp) RETURNING extrato_linha_id, ref_tipo, ref_id),
  linhas AS (SELECT extrato_linha_id AS id FROM apagados UNION SELECT ref_id FROM apagados WHERE ref_tipo = 'extrato_linha'),
  upd AS (UPDATE public.extrato_linhas l SET status = 'pendente', regra_aplicada = NULL, regra_quase = NULL, pendencia_info = NULL
    WHERE l.id IN (SELECT id FROM linhas) AND l.status = 'conciliado' RETURNING l.data)
  SELECT DISTINCT data FROM upd;
END; $function$;

CREATE OR REPLACE FUNCTION public.excluir_servico(p_id text)
 RETURNS SETOF date
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_pag uuid[]; v_cus uuid[];
BEGIN
  SELECT array_agg(id) INTO v_pag FROM public.servicos_pagamentos WHERE servico_id = p_id;
  SELECT array_agg(id) INTO v_cus FROM public.servicos_custos WHERE servico_id = p_id;
  CREATE TEMP TABLE IF NOT EXISTS _dias(d date) ON COMMIT DROP; DELETE FROM _dias WHERE true;
  INSERT INTO _dias SELECT * FROM public.desfazer_conciliacao_refs('servico_pagamento', v_pag);
  INSERT INTO _dias SELECT * FROM public.desfazer_conciliacao_refs('servico_custo', v_cus);
  UPDATE public.estoque_pneus e SET quantidade = e.quantidade + x.q
    FROM (SELECT pneu_id, sum(quantidade) q FROM public.servicos_pneus WHERE servico_id = p_id AND baixa_estoque AND pneu_id IS NOT NULL GROUP BY pneu_id) x
    WHERE e.id = x.pneu_id;
  DELETE FROM public.financeiro_caixa_movimentos WHERE servico_id = p_id AND origem = 'custo';
  DELETE FROM public.servicos WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Serviço não encontrado ou acesso não permitido'; END IF;
  RETURN QUERY SELECT DISTINCT d FROM _dias;
END; $function$;