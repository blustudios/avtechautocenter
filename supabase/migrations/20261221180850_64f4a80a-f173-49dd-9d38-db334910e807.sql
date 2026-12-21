CREATE OR REPLACE FUNCTION public.vincular_saidas(p_linhas uuid[], p_refs jsonb, p_acao text DEFAULT 'vincular') RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE g uuid := gen_random_uuid(); alvo numeric; soma numeric := 0; dif numeric; principal public.extrato_linhas%ROWTYPE; r jsonb; cu public.servicos_custos%ROWTYPE; lc public.financeiro_lancamentos%ROWTYPE; novo uuid; cat uuid; ori uuid; sid text; anterior numeric; total numeric; dia date; qtd integer;
BEGIN
 IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Acesso restrito à equipe'; END IF;
 IF p_acao NOT IN ('vincular','insumo','ajustar') OR coalesce(cardinality(p_linhas),0)=0 OR jsonb_typeof(p_refs) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Seleção inválida'; END IF;
 IF cardinality(p_linhas) <> (SELECT count(DISTINCT x) FROM unnest(p_linhas) x) THEN RAISE EXCEPTION 'Linhas repetidas'; END IF;
 LOCK TABLE public.fechamentos_dia IN SHARE MODE;
 PERFORM id FROM public.extrato_linhas WHERE id = ANY(p_linhas) ORDER BY id FOR UPDATE;
 SELECT count(*), sum(-valor) INTO qtd,alvo FROM public.extrato_linhas WHERE id=ANY(p_linhas) AND valor<0 AND origem='inter' AND status='pendente';
 IF qtd<>cardinality(p_linhas) THEN RAISE EXCEPTION 'Uma das saídas não está mais pendente'; END IF;
 IF EXISTS(SELECT 1 FROM public.conciliacao_vinculos WHERE extrato_linha_id=ANY(p_linhas) OR (ref_tipo='extrato_linha' AND ref_id=ANY(p_linhas))) THEN RAISE EXCEPTION 'Uma das linhas já está vinculada'; END IF;
 SELECT * INTO principal FROM public.extrato_linhas WHERE id=p_linhas[1];
 IF cardinality(p_linhas)>1 AND (principal.fornecedor_id IS NULL OR EXISTS(SELECT 1 FROM public.extrato_linhas WHERE id=ANY(p_linhas) AND fornecedor_id IS DISTINCT FROM principal.fornecedor_id)) THEN RAISE EXCEPTION 'Selecione saídas do mesmo fornecedor'; END IF;
 SELECT min(f.data) INTO dia FROM public.fechamentos_dia f JOIN public.extrato_linhas l ON l.data=f.data WHERE l.id=ANY(p_linhas) AND f.status='fechado';
 IF dia IS NOT NULL THEN RAISE EXCEPTION 'Dia fechado em %. Reabra para alterar.',to_char(dia,'DD/MM'); END IF;
 IF jsonb_array_length(p_refs)<>(SELECT count(DISTINCT (x->>'ref_tipo')||':'||(x->>'ref_id')) FROM jsonb_array_elements(p_refs) x) THEN RAISE EXCEPTION 'Registros repetidos'; END IF;
 FOR r IN SELECT x FROM jsonb_array_elements(p_refs) x ORDER BY x->>'ref_tipo',x->>'ref_id' LOOP
  IF EXISTS(SELECT 1 FROM public.conciliacao_vinculos WHERE ref_tipo=r->>'ref_tipo' AND ref_id=(r->>'ref_id')::uuid) THEN RAISE EXCEPTION 'Registro já vinculado'; END IF;
  IF r->>'ref_tipo'='servico_custo' THEN
   SELECT * INTO cu FROM public.servicos_custos WHERE id=(r->>'ref_id')::uuid FOR UPDATE;
   IF NOT FOUND OR cu.forma_pagamento='Dinheiro' THEN RAISE EXCEPTION 'Custo indisponível'; END IF;
   IF EXISTS(SELECT 1 FROM public.fechamentos_dia WHERE data=cu.data_compra AND status='fechado') THEN RAISE EXCEPTION 'Custo em dia fechado'; END IF;
   soma:=soma+round(cu.valor*cu.quantidade,2);
  ELSIF r->>'ref_tipo'='lancamento' THEN
   SELECT * INTO lc FROM public.financeiro_lancamentos WHERE id=(r->>'ref_id')::uuid FOR UPDATE;
   IF NOT FOUND OR lc.tipo<>'saida' OR lc.status_pagamento<>'pago' OR lc.valor_realizado<=0 OR EXISTS(SELECT 1 FROM public.financeiro_origens WHERE id=lc.origem_id AND nome='Dinheiro') THEN RAISE EXCEPTION 'Lançamento indisponível'; END IF;
   IF EXISTS(SELECT 1 FROM public.fechamentos_dia WHERE data=lc.data AND status='fechado') THEN RAISE EXCEPTION 'Lançamento em dia fechado'; END IF;
   soma:=soma+round(lc.valor_realizado,2);
  ELSE RAISE EXCEPTION 'Tipo de registro inválido'; END IF;
 END LOOP;
 dif:=round(alvo-soma,2);
 IF p_acao='insumo' THEN
  IF dif<=0 OR cardinality(p_linhas)<>1 THEN RAISE EXCEPTION 'Lançar diferença exige uma saída e diferença positiva'; END IF;
  SELECT id INTO cat FROM public.financeiro_categorias WHERE public.normalizar_texto(nome) LIKE 'insumos%' ORDER BY nome,id LIMIT 1;
  SELECT id INTO ori FROM public.financeiro_origens WHERE tipo='saida' AND public.normalizar_texto(nome)=CASE WHEN public.normalizar_texto(principal.movimento||' '||principal.descricao) LIKE '%pix%' THEN 'pix inter pj' ELSE 'debito inter pj' END LIMIT 1;
  IF cat IS NULL OR ori IS NULL THEN RAISE EXCEPTION 'Cadastre categoria Insumos e origem Inter'; END IF;
  INSERT INTO public.financeiro_lancamentos(tipo,data,descricao,categoria_id,origem_id,valor_previsto,valor_realizado,status_pagamento,mes_referencia,fornecedor_id,is_auto) VALUES('saida',principal.data,'Insumo — diferença: '||principal.descricao,cat,ori,dif,dif,'pago',date_trunc('month',principal.data)::date,principal.fornecedor_id,false) RETURNING id INTO novo;
  p_refs:=p_refs||jsonb_build_array(jsonb_build_object('ref_tipo','lancamento','ref_id',novo)); soma:=soma+dif;
 ELSIF p_acao='ajustar' THEN
  IF jsonb_array_length(p_refs)<>1 OR p_refs->0->>'ref_tipo'<>'servico_custo' OR dif>=0 THEN RAISE EXCEPTION 'Ajuste exige um custo com valor maior que o extrato'; END IF;
  SELECT * INTO cu FROM public.servicos_custos WHERE id=(p_refs->0->>'ref_id')::uuid;
  sid:=cu.servico_id;
  PERFORM id FROM public.servicos WHERE id=sid FOR UPDATE;
  IF cu.quantidade<=0 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
  IF EXISTS(SELECT 1 FROM public.fechamentos_dia f WHERE f.status='fechado' AND (f.data=cu.data_compra OR EXISTS(SELECT 1 FROM public.servicos_pagamentos p WHERE p.servico_id=sid AND p.pago AND p.data_pagamento=f.data) OR EXISTS(SELECT 1 FROM public.conciliacao_vinculos v JOIN public.extrato_linhas l ON l.id=v.extrato_linha_id WHERE l.data=f.data AND ((v.ref_tipo='servico_custo' AND v.ref_id IN(SELECT id FROM public.servicos_custos WHERE servico_id=sid)) OR (v.ref_tipo='servico_pagamento' AND v.ref_id IN(SELECT id FROM public.servicos_pagamentos WHERE servico_id=sid)))))) THEN RAISE EXCEPTION 'OS envolve dia fechado. Reabra para ajustar'; END IF;
  anterior:=cu.valor;
  UPDATE public.servicos_custos SET valor=round(alvo/cu.quantidade,6) WHERE id=cu.id;
  SELECT sum(valor*quantidade) INTO total FROM public.servicos_custos WHERE servico_id=sid;
  INSERT INTO public.servicos_historico(servico_id,campo,valor_anterior,valor_novo) VALUES(sid,'custo_valor:'||cu.id,anterior::text,round(alvo/cu.quantidade,6)::text);
  INSERT INTO public.servicos_historico(servico_id,campo,valor_anterior,valor_novo) SELECT sid,'custo_total',custo_total::text,round(total,2)::text FROM public.servicos WHERE id=sid;
  INSERT INTO public.servicos_historico(servico_id,campo,valor_anterior,valor_novo) SELECT sid,'lucro_liquido',lucro_liquido::text,round(valor_liquido-total,2)::text FROM public.servicos WHERE id=sid;
  UPDATE public.servicos SET custo_total=round(total,2),lucro_liquido=round(valor_liquido-total,2) WHERE id=sid;
  soma:=round(round(alvo/cu.quantidade,6)*cu.quantidade,2);
 END IF;
 IF jsonb_array_length(p_refs)=0 OR abs(round(alvo-soma,2))>0.05 THEN RAISE EXCEPTION 'A diferença deve ser até R$ 0,05'; END IF;
 FOR r IN SELECT x FROM jsonb_array_elements(p_refs) x LOOP
  IF r->>'ref_tipo'='servico_custo' THEN SELECT round(valor*quantidade,2) INTO total FROM public.servicos_custos WHERE id=(r->>'ref_id')::uuid; ELSE SELECT valor_realizado INTO total FROM public.financeiro_lancamentos WHERE id=(r->>'ref_id')::uuid; END IF;
  INSERT INTO public.conciliacao_vinculos(grupo,extrato_linha_id,ref_tipo,ref_id,valor,regra,criado_por) VALUES(g,principal.id,r->>'ref_tipo',(r->>'ref_id')::uuid,total,'manual_saida','manual');
 END LOOP;
 INSERT INTO public.conciliacao_vinculos(grupo,extrato_linha_id,ref_tipo,ref_id,valor,regra,criado_por) SELECT g,id,'extrato_linha',id,valor,'manual_saida','manual' FROM public.extrato_linhas WHERE id=ANY(p_linhas) AND id<>principal.id;
 UPDATE public.extrato_linhas SET status='conciliado',regra_aplicada='manual_saida',regra_quase=NULL,pendencia_info=NULL WHERE id=ANY(p_linhas);
 RETURN g;
END $$;
REVOKE ALL ON FUNCTION public.vincular_saidas(uuid[],jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.vincular_saidas(uuid[],jsonb,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.reverter_extrato(p_id uuid,p_acao text) RETURNS SETOF date LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE gs uuid[]; dia date;
BEGIN
 IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Acesso restrito à equipe'; END IF;
 IF p_acao NOT IN('reverter','desvincular') THEN RAISE EXCEPTION 'Ação inválida'; END IF;
 LOCK TABLE public.fechamentos_dia IN SHARE MODE;
 PERFORM id FROM public.extrato_linhas WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Linha não encontrada'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.extrato_linhas WHERE id=p_id AND ((p_acao='reverter' AND status='ignorado') OR (p_acao='desvincular' AND status='conciliado'))) THEN RAISE EXCEPTION 'Status mudou. Atualize a tela'; END IF;
 SELECT array_agg(DISTINCT grupo) INTO gs FROM public.conciliacao_vinculos WHERE extrato_linha_id=p_id OR (ref_tipo='extrato_linha' AND ref_id=p_id);
 IF p_acao='desvincular' AND (gs IS NULL OR EXISTS(SELECT 1 FROM public.conciliacao_vinculos WHERE grupo=ANY(gs) AND criado_por<>'manual')) THEN RAISE EXCEPTION 'Só vínculos manuais podem ser desfeitos aqui'; END IF;
 SELECT min(l.data) INTO dia FROM public.extrato_linhas l JOIN public.fechamentos_dia f ON f.data=l.data AND f.status='fechado' WHERE l.id=p_id OR l.id IN(SELECT extrato_linha_id FROM public.conciliacao_vinculos WHERE grupo=ANY(gs)) OR l.id IN(SELECT ref_id FROM public.conciliacao_vinculos WHERE grupo=ANY(gs) AND ref_tipo='extrato_linha');
 IF dia IS NOT NULL THEN RAISE EXCEPTION 'Grupo envolve dia fechado em %. Reabra para alterar.',to_char(dia,'DD/MM'); END IF;
 RETURN QUERY WITH d AS(DELETE FROM public.conciliacao_vinculos WHERE grupo=ANY(gs) RETURNING extrato_linha_id,ref_tipo,ref_id), ids AS(SELECT p_id AS id UNION SELECT extrato_linha_id FROM d UNION SELECT ref_id FROM d WHERE ref_tipo='extrato_linha'), u AS(UPDATE public.extrato_linhas SET status='pendente',motivo_ignorado=NULL,regra_aplicada=NULL,regra_quase=NULL,pendencia_info=NULL WHERE id IN(SELECT id FROM ids) RETURNING data) SELECT DISTINCT data FROM u;
END $$;
REVOKE ALL ON FUNCTION public.reverter_extrato(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reverter_extrato(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.listar_extratos(p_origem text,p_inicio date,p_fim date,p_status text DEFAULT 'todos',p_busca text DEFAULT '',p_pagina integer DEFAULT 0) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
WITH base AS(
 SELECT l.*, CASE WHEN l.status='pendente' AND l.regra_quase IS NOT NULL THEN 'sugestao' ELSE l.status END AS status_visual,
 EXISTS(SELECT 1 FROM public.fechamentos_dia f WHERE f.data=l.data AND f.status='fechado') AS fechado,
 EXISTS(SELECT 1 FROM public.conciliacao_vinculos v WHERE (v.extrato_linha_id=l.id OR (v.ref_tipo='extrato_linha' AND v.ref_id=l.id)) AND v.criado_por='manual') AS manual,
 coalesce((SELECT jsonb_agg(jsonb_build_object('ref_tipo',v.ref_tipo,'ref_id',v.ref_id,'valor',v.valor,'servico_id',coalesce(c.servico_id,p.servico_id),'descricao',coalesce(c.item,p.tipo,lc.descricao),'grupo',v.grupo)) FROM public.conciliacao_vinculos v LEFT JOIN public.servicos_custos c ON v.ref_tipo='servico_custo' AND c.id=v.ref_id LEFT JOIN public.servicos_pagamentos p ON v.ref_tipo='servico_pagamento' AND p.id=v.ref_id LEFT JOIN public.financeiro_lancamentos lc ON v.ref_tipo='lancamento' AND lc.id=v.ref_id WHERE v.ref_tipo<>'extrato_linha' AND v.grupo IN(SELECT grupo FROM public.conciliacao_vinculos WHERE extrato_linha_id=l.id OR (ref_tipo='extrato_linha' AND ref_id=l.id))), '[]'::jsonb) AS vinculados
 FROM public.extrato_linhas l WHERE l.origem=p_origem AND l.data BETWEEN p_inicio AND p_fim
 AND (coalesce(trim(p_busca),'')='' OR public.normalizar_texto(l.descricao) LIKE '%'||public.normalizar_texto(p_busca)||'%' OR abs(l.valor)=public.valor_busca(p_busca))
), filtrado AS(SELECT * FROM base WHERE p_status='todos' OR status_visual=p_status), pagina AS(SELECT * FROM filtrado ORDER BY data DESC,ordem DESC,id LIMIT 30 OFFSET greatest(0,p_pagina)*30), totais AS(SELECT status_visual,count(*) qtd,sum(valor) valor FROM filtrado GROUP BY status_visual), saldos AS(SELECT DISTINCT ON(data) data,saldo FROM public.extrato_linhas WHERE origem=p_origem AND p_origem='inter' AND data BETWEEN p_inicio AND p_fim AND saldo IS NOT NULL ORDER BY data,ordem DESC,id DESC)
SELECT jsonb_build_object('linhas',coalesce((SELECT jsonb_agg(to_jsonb(pagina) ORDER BY data DESC,ordem DESC,id) FROM pagina),'[]'::jsonb),'total',(SELECT count(*) FROM filtrado),'totais',coalesce((SELECT jsonb_agg(to_jsonb(totais)) FROM totais),'[]'::jsonb),'saldos',coalesce((SELECT jsonb_agg(to_jsonb(saldos) ORDER BY data DESC) FROM saldos),'[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.listar_extratos(text,date,date,text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.listar_extratos(text,date,date,text,text,integer) TO authenticated;