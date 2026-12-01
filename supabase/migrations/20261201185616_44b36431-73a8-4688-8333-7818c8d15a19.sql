DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role') THEN
    CREATE TYPE public.app_role AS ENUM ('admin', 'staff');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role IN ('admin','staff'))
$$;
REVOKE EXECUTE ON FUNCTION public.is_staff(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_staff(uuid) TO authenticated, service_role;

-- Existing accounts become staff
INSERT INTO public.user_roles (user_id, role) SELECT id, 'admin' FROM auth.users ON CONFLICT DO NOTHING;

DO $$
DECLARE t text; p record;
  tabs text[] := ARRAY['bandeiras','carros','clientes','configuracoes_app','estoque_pneus','estoque_pneus_compras','financeiro_caixa','financeiro_caixa_movimentos','financeiro_categorias','financeiro_lancamentos','financeiro_origens','financeiro_recorrencias','fornecedores','maquininhas','marcas_carros','marcas_pneus','modelos_carros','servicos','servicos_custos','servicos_historico','servicos_itens','servicos_pagamentos','servicos_pneus','taxas'];
BEGIN
  FOREACH t IN ARRAY tabs LOOP
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    IF t = 'configuracoes_app' THEN
      EXECUTE format('CREATE POLICY "Staff read" ON public.%I FOR SELECT TO authenticated USING ((select public.is_staff((select auth.uid()))))', t);
      EXECUTE format('CREATE POLICY "Staff insert" ON public.%I FOR INSERT TO authenticated WITH CHECK ((select public.is_staff((select auth.uid()))))', t);
      EXECUTE format('CREATE POLICY "Staff update" ON public.%I FOR UPDATE TO authenticated USING ((select public.is_staff((select auth.uid())))) WITH CHECK ((select public.is_staff((select auth.uid()))))', t);
    ELSE
      EXECUTE format('CREATE POLICY "Staff manage" ON public.%I FOR ALL TO authenticated USING ((select public.is_staff((select auth.uid())))) WITH CHECK ((select public.is_staff((select auth.uid()))))', t);
    END IF;
  END LOOP;
END $$;