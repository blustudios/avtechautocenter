# Importação de extratos por e-mail (Postmark Inbound)

## Objetivo
O usuário envia o CSV (Stone ou Inter) por e-mail para o endereço do Postmark; o webhook importa e concilia com exatamente o mesmo fluxo do upload, e a tela /fechamento mostra o resultado.

## 1. Código compartilhado (sem duplicar lógica)
Hoje o parser e a importação vivem só no front (`src/lib/conciliacao/parsers.ts` e `importarExtrato` em `servico.ts`).
- Mover `parsers.ts` para `supabase/functions/_shared/conciliacao/parsers.ts`; `src/lib/conciliacao/parsers.ts` passa a reexportar.
- Criar `_shared/conciliacao/importar.ts` com:
  - `decodificarCsv(bytes)`: UTF-8 com fallback Windows-1252 (mesma regra de `lerTexto`).
  - `importarTextoExtrato(client, { texto, nomeOriginal, conteudo, createdBy })`: parse → virada do Inter (`filtrarViradaInter`) → caminho `extratos/AAAA-MM/...` → upload no bucket → `extratos_arquivos` → apelidos → `importar_extrato_linhas`. Devolve origem, período, novas/existentes, situações ignoradas/desconhecidas, ignoradas pela virada.
- `importarExtrato(file)` do front vira um wrapper fino sobre `importarTextoExtrato` com o cliente do navegador. O reprocessamento continua via `reprocessarCom` (dias fechados intactos).

## 2. Banco (migration)
- `integracao_execucoes`: adicionar `detalhes jsonb` (remetente, assunto, qtd. de anexos, por arquivo: nome, origem, período, novas, existentes, ignoradas por situação/virada, erro) e `message_id text` com índice único parcial (where message_id is not null) para idempotência.
- `config_integracoes`: permitir staff inserir/atualizar apenas a chave `email_inbound_endereco` (hoje é somente leitura).
- Função `email_remetentes_permitidos()` não é possível em SQL (o segredo está nas Edge Functions); por isso a lista vem da própria função (ver item 3, rota GET).

## 3. Edge Function `extrato-email`
- `POST` (Postmark):
  1. Basic Auth comparada em tempo constante com `POSTMARK_WEBHOOK_USUARIO`/`POSTMARK_WEBHOOK_SENHA`; falhou → 401, nada gravado.
  2. Validação Zod do payload (FromFull.Email, Subject, MessageID, Date, Attachments[]).
  3. MessageID já registrado → 200 "duplicado", sem processar (insert com conflito no índice único garante isso mesmo em reenvio simultâneo).
  4. Remetente fora de `EXTRATO_REMETENTES` (minúsculas, separado por vírgula) → registra status `rejeitado` ("rejeitado: remetente"), 200.
  5. Anexos: no máximo 5, cada um até 5 MB, aceita `.csv` ou text/csv / application/vnd.ms-excel / text/plain cujo conteúdo é detectado como Inter/Stone; demais ficam em `detalhes` como "ignorado".
  6. Para cada CSV: `importarTextoExtrato` com cliente service role; depois `reprocessarCom` no período unido dos arquivos.
  7. Atualiza a execução: `ok` / `erro` (mensagem legível) / `rejeitado`; sempre 200 ao Postmark exceto falha de auth.
  - Nunca loga conteúdo dos anexos nem segredos (logs só com contagens e IDs).
- `GET` com JWT de staff (checa `is_staff`): devolve apenas a lista de e-mails permitidos para o card.
- A lógica de decisão (auth, remetente, filtro de anexos, idempotência) fica em `extrato-email/logica.ts`, pura e testável.

## 4. Tela /fechamento
- Novo card "Importação por e-mail": endereço (de `config_integracoes.email_inbound_endereco`, ou "não configurado"), remetentes permitidos (via GET da função) e últimas 10 execuções `integracao='email'` com status, remetente, arquivos e linhas novas/existentes.
- Configurações: campo para o staff editar `email_inbound_endereco`.

## 5. Testes (src/test)
Sobre `logica.ts` e o fluxo com um cliente falso:
- payload do Postmark com 1 anexo Stone em base64 (linhas de exemplo já usadas) → importado, origem stone, período correto;
- auth inválida → 401 e nada gravado;
- remetente não permitido → rejeitado;
- MessageID repetido → ignorado;
- anexo não-CSV → ignorado.

## 6. Ao final
- Regra no AGENTS.md (parsers/importação em `_shared`, idempotência por MessageID).
- Informar o URL: `https://USUARIO:SENHA@btbkgsogsminhiqubvuc.supabase.co/functions/v1/extrato-email` e pedir os segredos POSTMARK_WEBHOOK_USUARIO, POSTMARK_WEBHOOK_SENHA e EXTRATO_REMETENTES.

## Detalhes técnicos
- O upload no bucket pela função usa os bytes originais do anexo (mesmo nome de caminho do upload manual; `upsert`).
- `created_by` fica nulo nas importações por e-mail; a origem fica registrada em `integracao_execucoes`.
- Comparação em tempo constante: comparar digests SHA-256 byte a byte para não vazar tamanho.
