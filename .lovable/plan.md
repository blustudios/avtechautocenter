# Etapa 2 — Fechamento do dia (extratos, conciliação e pendências)

## O que o usuário verá
- Novo item de menu "Fechamento" (/fechamento).
- Banner "N dias sem fechamento desde DD/MM".
- Calendário/lista de dias com status: sem extrato, pendente, conciliado, fechado.
- Área de upload: arrastar 1 ou 2 CSVs (Inter e/ou Stone). Após importar: "X linhas novas, Y já existiam" e conciliação automática.
- Card "Contagem do caixa" (mobile-first): valor contado hoje × saldo de dinheiro do sistema, com diferença.
- Ao abrir um dia: resumo (entradas/saídas Inter, Pix Stone, cartões esperado × recebido, dinheiro recebido em OS × depósitos no caixa × contagem), lista de pendências com ações (Lançar, Vincular, Ignorar com motivo, Salvar apelido), botões "Reprocessar", "Fechar dia" (só sem pendências abertas) e "Reabrir" (motivo obrigatório).
- Aviso "Este dia está fechado; reabra para alterar" nos diálogos de lançamento, pagamento e custo (apenas aviso).

## Banco de dados (uma migração, sem alterar dados existentes)
- Bucket privado `extratos` (ferramenta de bucket) + políticas em storage.objects só para staff (`is_staff`).
- Tabelas, todas com GRANT para authenticated/service_role, RLS e políticas staff-only:
  - `extratos_arquivos` (conforme especificado).
  - `extrato_linhas` com `chave_unica UNIQUE`, status/regra/motivo, `fornecedor_id` sugerido.
  - `conciliacao_vinculos` (grupo, extrato_linha_id, ref_tipo, ref_id, valor, regra, criado_por) + índice único parcial em (ref_tipo, ref_id) para garantir a regra h.
  - `feriados` (data pk, nome) populada com feriados nacionais de 2026 e 2027 (inclui 20/11; Carnaval, Sexta-feira Santa e Corpus Christi por data).
  - `fechamentos_dia` (campos especificados).
- RPC `importar_extrato_linhas(p_arquivo_id, p_linhas jsonb)` com `ON CONFLICT (chave_unica) DO NOTHING`, retornando novas/existentes e atualizando `linhas_novas`.
- RPC `aplicar_conciliacao(p_vinculos jsonb, p_linhas_status jsonb)` para gravar vínculos automáticos de forma atômica (apaga vínculos 'auto' do período e recria; manuais preservados).
- Views (security_invoker, somente leitura): `vw_fechamento_resumo_dia`, `vw_conciliacao_pendencias` (lado extrato e lado plataforma, com tipo de pendência e regra que quase bateu).

## Lógica (testável, em src/lib/conciliacao/)
- `parsers.ts`: detecção pelo cabeçalho; parser Inter (`;`, números BR, pula cabeçalhos iniciais) e Stone (CSV com aspas, "R$", data+hora, tarifa "Grátis" = 0); geração de `chave_unica`; período do arquivo.
- `nomes.ts`: caminho `AAAA-MM/ExtratoInter_DDMMAAAA[_a_DDMMAAAA].csv` (mês da data final).
- `diasUteis.ts`: próximo dia útil (pula sáb/dom/feriados).
- `regras.ts`: função pura `conciliar(linhas, plataforma, apelidos, feriados)` aplicando a–g em ordem, marcando registros usados (h), retornando vínculos, pendências de extrato (com diferença/esperados na regra c) e pendências de plataforma nos dias com extrato. Sugestão de fornecedor via `encontrarFornecedorPorTextoExtrato` da etapa 1.
- `fechamento.ts`: status do dia, pode-fechar, diferença de dinheiro.
- Testes em src/test: um por regra (a–h), parsers com as linhas de exemplo, dedupe de chave, dia útil com 20/11 e fim de semana, tolerância R$ 0,05, nome do arquivo.

## Telas e componentes
- `src/pages/Fechamento.tsx` + componentes em `src/components/fechamento/` (UploadExtratos, CalendarioDias, DiaDetalhe, PendenciaItem, VincularDialog, IgnorarDialog, ContagemCaixaCard, ReabrirDialog).
- "Lançar" reutiliza `LancamentoSaidaDialog` com valores iniciais e callback de salvo para criar o vínculo manual.
- "Salvar apelido" usa `salvar_fornecedor_com_apelidos` existente.
- Hook `useDiaFechado(data)` para o aviso nos diálogos existentes.
- Datas de negócio com `todaySP()`; React Query com invalidação após upload/ações.

## Detalhes técnicos
- Conciliação roda no navegador (função pura) e grava via RPC; carrega só o intervalo de datas do arquivo (±5 dias).
- Saldos do extrato do dia = último saldo da linha do dia (Inter: coluna Saldo; Stone: "Saldo depois" do último horário).
- Pagamentos de cartão usam `taxa_aplicada` já gravada; data de referência `data_pagamento` e `pago = true`.
- AGENTS.md ganha regras: chave_unica de extrato, vínculos auto recriados por período e manuais preservados, unicidade de registro vinculado.

## Fora do escopo
API do Inter, relatório de vendas Stone, alterar dados existentes, bloqueio real de edição em dia fechado.
