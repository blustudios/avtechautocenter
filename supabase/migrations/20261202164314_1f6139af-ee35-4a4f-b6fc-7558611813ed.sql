CREATE OR REPLACE FUNCTION public.aplicar_conciliacao(p_data_inicio date, p_data_fim date, p_linhas jsonb, p_vinculos jsonb)
 RETURNS void LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  DELETE FROM public.conciliacao_vinculos v USING public.extrato_linhas l
   WHERE v.extrato_linha_id = l.id AND v.criado_por = 'auto' AND l.data BETWEEN p_data_inicio AND p_data_fim
     AND NOT EXISTS (SELECT 1 FROM public.fechamentos_dia f WHERE f.data = l.data AND f.status = 'fechado');
  UPDATE public.extrato_linhas l SET
    status = x->>'status', regra_aplicada = nullif(x->>'regra_aplicada',''), regra_quase = nullif(x->>'regra_quase',''),
    pendencia_info = CASE WHEN x->'pendencia_info' = 'null'::jsonb THEN NULL ELSE x->'pendencia_info' END,
    fornecedor_id = coalesce(nullif(x->>'fornecedor_id','')::uuid, l.fornecedor_id)
  FROM jsonb_array_elements(coalesce(p_linhas,'[]'::jsonb)) x
  WHERE l.id = (x->>'id')::uuid AND l.status <> 'ignorado'
    AND NOT EXISTS (SELECT 1 FROM public.fechamentos_dia f WHERE f.data = l.data AND f.status = 'fechado');
  INSERT INTO public.conciliacao_vinculos(grupo, extrato_linha_id, ref_tipo, ref_id, valor, regra, criado_por)
  SELECT (v->>'grupo')::uuid, (v->>'extrato_linha_id')::uuid, v->>'ref_tipo', (v->>'ref_id')::uuid, coalesce((v->>'valor')::numeric,0), v->>'regra', 'auto'
  FROM jsonb_array_elements(coalesce(p_vinculos,'[]'::jsonb)) v
  WHERE NOT EXISTS (SELECT 1 FROM public.extrato_linhas l JOIN public.fechamentos_dia f ON f.data = l.data AND f.status = 'fechado'
                    WHERE l.id = (v->>'extrato_linha_id')::uuid)
  ON CONFLICT (ref_tipo, ref_id) DO NOTHING;
  UPDATE public.extrato_linhas l SET status = 'pendente', regra_aplicada = NULL,
    pendencia_info = '{"motivo":"registro da plataforma já vinculado a outra linha"}'::jsonb
  WHERE l.data BETWEEN p_data_inicio AND p_data_fim AND l.status = 'conciliado'
    AND NOT EXISTS (SELECT 1 FROM public.fechamentos_dia f WHERE f.data = l.data AND f.status = 'fechado')
    AND NOT EXISTS (SELECT 1 FROM public.conciliacao_vinculos v WHERE v.extrato_linha_id = l.id
                    OR (v.ref_tipo = 'extrato_linha' AND v.ref_id = l.id));
END; $function$;