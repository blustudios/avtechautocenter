CREATE OR REPLACE VIEW public.vw_conciliacao_pendencias WITH (security_invoker = true) AS
SELECT l.data, 'extrato_'||l.origem AS lado, l.origem, trim(l.movimento||' '||l.descricao) AS descricao, l.valor,
  l.fornecedor_id AS fornecedor_sugerido_id, f.nome AS fornecedor_sugerido,
  CASE WHEN l.regra_quase = 'parcela_em_aberto' THEN 'parcela_em_aberto'
       WHEN l.valor >= 0 THEN 'entrada_sem_vinculo' ELSE 'saida_sem_vinculo' END AS tipo_pendencia,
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

CREATE OR REPLACE FUNCTION public.marcar_parcela_paga(p_linha_id uuid, p_lancamento_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE l public.extrato_linhas; x public.financeiro_lancamentos; v_mov text; v_origem uuid; v_valor numeric; v_obs text;
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Acesso não permitido'; END IF;
  SELECT * INTO l FROM public.extrato_linhas WHERE id = p_linha_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Linha do extrato não encontrada'; END IF;
  IF EXISTS (SELECT 1 FROM public.fechamentos_dia f WHERE f.data = l.data AND f.status = 'fechado') THEN
    RAISE EXCEPTION 'O dia % está fechado', to_char(l.data,'DD/MM/YYYY'); END IF;
  IF l.status <> 'pendente' OR l.valor >= 0 THEN RAISE EXCEPTION 'A linha não é uma saída pendente'; END IF;
  SELECT * INTO x FROM public.financeiro_lancamentos WHERE id = p_lancamento_id FOR UPDATE;
  IF NOT FOUND OR x.tipo <> 'saida' OR coalesce(x.status_pagamento,'') NOT IN ('a_pagar','agendado') OR coalesce(x.valor_realizado,0) <> 0 THEN
    RAISE EXCEPTION 'Lançamento não está em aberto'; END IF;
  IF EXISTS (SELECT 1 FROM public.conciliacao_vinculos WHERE ref_tipo='lancamento' AND ref_id = x.id) THEN
    RAISE EXCEPTION 'Lançamento já vinculado a outra linha'; END IF;
  v_valor := abs(l.valor);
  v_mov := public.normalizar_texto(l.movimento);
  SELECT id INTO v_origem FROM public.financeiro_origens WHERE tipo = 'saida' AND nome = CASE
    WHEN v_mov LIKE 'pagamento de titulo%' THEN 'Boleto Agendado Inter PJ'
    WHEN v_mov LIKE 'pix enviado%' THEN 'PIX Inter PJ'
    WHEN v_mov LIKE 'compra no debito%' OR v_mov LIKE 'compra credito debitado%' THEN 'Débito Inter PJ' END LIMIT 1;
  IF x.data <> l.data OR x.valor_previsto <> v_valor THEN
    v_obs := 'Pago conforme extrato ' || to_char(l.data,'DD/MM') || ' (antes vencimento ' || to_char(x.data,'DD/MM')
      || ', previsto R$ ' || replace(to_char(x.valor_previsto,'FM999999990.00'),'.',',') || ')';
  END IF;
  UPDATE public.financeiro_lancamentos SET status_pagamento = 'pago', valor_realizado = v_valor, data = l.data,
    origem_id = coalesce(v_origem, origem_id), fornecedor_id = coalesce(fornecedor_id, l.fornecedor_id),
    observacoes = CASE WHEN v_obs IS NULL THEN observacoes WHEN coalesce(observacoes,'') = '' THEN v_obs ELSE observacoes || E'\n' || v_obs END
  WHERE id = x.id;
  INSERT INTO public.conciliacao_vinculos(grupo, extrato_linha_id, ref_tipo, ref_id, valor, regra, criado_por)
  VALUES (gen_random_uuid(), l.id, 'lancamento', x.id, v_valor, 'parcela_em_aberto', 'manual');
  UPDATE public.extrato_linhas SET status = 'conciliado', regra_aplicada = 'parcela_em_aberto', regra_quase = NULL, pendencia_info = NULL WHERE id = l.id;
END; $$;
REVOKE EXECUTE ON FUNCTION public.marcar_parcela_paga(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.marcar_parcela_paga(uuid, uuid) TO authenticated, service_role;