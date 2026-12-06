CREATE OR REPLACE FUNCTION public.proteger_conciliacao_ref()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE v_tipo text := TG_ARGV[0]; v_cols text[] := TG_ARGV[1:]; v_dia date; v_old jsonb; v_new jsonb;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD); v_new := to_jsonb(NEW);
    IF NOT EXISTS (SELECT 1 FROM unnest(v_cols) c WHERE (v_old->c) IS DISTINCT FROM (v_new->c)) THEN RETURN NEW; END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.conciliacao_vinculos WHERE ref_tipo = v_tipo AND ref_id = OLD.id) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  SELECT min(l.data) INTO v_dia FROM public.conciliacao_vinculos v
    JOIN public.extrato_linhas l ON l.id = v.extrato_linha_id
    JOIN public.fechamentos_dia f ON f.data = l.data AND f.status = 'fechado'
   WHERE v.grupo IN (SELECT grupo FROM public.conciliacao_vinculos WHERE ref_tipo = v_tipo AND ref_id = OLD.id);
  IF v_dia IS NOT NULL THEN
    RAISE EXCEPTION 'Conciliado no fechamento de % (dia fechado). Reabra o dia para alterar.', to_char(v_dia, 'DD/MM');
  END IF;
  WITH g AS (SELECT DISTINCT grupo FROM public.conciliacao_vinculos WHERE ref_tipo = v_tipo AND ref_id = OLD.id),
   del AS (DELETE FROM public.conciliacao_vinculos v WHERE v.grupo IN (SELECT grupo FROM g) RETURNING extrato_linha_id, ref_tipo, ref_id)
  UPDATE public.extrato_linhas l SET status = 'pendente', regra_aplicada = NULL, regra_quase = NULL, pendencia_info = NULL
   WHERE l.id IN (SELECT extrato_linha_id FROM del UNION SELECT ref_id FROM del WHERE ref_tipo = 'extrato_linha') AND l.status = 'conciliado';
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END; $function$;

CREATE TRIGGER proteger_conciliacao BEFORE DELETE OR UPDATE ON public.servicos_pagamentos
  FOR EACH ROW EXECUTE FUNCTION public.proteger_conciliacao_ref('servico_pagamento','id','valor','tipo','data_pagamento','pago','servico_id','maquininha_id');
CREATE TRIGGER proteger_conciliacao BEFORE DELETE OR UPDATE ON public.servicos_custos
  FOR EACH ROW EXECUTE FUNCTION public.proteger_conciliacao_ref('servico_custo','id','valor','quantidade','data_compra','forma_pagamento','fornecedor_id');
CREATE TRIGGER proteger_conciliacao BEFORE DELETE OR UPDATE ON public.financeiro_lancamentos
  FOR EACH ROW EXECUTE FUNCTION public.proteger_conciliacao_ref('lancamento','id','valor_realizado','data','status_pagamento','tipo','origem_id');

UPDATE public.conciliacao_vinculos SET ref_id = '6a76516f-dd4a-499e-af69-09053a97a9b1' WHERE ref_tipo = 'servico_pagamento' AND ref_id = 'a8af0bd5-cd7c-4edb-a8f9-d0458c96cdf6';
UPDATE public.conciliacao_vinculos SET ref_id = '4f0d8922-4069-4586-929a-366b1e47204b' WHERE ref_tipo = 'servico_pagamento' AND ref_id = 'ac152cac-73f4-4afb-99b3-4933d0ac6888';
UPDATE public.conciliacao_vinculos SET ref_id = 'a4a0e90d-bc8b-4aba-9472-88c28795bd15' WHERE ref_tipo = 'servico_pagamento' AND ref_id = 'a08d44da-d46b-4aad-8844-a9f86e6c6c19';