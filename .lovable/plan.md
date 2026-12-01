# Editar registros no Histórico do Caixa

## O que muda para o usuário
- Em Financeiro > Caixa > Histórico, cada linha ganha um ícone de **lápis** (laranja) ao lado da lixeira.
- Ao clicar, abre a janela **Editar registro** com os campos já preenchidos:
  - **Valor**
  - **Data**, limitada aos dias do mês do extrato, para o registro continuar no mesmo mês
  - **Descrição**: só aparece em depósitos e saques avulsos e é obrigatória. Em depósitos de serviço, o texto do serviço aparece só para leitura.
- Botões **Salvar** e **Cancelar**.
- Ao salvar, o Dinheiro do mês é recalculado e o extrato se reorganiza pela nova data, com o saldo acumulado atualizado.
- Em depósito de serviço, o valor pode ser alterado (por exemplo, quando foi depositado só parte do valor). O registro continua ligado ao pagamento, que não volta para a lista de Depositar.

## Validações
- Valor maior que zero.
- A data precisa estar dentro do mês do extrato.
- A descrição não pode ficar vazia nos registros avulsos.

## Detalhes técnicos
- `src/lib/financeiro/caixaMovimentos.ts`: novo `updateMovimento(m, patch: {valor, data, descricao?})`. Ele faz o update em `financeiro_caixa_movimentos` por `id` e depois chama `recalcSaldoDinheiro(m.mes_referencia)`. A `descricao` só é enviada quando `servico_pagamento_id` é nulo.
- Função pura `validarEdicaoMovimento(mov, patch)` para as regras acima, com teste no vitest em `src/test/caixaMovimentos.test.ts`.
- `CaixaMovimentosDialogs.tsx`: novo `EditarMovimentoDialog` (com `CurrencyInput`, input date com `min`/`max` do mês e `Input` de descrição condicional). Em `HistoricoCaixaDialog`, entram o botão `Pencil` e o estado `toEdit`. Depois de salvar, invalida `['fin']`.
- Não precisa de migração: a tabela e as permissões de update já cobrem a mudança.
