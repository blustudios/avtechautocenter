ALTER TABLE public.integracao_execucoes ADD COLUMN IF NOT EXISTS detalhes jsonb, ADD COLUMN IF NOT EXISTS message_id text;
CREATE UNIQUE INDEX IF NOT EXISTS integracao_execucoes_message_id_uniq ON public.integracao_execucoes (integracao, message_id) WHERE message_id IS NOT NULL;
GRANT INSERT, UPDATE ON public.config_integracoes TO authenticated;
CREATE POLICY "Staff can insert email inbound address" ON public.config_integracoes FOR INSERT TO authenticated
  WITH CHECK (chave = 'email_inbound_endereco' AND (select public.is_staff((select auth.uid()))));
CREATE POLICY "Staff can update email inbound address" ON public.config_integracoes FOR UPDATE TO authenticated
  USING (chave = 'email_inbound_endereco' AND (select public.is_staff((select auth.uid()))))
  WITH CHECK (chave = 'email_inbound_endereco' AND (select public.is_staff((select auth.uid()))));