- Cash (Dinheiro) balance from Oct/2026 is derived from financeiro_caixa_movimentos (previous month + deposits − withdrawals) and written to financeiro_caixa; older months stay manual. Why: auditable cash history without breaking past data.

- syncSaquesCusto recreates cash withdrawals after cost save/delete; costs keep IDs. Why: auditable cash and stable refs.

- Business dates (YYYY-MM-DD) use todaySP() from src/lib/dates.ts, never toISOString(). Why: UTC shifts the day after 21h in Brasília.

- servicos.data_encerramento is auto-filled only when empty (latest payment date, else todaySP()) and every change is logged to servicos_historico. Why: editing a finished OS must not overwrite its closing date.

- Supplier names and statement aliases are saved atomically through salvar_fornecedor_com_apelidos under caller RLS; normalize with the same fixed accent map in SQL normalizar_texto and JS normalizarTexto. Why: avoid partial saves, ambiguous alias ownership and inconsistent reconciliation.
- New expense rows inherit supplier_id (fornecedor_id) from their recurrence, while manual titles carry a null supplier link. Why: preserve beneficiary identity across every generation path.
- Bank statement lines dedupe on extrato_linhas.chave_unica (Inter: data|historico|descricao|valor|saldo; Stone: data|horario|tipo|valor) via importar_extrato_linhas ON CONFLICT DO NOTHING. Why: overlapping uploads must never duplicate.
- Reconciliation rules live in the pure conciliar() in src/lib/conciliacao/regras.ts; aplicar_conciliacao rewrites only criado_por='auto' links for the date range, keeping manual links and ignored lines. Why: reprocessing must be repeatable without losing user decisions.
- A platform record links to at most one statement line (unique ref_tipo+ref_id); N lines ↔ 1 record puts the record on the first line and extra lines self-reference with ref_tipo='extrato_linha'. Why: enforce "never link a record twice" in the database.
- Day status is derived in vw_fechamento_resumo_dia; fechamentos_dia only stores closing, reopening and cash count. Why: one source of truth for the app and the AI reader.
- Reconciliation never touches closed days (fechamentos_dia.status='fechado'): enforced in aplicar_conciliacao and in prepararReprocesso, whose links stay reserved. Why: a closed day is final.
- Pure reconciliation code (regras, datas, match, reprocessar, Inter API mapping) lives in supabase/functions/_shared/conciliacao/ with relative .ts imports; src/lib re-exports it. Why: the browser and the inter-extrato edge function must run identical rules.
- Reconciliation reserves exact same-day 1:1 matches across the entire interval before relaxed or grouped rules; cost sums only use purchases from statement day minus two through statement day. Why: grouping must not steal exact matches or pay future purchases.
- Never execute DELETE or UPDATE without WHERE, including temporary-table cleanup; Supabase-js mutations must have filters. Why: production pg_safeupdate rejects unfiltered mutations even inside RPCs.
- Inter statement lines on/after config_integracoes.inter_api_inicio come only from the API (chave_unica 'inter-api|<idTransacao>'); the CSV importer drops them. Why: never duplicate one bank movement from two sources.
- The scheduled inter-extrato call authenticates with x-cron-token checked against the Vault secret inter_cron_token via verificar_cron_token (service role only). Why: no service key in SQL or the repo.
- Statement parsing and import (parsers, decodificarCsv, importarTextoExtrato) live in supabase/functions/_shared/conciliacao/; browser upload and the extrato-email webhook both call them. Why: one import path, same dedupe and Inter cut-over.
- The extrato-email webhook (Postmark Inbound) authenticates with Basic Auth from secrets, is idempotent on integracao_execucoes(integracao, message_id), and answers 200 to Postmark except on auth failure (401). Why: no duplicate imports and no endless Postmark retries.
- Open instalments (rule i, parcela_em_aberto) are only suggested in pendencia_info; payment + link happen only via the staff RPC marcar_parcela_paga, which refuses closed days. Why: never mark a bill paid without the user confirming.
- Incoming Pix auto-links only when the payer name matches the OS client (nomesBatem) or the OS has no client; other clients become 'pix_nome_diferente' suggestions. Why: equal value+date alone linked the wrong customer.
- OS save/start keeps payment/cost IDs; unlink changed/removed refs and reprocess touched dates. Why: protect reconciliation.
- Service deletion goes through the atomic RPC excluir_servico (unlinks reconciliation, restores tyres, deletes children). Why: no orphan links and no partial deletes.
- Services search uses RPC buscar_servicos (every word must match some field; values via valor_busca, mirrored in src/lib/buscaServicos.ts) and ignores the period filter. Why: find old services by client, plate, car, value or item.
- From config_integracoes.stone_vendas_inicio Stone comes only from the sales report (origem 'stone_vendas', chave 'stone-venda|<id cobrança>', upserted when status/refund changes); the old Stone statement is dropped on/after it and its rules stop there. Why: the statement splits card settlements and hid unregistered sales.
- Reconciled refs (servicos_pagamentos, servicos_custos, financeiro_lancamentos) are guarded by trigger proteger_conciliacao_ref: deleting or changing a reconciliation field unlinks the group on open days and raises on closed days; ServiceDialog saves costs by id like payments. Why: polymorphic ref_id has no FK and old tabs recreated rows.
- The build emits /version.json (vite plugin) and VersionGuard reloads stale tabs every 5 min / on focus, or warns when a dialog is open. Why: stale tabs ran old save logic.
- Fechamento rules ("needs closing", checklist, pendency titles/actions) are pure in src/lib/conciliacao/fechamento.ts and src/lib/fechamento/pendencias.ts; Inter/e-mail cards live in Configurações > Integrações. Why: testable rules, closing screen shows only to-dos.
