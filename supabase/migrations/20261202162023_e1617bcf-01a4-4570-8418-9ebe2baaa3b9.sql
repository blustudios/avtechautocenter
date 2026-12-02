REVOKE ALL ON public.fornecedor_apelidos FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fornecedor_apelidos TO authenticated;
GRANT ALL ON public.fornecedor_apelidos TO service_role;