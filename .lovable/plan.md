# Botão "PAGAR" para baixa rápida de saídas

## O que muda para o usuário
Em Financeiro > Lançamentos, cada linha de **saída** ganha um botão **PAGAR** ao lado do valor. Ao clicar, abre uma janela pequena chamada "Dar baixa no pagamento", com:

- **Data de pagamento**: vem preenchida com a data de hoje e pode ser editada.
- **Valor realizado**: se o valor realizado da linha for maior que zero, vem com esse valor. Senão, vem com o valor previsto. Pode ser editado com o mesmo campo de dinheiro do resto do sistema.
- **Origem da saída**: vem com a origem atual da linha e pode ser trocada pelas origens de saída cadastradas.
- Botões **Pagar** (verde) e **Cancelar** (vermelho).

Ao clicar em Pagar, a linha fica com status **Pago**, com a data e o valor informados. A lista e o resumo se atualizam na hora.

## Regras
- O botão aparece só em saídas lançadas à mão e ainda não pagas (A pagar ou Agendado). Não aparece em linhas automáticas (Custos de Serviço) nem em entradas.
- O valor precisa ser maior que zero e a data é obrigatória.
- Se a data de pagamento cair em outro mês, a linha **continua no mês original**, para não sumir da lista do mês em que estava prevista.
- Em linhas recorrentes, parceladas ou faturadas, a baixa vale **só para aquela linha**.

## Detalhes técnicos
- Novo `src/components/financeiro/PagarLancamentoDialog.tsx`: usa Dialog, input date, `CurrencyInput` e Select de `useOrigens()` filtrado em `tipo === 'saida'`.
- A regra do valor inicial fica em uma função pura em `src/lib/financeiro/`: `valorInicialPagamento(l) = valor_realizado > 0 ? valor_realizado : valor_previsto`. Ela ganha um teste no vitest, com os dois casos.
- A gravação faz `update` em `financeiro_lancamentos` com `{ status_pagamento: 'pago', data, valor_realizado, origem_id }` e mantém `mes_referencia`. Depois roda `invalidateQueries(['fin'])` e usa o overlay de carregamento existente.
- Em `TabLancamentos.tsx`, o botão entra na renderização da linha, junto do menu de ações, e a linha guarda o estado do lançamento selecionado.
- Nenhuma mudança no banco de dados.
