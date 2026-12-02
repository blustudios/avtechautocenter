# Stone: trocar extrato da conta pelo relatório de vendas

## Etapas (ordem de construção)
1. **Banco (migration)**
   - Aceitar origem `stone_vendas` em `extrato_linhas` e `extratos_arquivos` (ajustar check/validação se houver).
   - `config_integracoes.stone_vendas_inicio = '2026-12-01'`.
   - `importar_extrato_linhas`: para `stone_vendas`, upsert por `chave_unica` — atualiza `raw`/valor/status quando status ou estorno mudou; devolve ids alterados. Venda Cancelada/Estornada ou bruto atualizado 0 → desfaz vínculos (só dia aberto) e marca `ignorado` com motivo.
   - `vw_conciliacao_pendencias` e `vw_fechamento_resumo_dia`: incluir `stone_vendas` (rótulo "Venda Stone"), aviso de taxa divergente e contagem por dia.
   - Função staff-only `saldo_estimado_stone()` = Σ líquido stone_vendas desde o corte − Σ transferências Stone→Inter recebidas desde o corte.
2. **Parser** `parseStoneVendas` em `_shared/conciliacao/parsers.ts`; `detectarOrigem` reconhece pelo cabeçalho (IDENTIFICADOR DA COBRANÇA + VALOR BRUTO). Linha → data/hora da autorização, valor = bruto atualizado, descrição legível ("Crédito MasterCard 3x •8012", "Pix QRcode"), metadados em `raw` (forma, bandeira, parcelas, bruto, líquido, taxa real, nº série, final cartão, status, id cobrança). `chave_unica = 'stone-venda|'+id cobrança`. Taxa real = (|desc venda|+|desc antecipação|+|desc unificado|)/bruto.
3. **Importação** (`importar.ts`, usado pelo upload e pelo `extrato-email`): formato novo aceito automaticamente; extrato antigo da Stone com data ≥ corte é descartado e conta "use o relatório de vendas" no resultado.
4. **Regras** (`regras.ts`):
   - Nova `venda_stone`: mesmo dia, valor bruto (tol 0,05), maquininha STONE, tipo compatível (Pix QRcode→Pix Máquina; Débito/Débito Pré-pago→Débito; Crédito 1x→Crédito à vista; Crédito N≥2→Parcelado com parcelas=N). Empate prioriza tipo+parcelas. N vendas↔1 pagamento e 1 venda↔N pagamentos do mesmo cliente reaproveitando o agrupamento atual. ±1 dia ou tipo/parcelas divergentes → só `regra_quase`.
   - Checagem de taxa no vínculo: diferença > R$ 0,05 → `pendencia_info.taxa_divergente` ("real x% vs cadastrada y%"), não bloqueia.
   - Regras antigas de cartão/Pix máquina/transferência baseadas no extrato Stone não rodam para datas ≥ corte.
   - Regra (a): com data ≥ corte, Pix recebido no Inter de "Av Tech Autocenter"/"BRUNO YUKI TOMARI" concilia sozinho como `transferencia_interna` sem contraparte.
5. **Limpeza de dados**: apagar linhas `stone` com data ≥ 01/12 (desfazendo vínculos) apenas em dias abertos; listar as de dias fechados para você decidir (01/12 hoje está fechado). Depois reprocessar 01/12 até hoje.
6. **Tela**: texto de upload "Stone: relatório de vendas (CSV)"; card "Saldo estimado na Stone" no Fechamento; aviso de taxa divergente na pendência e no resumo do dia; descrição/rótulo "Venda Stone" nas pendências e no vincular manual (inclui `PendenciaDialogs`, que hoje trata `origem === 'stone'`).
7. **Testes** (`src/test`): parser com as 5 linhas de exemplo (bruto, líquido, taxas 4,22%/0,89%/4,98%/0,49%, parcelas, dedupe), mapeamento tipo/parcelas, empate, sugestão ±1 dia, corte (extrato antigo descartado e regras antigas inativas ≥ corte), taxa divergente.

## Arquivos afetados
- `supabase/functions/_shared/conciliacao/`: `parsers.ts`, `importar.ts`, `regras.ts`, `reprocessar.ts`
- `supabase/functions/extrato-email/index.ts` (só mensagens/contagens)
- `src/lib/conciliacao/*` (re-exports), `src/components/fechamento/*` (upload, card de saldo, pendências, resumo)
- Nova migration; `AGENTS.md` (regra do corte Stone)
- `src/test/conciliacao.test.ts` + novo `stoneVendas.test.ts`

## Riscos
- **Upsert vs. dedupe atual**: hoje a importação é ON CONFLICT DO NOTHING; o upsert só pode valer para `stone_vendas`, senão muda o comportamento do Inter.
- **Dia fechado**: estornos que chegam depois do fechamento não podem desfazer vínculo; ficam registrados como aviso.
- **Cadastro dos pagamentos**: a regra depende de maquininha "STONE" e nomes de tipo exatos; confirmo os valores reais no banco antes de codificar.
- **Saldo estimado** é aproximado: ignora antecipações, tarifas e ajustes que só existiam no extrato antigo.
- **Arquivo do mês inteiro**: cada reenvio reprocessa o mês todo (mais lento, mas idempotente).
- **Limpeza**: 01/12 fechado bloqueia a troca nesse dia até você reabrir.
