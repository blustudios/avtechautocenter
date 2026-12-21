# Testes SQL de conciliação de saídas

Executar apenas em um PostgreSQL local isolado, nunca apontar esses scripts para produção.

1. Criar banco descartável e carregar `saidas-schema-local.sql` (modelo mínimo das tabelas, RLS e auth de teste; não replica todos os triggers de produção).
2. Carregar as migrations de 21/12/2026 que criam `vincular_saidas`, `reverter_extrato`, `listar_extratos` e `ignorar_linha_extrato`, em ordem.
3. Executar `psql -v ON_ERROR_STOP=1 -f supabase/tests/saidas-integridade.sql`.

Os testes executam as RPCs SQL reais sob o papel authenticated e claims fictícias, validam RLS, grupos, valores, histórico, recusa de dias fechados, rollback e não reutilização. Todos os registros de teste são revertidos. A execução local não verifica as permissões, triggers completos ou pg_safeupdate de produção. A suíte Vitest verifica separadamente mutações com filtros.

4. Executar `python3 supabase/tests/saidas-concorrencia-local.py` com o banco local em `/tmp/conciliacao-pg/socket`, porta 55439. Esse teste permite uma gravação por conexão para validar concorrência, limpa as fixtures e não acessa produção.
