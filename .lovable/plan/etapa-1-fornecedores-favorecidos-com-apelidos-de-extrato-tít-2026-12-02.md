# Etapa 1 — Fornecedores/Favorecidos com apelidos de extrato + título vinculado na saída

## Situação confirmada
- 21 fornecedores; 16 com `identificacao_extrato` preenchido, sem duplicados entre si.
- RLS de `fornecedores`: política única "Staff manage" (ALL, `is_staff(auth.uid())`) — será replicada.
- Extensão `unaccent` não está instalada → `normalizar_texto` usará `translate()` com mapa fixo de acentos (imutável e idêntico ao JS).
- `LancamentoSaidaDialog` insere em 4 caminhos: simples, faturado, recorrente (cria `financeiro_recorrencias` + linhas expandidas) e parcelado; `EditRecorrenciaDialog` também insere linhas novas ao estender recorrências.
- O diálogo ainda usa `format(new Date())` para datas padrão → passa a usar `todaySP()`.

## 1. Banco (uma migration)
- `public.normalizar_texto(text) returns text IMMUTABLE`: lower → remove acentos (translate) → troca tudo que não for `[a-z0-9 ]` por espaço → colapsa espaços → trim.
- Tabela `fornecedor_apelidos` (id, fornecedor_id FK cascade, apelido, apelido_normalizado, created_at), UNIQUE em `apelido_normalizado`, índice em `fornecedor_id`, trigger BEFORE INSERT/UPDATE preenchendo `apelido_normalizado`. GRANT authenticated/service_role, RLS + política staff igual às demais.
- Migração de dados: cada `identificacao_extrato` não vazio vira um apelido (`ON CONFLICT DO NOTHING`). Coluna antiga mantida.
- `fornecedores`: `tipo text not null default 'fornecedor'` (validação via trigger: fornecedor/pessoa/servico_conta), `categoria_padrao_id` FK `financeiro_categorias` null, `origem_padrao_id` FK `financeiro_origens` null, `ativo boolean not null default true`.
- `financeiro_lancamentos.fornecedor_id` e `financeiro_recorrencias.fornecedor_id`: FK `fornecedores` null, on delete set null, com índices.

## 2. Tela "Fornecedores e Favorecidos" (rota `/fornecedores` mantida)
- Renomear título da página e item do menu.
- Formulário: Tipo (Fornecedor / Pessoa / Serviço-Conta), Categoria padrão e Origem padrão (opcionais, origens de saída), Ativo, e "Como aparece no extrato" em chips (Enter adiciona, X remove; duplicado na própria lista é ignorado). Campo antigo "Identificação no Extrato" sai do formulário.
- Ao salvar: checa apelidos normalizados contra outros fornecedores; se houver conflito, erro "O apelido X já pertence a Y" e não salva. Depois sincroniza apelidos (remove os retirados, insere os novos).
- Aviso não-bloqueante de nome parecido (normalizado igual ou contido / similaridade alta) com fornecedor existente.
- Listagem: chips pequenos dos apelidos abaixo do nome, badge de tipo, filtro por tipo, inativos esmaecidos.
- Aceita abrir o formulário com nome pré-preenchido (via `?novo=<nome>` ou componente de diálogo reutilizável chamado pela saída).

## 3. Lançamento de saída
- Título vira combobox pesquisável (fornecedores ativos; busca por nome e apelido normalizados). Ao escolher: `descricao = nome`, `fornecedor_id`, e categoria/origem padrão preenchidas (editáveis).
- Checkbox "Inserir manualmente": texto livre, `fornecedor_id = null`. Após salvar manual, toast com ação "Cadastrar como fornecedor/favorecido" abrindo o cadastro com o nome.
- `buildBase()` e o update de edição passam a gravar `fornecedor_id`; `saveRecorrente` grava em `financeiro_recorrencias`; `EditRecorrenciaDialog` herda `fornecedor_id` da recorrência nas linhas que gera.
- Edição de lançamento sem `fornecedor_id`: abre com "Inserir manualmente" marcado e o texto atual.
- `TabLancamentos`: novo filtro por fornecedor (incluído em "limpar filtros").

## 4. Utilitário de conciliação
- `src/lib/fornecedores/match.ts`: `normalizarTexto()` (mesma regra SQL) e `encontrarFornecedorPorTextoExtrato(texto, apelidos)` — retorna o fornecedor do apelido normalizado mais longo contido no texto normalizado (comparação por palavras inteiras para evitar falsos positivos), ou null.
- `src/test/fornecedoresMatch.test.ts`: acentos/maiúsculas/símbolos, espaços colapsados, "Infpay* Vinicius Henri", preferência pelo mais longo, sem match.
- Duplicidade de apelido e similaridade de nome também testadas como funções puras.

## Detalhes técnicos
- Hooks novos em `useFinanceiroData`/`src/hooks`: `useFornecedores` (com apelidos, cache longo) invalidado ao salvar.
- AGENTS.md: regra "normalização de texto de extrato: SQL `normalizar_texto` e `normalizarTexto` JS devem permanecer idênticas".
- Fora do escopo: tela de conciliação/upload, alterar lançamentos existentes, apagar `identificacao_extrato`.

## Pergunta em aberto
- Se algum `identificacao_extrato` atual tiver vários nomes separados por vírgula/";", devo dividir em apelidos separados? (Padrão do plano: dividir por `,` e `;`.)
