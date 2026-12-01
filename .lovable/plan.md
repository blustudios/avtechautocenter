# Forma de Pagamento nos Custos + Saque automático no Caixa

## O que muda para o usuário
- Cada linha de custo (janela de Serviço e "Editar custo" no Relatório de Custos) ganha o campo **Forma de Pagamento**, com as opções **Débito, Dinheiro, PIX**. Linhas novas vêm com **Débito**.
- Todos os custos já cadastrados passam a ficar como **Débito**.
- **Configurações > Financeiro** ganha a seção **Formas de pagamento de custos**: adicionar, renomear e remover opções. "Dinheiro" é fixa (não pode ser removida nem renomeada), porque é ela que movimenta o caixa. Uma opção em uso não pode ser removida.
- **Relatório de Custos**: nova coluna "Forma de Pagamento" e filtro por forma.

### Integração com o Caixa (Dinheiro)
- Custo pago em **Dinheiro** com data de compra entra sozinho como **saque** no Histórico do Caixa do mês da data de compra, com a descrição "Custo — [item] (Serviço [ID])" e o valor total da linha (valor × quantidade). O saldo de Dinheiro é recalculado.
- Vale só para meses a partir de Outubro/2026 (mesma regra do novo caixa). Custos sem data de compra (ex.: orçamento) não geram saque até a data ser preenchida.
- Mudar valor, quantidade ou data de um custo em dinheiro atualiza o saque correspondente. Excluir o custo ou o serviço apaga o saque.
- **Trocar de outra forma para Dinheiro**: popup de confirmação "Este custo vai entrar como saque no caixa em dinheiro."
- **Trocar de Dinheiro para outra forma**: popup "Este custo será excluído do histórico do caixa em dinheiro."
- Cancelar o popup mantém a forma anterior.
- No Histórico do Caixa, esses saques aparecem marcados como "Custo de serviço"; para alterar, edita-se o custo (o lápis e a lixeira levam essa orientação).

## Fluxo
```text
Salvar serviço / custo
   -> sincroniza saques de custo daquele serviço
      (remove os antigos, cria um por custo em Dinheiro com data >= Out/2026)
   -> recalcula o Dinheiro de cada mês afetado
```

## Detalhes técnicos
- Migração:
  - `servicos_custos.forma_pagamento text not null default 'Débito'` (backfill automático para Débito).
  - `financeiro_caixa_movimentos.origem text not null default 'manual'` ('manual' | 'servico_pagamento' | 'custo'), para identificar saques gerados por custos.
  - Lista de opções salva em `configuracoes_app` (chave `formas_pagamento_custo`, valor `["Débito","Dinheiro","PIX"]`), sem nova tabela.
- `src/lib/financeiro/custoCaixa.ts`: função pura `montarSaquesCusto(servicoId, custos)` (filtra Dinheiro + data >= início, calcula valor × qtd, descrição) e `syncSaquesCusto(servicoId)` que apaga movimentos `origem='custo'` do serviço, insere os novos e chama `recalcSaldoDinheiro` para cada mês afetado (antigos e novos). Sincronizar por serviço é necessário porque o ServiceDialog apaga e reinsere os custos ao salvar (IDs mudam).
- Chamar o sync em: salvar do `ServiceDialog`, `EditCustoDialog`, e exclusão de serviço (antes de apagar).
- Hook `useFormasPagamentoCusto()` (React Query, cache infinito) lendo `configuracoes_app`.
- `ServiceDialog.tsx` e `EditCustoDialog.tsx`: Select de forma + `AlertDialog` de confirmação ao entrar/sair de Dinheiro.
- `relatorios/Custos.tsx`: coluna, filtro e inclusão no select.
- `CaixaMovimentosDialogs.tsx`: badge "Custo de serviço" e bloqueio de editar/excluir em `origem='custo'`; depósitos de serviço passam a gravar `origem='servico_pagamento'`.
- `pages/configuracoes/Financeiro.tsx`: seção de gestão das opções.
- Testes vitest para `montarSaquesCusto`: só Dinheiro, só com data >= Out/2026, valor = valor × quantidade.
- Registrar regra no AGENTS.md (saques de custo são derivados e sincronizados por serviço).
