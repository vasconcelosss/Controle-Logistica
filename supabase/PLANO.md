# Plano de alterações no banco do projeto NF

Nada deste plano foi aplicado. O diagnóstico mostrou o NF vazio (sem tabelas, funções ou gatilhos) e com PostgreSQL 17. As tabelas só são criadas quando você digitar SIM no assistente `usar-com-supabase`.

## Proposta

Criar um **esquema separado** chamado `prestacao` dentro do projeto NF. Um esquema é uma divisão lógica do mesmo banco: não é outro projeto nem outro banco.

| | O que acontece |
|---|---|
| Tabelas que já existem no NF | Continuam como estão. Nenhuma é alterada, renomeada, apagada ou preenchida |
| Tabelas novas | 23, todas dentro de `prestacao` |
| Papel novo no banco | `app_usuario`, sem login, usado para aplicar as permissões |
| Acesso pela API pública do Supabase | Nenhum: o esquema não é exposto |
| Para desfazer | As tabelas novas ficam isoladas e podem ser removidas sem afetar o resto |

## Tabelas novas

| Assunto | Tabelas |
|---|---|
| Acesso | `usuarios`, `perfis`, `permissoes`, `perfil_permissoes`, `sessoes` |
| Jogos e adiantamentos | `operacoes`, `adiantamentos`, `adiantamento_itens` |
| Notas e despesas | `notas`, `anexos`, `despesas` (os itens de cada nota são as despesas ligadas a ela) |
| Pagamentos e devoluções | `pagamentos`, `devolucoes` |
| Conciliação e histórico | situação e parecer em `operacoes`, `historico` |
| Cartão de crédito | `cartao_lancamentos` (só os 4 últimos dígitos do cartão) |
| E-mail e Drive | `contas_conectadas`, `oauth_estados`, `sincronizacoes`, `emails`, `email_anexos`, `documentos`, `vinculos` |
| Controle | `migracoes` |
