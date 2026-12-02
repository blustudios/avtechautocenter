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
