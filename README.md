# Prestação de contas dos jogos

Sistema do Financeiro e da Logística para acompanhar adiantamentos, notas fiscais, despesas, pagamentos, cartão de crédito, devoluções e conciliação de cada jogo.

## Ver funcionando

Instale o [Node.js](https://nodejs.org) (versão LTS). Depois:

- **Windows:** dois cliques em `abrir-no-windows.bat`.
- **Mac:** no Terminal, dentro desta pasta, `bash abrir-no-mac.command`.

Abre uma demonstração com dados fictícios. O acesso é `logistica@demo.galo` ou `financeiro@demo.galo`, senha `demo-galo`.

## Desenvolver

```bash
npm ci
```
```bash
npm test
```
```bash
npm run build
```
```bash
npm run demo
```

A pasta `dist/` faz parte do repositório. Rode `npm run build` antes do commit quando mudar a interface.

## Instalar, integrar e colocar no ar

Está tudo em [LEIA-ME.md](LEIA-ME.md): banco de dados, permissões, Outlook, Google Drive e Supabase.

## Cuidados

- O arquivo `.env` guarda senhas e nunca vai para o Git. O modelo é `.env.example`.
- Não coloque planilhas, notas ou e-mails reais neste repositório.
- O escudo e a foto da Arena são de uso do clube. Mantenha o repositório privado.
