# Prestação de contas dos jogos

Financeiro e Logística do clube: adiantamentos, notas fiscais, despesas, pagamentos, devoluções e conciliação por jogo.

## Rodar

Precisa do Node.js 20 ou mais novo (https://nodejs.org, versão LTS).

**Jeito rápido, com dados fictícios:** dois cliques em `abrir-no-windows.bat` (Windows) ou, no Mac, `bash abrir-no-mac.command` no Terminal, dentro desta pasta. Na primeira vez ele baixa os componentes; depois o navegador abre sozinho. Para encerrar, feche a janela preta. Para recomeçar a demonstração, apague a pasta `dados-demo`.

Pelo terminal:

```bash
npm install
```
```bash
npm run build
```

Para conhecer, com dados fictícios (abre em http://localhost:3000):

```bash
npm run demo
```

Acessos da demonstração: `financeiro@demo.galo`, `logistica@demo.galo` e `admin@demo.galo`, senha `demo-galo`.

Para usar de verdade, com o banco vazio:

```bash
npm start
```

Na primeira vez, o terminal mostra o e-mail e a senha provisória do administrador. Ele cria os demais usuários na tela **Usuários**.

## Colocar no ar

- Configurações em `.env.example` (são variáveis de ambiente do servidor).
- Em produção, use um PostgreSQL 15+ com backup, informando `DATABASE_URL`. O esquema é criado sozinho na primeira partida. O usuário do banco precisa poder criar papéis (`CREATEROLE`).
- Sem `DATABASE_URL`, os dados ficam na pasta `dados/`. Faça backup dela e rode uma única instância.
- Sempre com HTTPS. Atrás de proxy, defina `ATRAS_DE_PROXY=1`.
- Há um `Dockerfile` pronto.

## Quem pode o quê

As regras estão em `db/` e são aplicadas pelo PostgreSQL (segurança por linha e por coluna). A tela **Permissões** altera a matriz e vale na hora. Status só muda pelas funções de fluxo do banco, nunca por gravação direta.

| Etapa | Quem | O que acontece |
|---|---|---|
| Adiantamento | Logística compõe, Financeiro aprova e libera | rascunho → solicitado → aprovado → liberado |
| Lançamento | Logística | notas, despesas e pagamentos |
| Envio | Logística | lançamentos travam |
| Conferência | Financeiro | confere ou rejeita cada nota; aprova ou devolve a prestação |
| Devolução | Logística registra, Financeiro confirma | saldo volta ao clube |
| Conciliação | Financeiro | exige saldo zero ou parecer escrito |
| Cartão de crédito | Logística lança, Financeiro confere | fora do saldo do adiantamento |

Saldo = adiantado liberado − despesas − devoluções confirmadas.

## Integrações

Três telas: **E-mails**, **Documentos** e **Cartão de crédito**. Sem configurar nada, o sistema funciona como antes, e as duas primeiras ficam vazias.

- **Somente leitura.** As permissões pedidas são `Mail.Read` (Outlook) e `drive.readonly` (Google Drive). O sistema não envia, apaga, move, renomeia, compartilha nem marca como lido.
- **Cada pessoa conecta a própria conta.** Os colegas só veem um e-mail ou documento depois que o dono da conta o confere.
- **Nada é lançado sozinho.** O sistema sugere categoria, jogo, fornecedor, valor e vínculos. O registro só nasce quando a pessoa salva o formulário.
- Compras no cartão não entram no saldo do adiantamento.

### 1. Chaves do servidor

```bash
npm run chave
```

Preencha `ENDERECO_PUBLICO` e as chaves no `.env` (modelo em `.env.example`) e inicie com:

```bash
node --env-file=.env server/index.js
```

### 2. E-mail (Outlook / Microsoft 365)

Quem administra o Microsoft 365 do clube precisa fazer ou autorizar:

1. No Microsoft Entra, abrir **App registrations > New registration**, só para contas da organização.
2. Endereço de retorno, tipo **Web**: `ENDERECO_PUBLICO/api/integracoes/microsoft/retorno`.
3. Em **API permissions**, Microsoft Graph, **Delegated**: `Mail.Read`, `User.Read`, `offline_access`. Nenhuma outra.
4. Criar um **client secret** e anotar a data de validade.
5. Preencher `MICROSOFT_LOCATARIO` (Tenant ID), `MICROSOFT_CLIENTE_ID` e `MICROSOFT_CLIENTE_SEGREDO`.

### 3. Google Drive

1. No Google Cloud, criar um projeto e ativar a **Google Drive API**.
2. Na tela de consentimento, usar **Internal** se o clube tiver Google Workspace. Em modo de teste externo, a autorização vence em 7 dias.
3. Criar um cliente OAuth do tipo **Web application**, com retorno `ENDERECO_PUBLICO/api/integracoes/google/retorno`.
4. Preencher `GOOGLE_CLIENTE_ID` e `GOOGLE_CLIENTE_SEGREDO`.

Depois, cada pessoa usa **Conectar e-mail** e **Conectar Google Drive** nas telas. A primeira busca percorre todo o histórico. Se a página for fechada no meio, a próxima busca continua do mesmo ponto.

### 4. Supabase (projeto NF)

O diagnóstico mostrou o NF vazio, com PostgreSQL 17. O plano está em `supabase/PLANO.md`.

Dois cliques em `usar-com-supabase-windows.bat` (no Mac, `bash usar-com-supabase-mac.command`). O assistente pede o endereço **Session pooler** (Supabase > projeto NF > **Connect**) e a senha do banco, testa a conexão e só cria as tabelas depois que você digitar SIM. Nas próximas vezes, o mesmo arquivo abre o sistema direto.

A senha fica no `.env` desta pasta. Não envie esse arquivo a ninguém. Para instalar em um servidor, use as mesmas variáveis do `.env.example`.

### 5. Busca automática

Escolha uma opção. Sem nenhuma delas, a busca é só pelo botão **Sincronizar agora**.

- **Pelo servidor:** `SINCRONIZAR_A_CADA=15`. Funciona enquanto o servidor estiver ligado.
- **Pelo Supabase, sem depender do servidor:** gravar os segredos da função em **Edge Functions > Secrets** (`ENDERECO_PUBLICO`, `CHAVE_INTEGRACOES`, `CHAVE_AGENDAMENTO`, `DB_ESQUEMA` e os da Microsoft e do Google, com os mesmos valores do servidor), publicar a função e rodar `supabase/agendamento.sql`.

```bash
npx supabase functions deploy sincronizar --project-ref ID_DO_PROJETO_NF
```

## Pastas

- `web/` interface (React e GSAP). `Abertura.jsx` é a janela de avião guiada pela rolagem; `Janela.jsx`, as folhas que abrem entre telas; `Acesso.jsx`, a escolha da área e o login.
- `server/` servidor, sessões e ações. `shared/` cálculos e regras comuns. `db/` esquema e permissões.
- `marca-original/` escudo e foto como recebidos. `scripts/preparar-imagens.py` gera as versões da web.
- `server/integracoes/` conexão com Outlook e Drive e o motor de busca; `shared/leitura.js`, a leitura de e-mails e documentos; `supabase/` plano, diagnóstico, função agendada (`npm run funcao` a gera de novo).
- `npm test` roda os testes; `npm run previa` gera a prévia em um arquivo só.
