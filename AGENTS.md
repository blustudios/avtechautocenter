- Cash (Dinheiro) balance from Oct/2026 is derived from financeiro_caixa_movimentos (previous month + deposits − withdrawals) and written to financeiro_caixa; older months stay manual. Why: auditable cash history without breaking past data.

- Cash withdrawals from service costs (financeiro_caixa_movimentos.origem='custo') are derived: syncSaquesCusto(servicoId) deletes and recreates them after every cost save/delete. Why: ServiceDialog deletes and reinserts custos, so IDs are not stable.

- Business dates (YYYY-MM-DD) use todaySP() from src/lib/dates.ts, never toISOString(). Why: UTC shifts the day after 21h in Brasília.

- servicos.data_encerramento is auto-filled only when empty (latest payment date, else todaySP()) and every change is logged to servicos_historico. Why: editing a finished OS must not overwrite its closing date.

- Supplier names and statement aliases are saved atomically through salvar_fornecedor_com_apelidos under caller RLS; normalize with the same fixed accent map in SQL normalizar_texto and JS normalizarTexto. Why: avoid partial saves, ambiguous alias ownership and inconsistent reconciliation.
- New expense rows inherit supplier_id (fornecedor_id) from their recurrence, while manual titles carry a null supplier link. Why: preserve beneficiary identity across every generation path.
