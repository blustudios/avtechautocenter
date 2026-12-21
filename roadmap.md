# Etapa 1 — Fornecedores e Favorecidos
- [x] Banco: apelidos, padrões, vínculos e migração dos dados antigos.
- [x] Cadastro e listagem com apelidos, tipos e aviso de duplicidade.
- [x] Saídas e recorrências com fornecedor; filtro de lançamentos.
- [x] Utilitário de reconhecimento e testes.
- [x] Verificação por testes (24 passaram), migração e checagem da aplicação.
- [ ] Verificação das telas com login — bloqueada por sessão indisponível no Supabase externo.

# Etapa 2 — Fechamento do dia
- [x] Banco: pasta de extratos, linhas, vínculos, feriados 2026–2027, fechamentos e visões para a IA.
- [x] Leitura dos CSVs Inter/Stone, regras a–h e testes (16).
- [x] Tela /fechamento: upload, calendário, resumo, pendências (Lançar, Vincular, Ignorar, Salvar apelido), fechar/reabrir, contagem do caixa.
- [x] Aviso de dia fechado nos formulários de lançamento, pagamento e serviço.
- [ ] Teste da tela com login e extratos reais — depende de uma sessão logada.

# Correção — prioridade global da conciliação
- [x] Priorizar matches exatos de custos, lançamentos e pagamentos em todo o intervalo; limitar somas de custos a linha−2 até linha.
- [x] Testar regressões (113 testes passaram) e implantar regras compartilhadas em inter-extrato e extrato-email.
- [x] Reprocessar 01–02/12/2026 pela rotina aplicar_conciliacao: −500@01/12 pendente; −350@02/12 vinculado ao custo de 350 da OS 2612C02, confirmado no banco.

# Correção — pg_safeupdate
- [x] Substituir as quatro limpezas sem WHERE nas três funções, mantendo o restante idêntico.
- [x] Auditar outras funções e operações Supabase-js; registrar regra e testar (118 testes passaram).
  - Regra: todas as exclusões e alterações precisam de filtro, inclusive limpezas temporárias.
  - Código lido: 76 operações em Fechamento/pendências, Serviços/atribuição de cliente, relatórios de custo/pagamento, Caixa, lançamentos/baixas/recorrências, Clientes/veículos, Estoque, configurações financeiras/formas de custo/maquininhas/marcas/modelos e importações Inter/e-mail; todas já têm filtro.
  - Funções lidas: importar_extrato_linhas, desfazer_conciliacao_refs e excluir_servico corrigidas; aplicar_conciliacao, marcar_parcela_paga, recalc_valor_medio_pneu e salvar_fornecedor_com_apelidos já conformes. Comparação confirmou restante idêntico.
- [ ] Confirmar gravação na sincronização Inter — chamada tentada, bloqueada por 401 sem sessão autorizada na prévia do Supabase externo; requer executar Sincronizar com login na aplicação.

# Três entregas — Saídas, e-mail e Extratos
- [x] RPCs atômicas de vínculo/ajuste/reversão, ignorar seguro e consulta paginada de extratos.
- [x] Regras de custo dividido/soma, apelidos por palavras e testes dos casos de dezembro.
- [x] Vincular saídas múltiplas, insumos/diferenças e fornecedor obrigatório nos custos.
- [x] E-mail: três importações e histórico paginado com filtros.
- [x] Tela Extratos com filtros, totais, vínculos e ações seguras.
- [x] 149 testes Vitest; SQL real em PostgreSQL isolado com rollback, RLS e concorrência; checagem de tipos sem erros; navegador desktop/celular com respostas fictícias.
- [ ] Conferir gravação e telas com sessão real da equipe — Supabase externo não permite gerar sessão neste ambiente. Testes locais não reproduzem os triggers completos e pg_safeupdate de produção.
