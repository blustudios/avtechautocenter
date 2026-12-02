CREATE OR REPLACE FUNCTION public.valor_busca(p text) RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE t text := regexp_replace(coalesce(p,''), '(?i)r\$|\s', '', 'g');
BEGIN
  IF t ~ '^\d{1,3}(\.\d{3})+(,\d{1,2})?$' THEN RETURN replace(replace(t, '.', ''), ',', '.')::numeric; END IF;
  IF t ~ '^\d+(,\d{1,2})?$' THEN RETURN replace(t, ',', '.')::numeric; END IF;
  IF t ~ '^\d+\.\d{1,2}$' THEN RETURN t::numeric; END IF;
  RETURN NULL;
END; $$;

CREATE OR REPLACE FUNCTION public.buscar_servicos(p_termo text) RETURNS SETOF text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH tok AS (
    SELECT public.normalizar_texto(w) AS norm, replace(public.normalizar_texto(w), ' ', '') AS compacto,
           regexp_replace(w, '\D', '', 'g') AS dig, public.valor_busca(w) AS val
    FROM regexp_split_to_table(trim(coalesce(p_termo, '')), '\s+') w
    WHERE w <> '' AND w !~* '^r\$?$' AND public.normalizar_texto(w) <> ''
  ), docs AS (
    SELECT s.id, s.valor_total,
      public.normalizar_texto(concat_ws(' ', s.id, c.nome, ca.placa, s.carro_placa, s.carro_placa_livre, ca.marca, ca.modelo,
        s.carro_marca, s.carro_modelo, s.carro_marca_livre, s.carro_modelo_livre, s.observacoes,
        (SELECT string_agg(i.descricao, ' ') FROM public.servicos_itens i WHERE i.servico_id = s.id),
        (SELECT string_agg(k.item, ' ') FROM public.servicos_custos k WHERE k.servico_id = s.id))) AS hay,
      regexp_replace(coalesce(c.cpf, ''), '\D', '', 'g') AS cpf, regexp_replace(coalesce(c.whatsapp, ''), '\D', '', 'g') AS wpp
    FROM public.servicos s LEFT JOIN public.clientes c ON c.cpf = s.cliente_cpf LEFT JOIN public.carros ca ON ca.placa = s.carro_placa
  )
  SELECT d.id FROM docs d
  WHERE EXISTS (SELECT 1 FROM tok)
    AND NOT EXISTS (SELECT 1 FROM tok t WHERE NOT (
      position(t.norm IN d.hay) > 0
      OR position(t.compacto IN replace(d.hay, ' ', '')) > 0
      OR (length(t.dig) >= 3 AND (position(t.dig IN d.cpf) > 0 OR position(t.dig IN d.wpp) > 0))
      OR (t.val IS NOT NULL AND (abs(d.valor_total - t.val) <= 0.01
          OR EXISTS (SELECT 1 FROM public.servicos_pagamentos p WHERE p.servico_id = d.id AND abs(p.valor - t.val) <= 0.01)))))
  LIMIT 500;
$$;

-- Undo reconciliation links of the given platform records (whole groups); refuses closed days. Returns affected line dates.
CREATE OR REPLACE FUNCTION public.desfazer_conciliacao_refs(p_ref_tipo text, p_ids uuid[]) RETURNS SETOF date
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_dia date;
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS _grp(grupo uuid) ON COMMIT DROP; DELETE FROM _grp;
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
END; $$;

CREATE OR REPLACE FUNCTION public.excluir_servico(p_id text) RETURNS SETOF date
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_pag uuid[]; v_cus uuid[];
BEGIN
  SELECT array_agg(id) INTO v_pag FROM public.servicos_pagamentos WHERE servico_id = p_id;
  SELECT array_agg(id) INTO v_cus FROM public.servicos_custos WHERE servico_id = p_id;
  CREATE TEMP TABLE IF NOT EXISTS _dias(d date) ON COMMIT DROP; DELETE FROM _dias;
  INSERT INTO _dias SELECT * FROM public.desfazer_conciliacao_refs('servico_pagamento', v_pag);
  INSERT INTO _dias SELECT * FROM public.desfazer_conciliacao_refs('servico_custo', v_cus);
  UPDATE public.estoque_pneus e SET quantidade = e.quantidade + x.q
    FROM (SELECT pneu_id, sum(quantidade) q FROM public.servicos_pneus WHERE servico_id = p_id AND baixa_estoque AND pneu_id IS NOT NULL GROUP BY pneu_id) x
    WHERE e.id = x.pneu_id;
  DELETE FROM public.financeiro_caixa_movimentos WHERE servico_id = p_id AND origem = 'custo';
  DELETE FROM public.servicos WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Serviço não encontrado ou acesso não permitido'; END IF;
  RETURN QUERY SELECT DISTINCT d FROM _dias;
END; $$;

REVOKE EXECUTE ON FUNCTION public.buscar_servicos(text), public.desfazer_conciliacao_refs(text, uuid[]), public.excluir_servico(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.buscar_servicos(text), public.desfazer_conciliacao_refs(text, uuid[]), public.excluir_servico(text) TO authenticated, service_role;