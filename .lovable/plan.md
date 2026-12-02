# Corrigir data de encerramento das OS

Os três pontos citados foram confirmados no código. Também usam a data UTC: `src/lib/payments.ts` (linha 55), a data inicial da OS e do orçamento, o botão "Iniciar" e as datas padrão de novos pagamentos em `ServiceDialog.tsx`, e a data do orçamento em `ServiceViewDialog.tsx`.

## Comportamento final
- Uma OS já finalizada que é editada e salva mantém sua data de encerramento. A data só muda se o usuário alterar o campo.
- Ao finalizar uma OS sem data de encerramento, o sistema usa a data do último pagamento. Se não houver pagamento, usa a data de hoje no horário de Brasília.
- Com o status "Finalizado", o formulário mostra o campo "Data de encerramento", que pode ser editado.
- Toda alteração da data de encerramento fica registrada no histórico da OS.
- Todas as datas automáticas usam o dia de Brasília, mesmo depois das 21h.

## Arquivos e mudanças

1. **Novo `src/lib/dates.ts`**
   - `todaySP()`: retorna a data de hoje em `America/Sao_Paulo`, no formato `YYYY-MM-DD`, com `Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })`.
   - `resolveDataEncerramento(atual, pagamentos)`: devolve `atual` quando existir. Caso contrário, devolve a maior `data_pagamento` e, sem pagamentos, `todaySP()`. É uma função pura, que pode ser testada.

2. **Novo `src/lib/dates.test.ts`**
   - `todaySP` às 23h30 em Brasília, ou seja 02h30 UTC do dia seguinte, devolve o dia de Brasília. O teste usa relógio simulado.
   - Data existente é mantida.
   - Sem data existente, usa o último pagamento.
   - Sem data e sem pagamentos, usa hoje.

3. **`src/components/services/ServiceDialog.tsx`**
   - Trocar todas as `new Date().toISOString().split('T')[0]` por `todaySP()`. São as linhas 66, 68, 241, 306, 438, 451, 776 e 838.
   - Em `finalizeAfter`, usar `resolveDataEncerramento(form.data_encerramento, pagamentos)` no lugar da data de hoje.
   - Ao salvar com status "finalizado" e campo vazio, aplicar a mesma regra.
   - Adicionar ao lado de "Data de Entrada" um campo `Input type="date"` chamado "Data de Encerramento", visível quando `form.status === 'finalizado'`.
   - No bloco de histórico da edição, adicionar `logHistory(id, 'data_encerramento', original, novo)` quando o valor mudar.
   - No fluxo "Iniciar", que zera a data de encerramento (linha ~452), registrar essa mudança no histórico se havia data.

4. **`src/components/services/ServiceViewDialog.tsx`**
   - Ao mudar para "finalizado", gravar a data apenas se `service.data_encerramento` estiver vazio. Nesse caso, buscar `max(data_pagamento)` em `servicos_pagamentos` do serviço e aplicar `resolveDataEncerramento`.
   - Registrar `logHistory('data_encerramento', anterior, novo)` quando a data mudar.
   - Trocar a data do orçamento por `todaySP()`.

5. **`src/lib/payments.ts`**
   - Trocar a data de hoje da linha 55 por `todaySP()`.

6. **AGENTS.md**
   - Adicionar a regra: datas de negócio usam `todaySP()` e nunca `toISOString()`.
   - Adicionar a regra: a data de encerramento só é preenchida automaticamente quando está vazia.

## Fora do escopo
- Dados existentes no banco e estrutura de tabelas não serão alterados.
- `HistoryDialog.tsx` já exibe "Data de Encerramento" e não precisa de mudança.
