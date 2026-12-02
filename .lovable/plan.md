# Fase 2 — Extrato do Banco Inter pela API oficial

## Ponto de partida (verificado)
- Ainda não existe nenhuma Edge Function no projeto (`supabase/functions` não existe).
- As regras puras de conciliação estão em `src/lib/conciliacao/regras.ts` e `datas.ts`, e importam `src/lib/fornecedores/match.ts` pelo alias `@/`, que não funciona no Deno.
- `servico.ts` (reprocessar, proteção de dias fechados) usa o cliente do navegador.

## Passo 0 — Confirmar a API
Antes de codar, ler developers.inter.co (Banking v2): token (`/oauth/v2/token`, escopos `extrato.read` e o de saldo), `/banking/v2/extrato/completo` (paginação, `dataInicio`/`dataFim`, `x-conta-corrente`, campos `idTransacao`, `tipoTransacao`, `tipoOperacao`, `titulo`, `descricao`, `detalhes`) e `/banking/v2/saldo`. Ajustar o mapeamento ao que a documentação mostra.

## 1. Banco (migration)
- `config_integracoes` (chave pk, valor jsonb, updated_at), com `inter_api_inicio = "2026-12-01"`. Leitura para a equipe; escrita só pelo service role.
- `integracao_execucoes` (id, integracao, acao, inicio, fim, status, periodo_inicio, periodo_fim, linhas_novas, linhas_existentes, mensagem_erro). Leitura para a equipe; escrita só pelo service role.
- `extrato_linhas.raw jsonb null`.
- `extrato_linhas.arquivo_id` passa a aceitar valor vazio, porque as linhas da API não vêm de arquivo. Os dados existentes não mudam.
- Grants e RLS no padrão `is_staff`.

## 2. Regras compartilhadas (sem duplicar)
- Mover o código puro para `supabase/functions/_shared/conciliacao/`: `regras.ts`, `datas.ts`, `match.ts` (normalizarTexto e matcher), `inter.ts` (normalização de PEM e mapeamento da API) e `reprocessar.ts`. Este último terá a lógica de reprocessar, com a proteção de dias fechados, e receberá um cliente Supabase como parâmetro.
- Usar só imports relativos com extensão `.ts`.
- `src/lib/conciliacao/*` e `src/lib/fornecedores/match.ts` passam a reexportar desses arquivos, e o `servico.ts` do navegador chama o mesmo `reprocessar`. Assim a tela e a função usam exatamente o mesmo código, e os testes atuais continuam valendo.

## 3. Edge Function `inter-extrato`
- Autorização:
  - Usuário com JWT válido e `is_staff()` = true (via rpc com o token dele).
  - Ou o agendamento: header `x-cron-token` igual ao segredo `INTER_CRON_TOKEN`, comparado em tempo constante.
  - Qualquer outro chamador recebe 401/403.
- O cliente mTLS usa `Deno.createHttpClient({ cert, key })` depois de `normalizarPem()`, que aceita PEM multilinha, PEM em uma linha só ou base64. A função reconstrói BEGIN/END e quebra a cada 64 caracteres.
- O token fica em cache na memória durante a execução, até `expires_in`.
- Ações (corpo validado com Zod):
  - `teste`: pega o token e consulta o saldo. Devolve `{ok, saldo}` ou um erro legível: certificado inválido, credencial errada ou escopo faltando. Não grava nada.
  - `comparar {inicio, fim}`: busca todas as páginas e compara por dia com as `extrato_linhas` do Inter: quantidade, soma de entradas, soma de saídas e transações sem par (data+valor, com multiplicidade). Não grava nada.
  - `sincronizar`: vai de max(última data sincronizada pela API + 1, virada) até `todaySP()`, mas sempre refaz o dia de hoje e o anterior. Grava pelo RPC existente `importar_extrato_linhas` com `chave_unica = 'inter-api|' + idTransacao`, que não duplica. Ignora datas anteriores à virada e roda `reprocessar` para o período (dias fechados intactos).
- Toda execução grava em `integracao_execucoes`, sem tokens, certificados nem respostas brutas no log.
- Mapeamento para o padrão do CSV:
  - PIX crédito → "Pix recebido"
  - PIX débito → "Pix enviado"
  - Cartão débito → "Compra no débito"
  - Cartão crédito → "Compra - crédito debitado"
  - Boleto/título pago → "Pagamento de Título"
  - Demais débitos de pagamento → "Pagamento efetuado"
  - descricao = nome da contraparte ou estabelecimento, com espaços colapsados.
  - valor com sinal (débito negativo), saldo quando vier, JSON bruto em `raw`.

## 4. Agendamento
- `pg_cron` + `pg_net` chamando `sincronizar` duas vezes por dia:
  - 06:30 em São Paulo = 09:30 UTC
  - 22:30 em São Paulo = 01:30 UTC
- O token do agendamento fica no Vault do banco, nunca no SQL do repositório. Vai pelo `run_sql`, porque a URL é específica deste projeto.
- Rodar várias vezes não duplica nada.

## 5. Tela /fechamento
- Novo card "Banco Inter (automático)":
  - data de virada
  - última execução: data/hora, ok/erro e linhas novas
  - botões "Testar conexão", "Sincronizar agora" e "Comparar com CSV" (com período, padrão novembro/2026) e o resultado em tabela por dia
- Upload: o CSV do Inter descarta linhas com data na virada ou depois e mostra "X linhas ignoradas: período coberto pela API". A Stone continua igual.
- Banner e calendário: a partir da virada, o Inter conta como coberto quando houver linhas da API no dia ou uma sincronização ok posterior ao dia.

## 6. Testes (src/test)
- `normalizarPem`: PEM multilinha, PEM em uma linha e base64.
- Mapeamento de transações de exemplo (Pix recebido da Av Tech, Pix enviado, débito, crédito, título e pagamento): movimento, descricao, valor com sinal e chave_unica.
- Filtro da data de virada no importador de CSV.
- Os testes atuais de conciliação continuam passando depois da mudança de lugar do código.

## Detalhes técnicos
- O segredo `INTER_CRON_TOKEN` será criado com `generate_secret`. O valor gerado nunca é mostrado, então o mesmo valor também precisa ir para o Vault. Se não for possível copiar, a alternativa é a função ler o token do Vault via RPC restrito ao service role, deixando o Vault como fonte única. Fica decidido na implementação, sem expor o valor.
- Os secrets INTER_* serão conferidos com fetch_secrets antes de codar.
- Fora do escopo: Pix, pagamentos e boletos pela API, e Stone por API.
