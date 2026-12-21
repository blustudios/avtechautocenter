# Plano — conciliação de saídas, e-mail e Extratos

## Escopo e ordem
Três entregas, nesta ordem. Nenhuma implementação, alteração de dados ou reprocessamento nesta etapa. Os exemplos de dezembro serão usados como casos de aceitação; os vínculos reais serão conferidos antes de qualquer correção em produção.

## 1. Conciliação de saídas

### Seleção e gravação manual
- Criar `VincularSaidaDialog` para linhas negativas, mantendo os diálogos de entradas e dos registros da plataforma.
- Buscar custos pelo total **valor unitário × quantidade**, excluindo Dinheiro, e lançamentos de saída sem vínculo. Janela inicial **−3/+1 dias**, editável; busca por item, OS e descrição. Priorizar fornecedor da linha, incluir custos sem fornecedor e ordenar por proximidade de data. Não exigir valor exato para mostrar candidatos.
- Permitir múltiplos registros e outras saídas pendentes do mesmo fornecedor na janela. Mostrar **Selecionado / Extrato / Diferença**, usando valores absolutos das saídas. Vincular somente com diferença absoluta ≤ R$ 0,05.
- “Sugerir combinação”: centavos inteiros, até 20 candidatos e 6 itens; pré-selecionar a melhor por fornecedor e proximidade. O limite afeta a sugestão, não a seleção manual; informar quando houver candidatos fora do limite.
- Diferença positiva: confirmação para criar saída paga de Insumos, com fornecedor, data da linha, valor realizado da diferença e origem Inter inferida pelo movimento. Incluir no mesmo grupo.
- Diferença negativa com um único custo: confirmar ajuste do valor unitário, respeitando quantidade; recalcular custo total/lucro da OS e registrar histórico. Recusar se houver dia fechado envolvido.
- Gravar tudo em uma **RPC atômica**, sob acesso da equipe: validar linhas/refs ainda livres, datas abertas e soma; criar eventual insumo ou ajustar custo; registrar grupo manual e atualizar todas as linhas. Reutilizar a representação N↔M existente, sem duplicar uma referência em várias linhas.

### Regras automáticas e apelidos
- Preservar o passe global de exatos e as proteções de dias fechados, vínculos manuais e não reutilização.
- `custo_dividido`: 2–3 saídas do mesmo fornecedor/dia somando um custo livre, comprado entre dia−2 e dia. Auto-vincular apenas correspondência não ambígua.
- `custo_soma`: 2–6 custos restantes, do fornecedor; sem fornecedor somente na própria data da linha. Uma combinação → automático; duas ou mais → sugestão com combinação pré-selecionada no diálogo. Nunca gerar insumo ou ajustar valor automaticamente.
- Apelidos: manter substring e adicionar correspondência de todas as palavras de 3+ letras, em qualquer ordem. Preservar normalização JS/SQL e prioridade do apelido mais longo; empate entre fornecedores não deve atribuir fornecedor automaticamente.
- Acrescentar “Lançar como insumo” às saídas: abre o formulário existente preenchido, mas exige confirmação para salvar. Reutilizar `categoria_padrao_id`, já presente e editável no cadastro: categoria padrão do fornecedor quando definida; Insumos como alternativa. Para “Lançar diferença como insumo”, usar Insumos explicitamente.
- Exigir fornecedor nos custos com forma diferente de Dinheiro, tanto ao salvar como ao iniciar orçamento. Não preencher dados antigos automaticamente nem exigir edição de custos bloqueados em dia fechado.

### Arquivos
- Novo: `src/components/fechamento/VincularSaidaDialog.tsx`.
- Ajustes: `PendenciaDialogs.tsx`, `PendenciaItem.tsx`, `CartaoDia.tsx`, `src/lib/fechamento/pendencias.ts`, `src/lib/conciliacao/servico.ts`, `src/components/financeiro/LancamentoSaidaDialog.tsx`, `src/components/services/ServiceDialog.tsx`.
- Regras compartilhadas: `supabase/functions/_shared/conciliacao/{regras,match,reprocessar}.ts`; manter os re-exports em `src/lib`.
- Migration: RPCs atômicas de vínculo/ajuste e reversão segura, sem nova coluna de categoria no fornecedor. SQL de correspondência por palavras apenas onde houver equivalente consumidor; `normalizar_texto` continua normalizando, não fazendo match.

## 2. Importação por e-mail
- Mostrar **3 últimas importações** no card de Configurações > Integrações.
- Botão “Histórico” abre diálogo com todas as importações, paginação no servidor, ordenação estável, detalhes/erros e filtros Todos / OK / Erro. Incluir rejeitados no filtro Erro, preservando o status original; processando aparece em Todos.
- Reutilizar `integracao_execucoes`; não modificar webhook, autenticação, importação ou deduplicação.
- Arquivos: `src/components/fechamento/EmailImportCard.tsx`; novo `EmailImportHistoricoDialog.tsx` e hook de consulta paginada.

## 3. Tela Extratos
- Adicionar `/financeiro/extratos`, acessível pelo menu Financeiro. Abas **Inter | Stone (vendas)**; período inicial mês atual em São Paulo, filtros de status e busca por descrição/valor. Filtros e página na URL; consulta paginada no servidor.
- Linhas com data/hora, descrição, valor, status e vínculos navegáveis para OS/pagamento/custo/lançamento. Sugestão é apresentação de uma linha pendente com `regra_quase`, não um novo status persistido.
- Totais de quantidade/valor por status para todo o resultado filtrado, não só a página; saldo diário Inter quando disponível, escolhendo a última linha pela ordem do extrato. Sem saldo estimado Stone.
- Reutilizar Lançar/Vincular/Ignorar. Ignorado → Reverter, limpando motivo e retornando a pendente; conciliado manual → Desvincular o grupo inteiro. Ambas as ações verificam todos os dias do grupo e reprocessam as datas atingidas. Dia fechado: somente leitura e aviso.
- Arquivos novos: `src/pages/financeiro/Extratos.tsx`, `src/hooks/financeiro/useExtratos.ts` e componentes de listagem/detalhe. Ajustar `src/App.tsx`, `src/components/AppSidebar.tsx` e reutilizar os diálogos de fechamento.
- Migration de leitura apenas se necessária para totais e resolução dos vínculos polimórficos; respeitar RLS. Todas as mutações SQL com WHERE e Supabase-js com filtros.

## Verificação e riscos
- Testar Marques 206,99 + 68,61 ↔ 275,60; RB 444 ↔ cinco custos incluindo um sem fornecedor na mesma data; combinação ambígua só sugerida; RB 398 requer lançamento manual de 250; despesas só de insumo; Audioparts 447,03 ↔ 452,03 só ajusta após confirmação; apelido por palavras. Preservar regressões de exatos, Pix, dias fechados e deduplicação.
- Testar RPCs reais em transações revertidas: concorrência, rollback integral, referência já usada, dia fechado em qualquer parte do grupo e ajuste por quantidade com histórico. Não criar pagamentos nem alterar casos reais para testar.
- Verificar em navegador com sessão autorizada, desktop e celular: seleção múltipla, sugestões, fechamento dos diálogos, histórico paginado, totais e reversões. Rodar testes existentes e verificar typecheck.
- **Riscos:** combinações crescem rapidamente; o teto de 20 candidatos pode omitir uma solução. Datas ±1 são permitidas na seleção manual, não na soma automática. Custos antigos sem fornecedor precisarão de preenchimento ao serem editados em dias abertos. Ajustar custo altera lucro histórico e exige confirmação. N↔M precisa evitar contagem duplicada e desfazer o grupo inteiro. Sem sessão de equipe, a conferência dos fluxos autenticados fica pendente.
