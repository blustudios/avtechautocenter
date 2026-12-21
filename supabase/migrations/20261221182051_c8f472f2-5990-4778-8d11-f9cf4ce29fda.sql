CREATE OR REPLACE FUNCTION public.ignorar_linha_extrato(p_id uuid,p_motivo text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE l public.extrato_linhas%ROWTYPE;
BEGIN
 IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Acesso restrito à equipe'; END IF;
 IF coalesce(trim(p_motivo),'')='' THEN RAISE EXCEPTION 'Motivo obrigatório'; END IF;
 LOCK TABLE public.fechamentos_dia IN SHARE MODE;
 SELECT * INTO l FROM public.extrato_linhas WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR l.status<>'pendente' THEN RAISE EXCEPTION 'Linha não está mais pendente'; END IF;
 IF EXISTS(SELECT 1 FROM public.fechamentos_dia WHERE data=l.data AND status='fechado') THEN RAISE EXCEPTION 'Dia fechado. Reabra para alterar'; END IF;
 IF EXISTS(SELECT 1 FROM public.conciliacao_vinculos WHERE extrato_linha_id=p_id OR (ref_tipo='extrato_linha' AND ref_id=p_id)) THEN RAISE EXCEPTION 'Linha já vinculada'; END IF;
 UPDATE public.extrato_linhas SET status='ignorado',motivo_ignorado=trim(p_motivo),regra_aplicada=NULL,regra_quase=NULL,pendencia_info=NULL WHERE id=p_id;
END $$;
REVOKE ALL ON FUNCTION public.ignorar_linha_extrato(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ignorar_linha_extrato(uuid,text) TO authenticated;