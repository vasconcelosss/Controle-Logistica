// Assistente de ligação com o Supabase. A senha é digitada aqui, neste computador, e gravada só no .env.
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { caPadrao } from '../server/banco.js';
const RAIZ = fileURLToPath(new URL('..', import.meta.url)), ENV = process.env.ARQUIVO_ENV || join(RAIZ, '.env'), PROJETO = 'cyruvpyunmgklitaccgs', ESQUEMA = 'prestacao';

export function lerEndereco(t) {
  const m = /^(?:psql\s+)?["']?postgres(?:ql)?:\/\/([^:@/]+)(?::(.*))?@([^@:/]+)(?::(\d+))?\/([\w-]+)/.exec(t.trim());
  if (!m) return { erro: 'Isso não parece o endereço do banco. Ele começa com postgresql://' };
  const [, usuario, senha, host, porta = '5432', banco] = m;
  if (porta === '6543') return { erro: 'Este é o endereço "Transaction pooler". Copie o da opção "Session pooler", que termina em :5432/postgres.' };
  if (/^db\..*\.supabase\.co$/.test(host)) return { erro: 'Este é o endereço "Direct connection", que não funciona em muitas redes. Copie o da opção "Session pooler".' };
  if (/supabase\.com$/.test(host) && usuario !== `postgres.${PROJETO}`) return { erro: 'Este endereço é de outro projeto do Supabase, não do NF. Abra o projeto NF e copie de lá.' };
  return { usuario, host, porta, banco, senha: senha && !/^\[.*\]$/.test(senha) ? decodeURIComponent(senha.replace(/%(?![0-9a-f]{2})/gi, '%25')) : null };
}
export const montarUrl = (e, senha) => `postgresql://${e.usuario}:${encodeURIComponent(senha)}@${e.host}:${e.porta}/${e.banco}`;

function perguntador() {
  const linhas = [], espera = []; let fim = false;
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY }), escrever = rl._writeToOutput?.bind(rl); let oculto = false;
  if (escrever) rl._writeToOutput = t => { if (!oculto || /[\r\n]/.test(t)) escrever(oculto ? t.replace(/[^\r\n]/g, '') : t); };
  rl.on('line', l => { const f = espera.shift(); if (f) f(l); else linhas.push(l); }); rl.on('close', () => { fim = true; for (const f of espera) f(null); });
  return { async pedir(texto, senha) { process.stdout.write(texto); oculto = !!senha; const r = linhas.length ? linhas.shift() : fim ? null : await new Promise(f => espera.push(f)); oculto = false; if (r === null) { console.log('\nCancelado. Nada foi criado.'); process.exit(1); } return r.trim(); }, fechar: () => rl.close() };
}

async function conferir(url) {
  const { default: pg } = await import('pg'), ca = await caPadrao(url), c = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15e3, ...(ca ? { ssl: { ca } } : {}) });
  await c.connect();
  try {
    await c.query('begin transaction read only');
    const { rows: [r] } = await c.query("select current_setting('server_version') as versao, current_setting('server_version_num')::int as num, (select count(*)::int from pg_tables where schemaname not in ('pg_catalog','information_schema','auth','storage','realtime','vault','extensions','graphql','net','cron','pgbouncer','supabase_migrations','supabase_functions') and schemaname <> $1) as outras, (select count(*)::int from pg_tables where schemaname = $1) as nossas, to_regclass($2) is not null as registrada", [ESQUEMA, `${ESQUEMA}.migracoes`]);
    await c.query('rollback'); return r;
  } finally { await c.end(); }
}
function explicar(e) {
  const t = `${e.code || ''} ${e.message}`;
  if (/28P01|password authentication|Wrong password/i.test(t)) return 'Senha incorreta. É a senha do banco, não a do seu login no Supabase. Dá para criar outra em Database > Settings > Reset database password.';
  if (/ENOTFOUND|ETIMEDOUT|ECONNREFUSED|timeout|ENETUNREACH|EHOSTUNREACH/i.test(t)) return 'Não foi possível chegar ao Supabase. A rede do clube pode bloquear a porta 5432: tente em outra rede ou fale com o TI.';
  if (/certificate|self.signed|SELF_SIGNED/i.test(t)) return 'O certificado do banco não foi reconhecido, por isso a conexão foi interrompida.';
  if (/Tenant or user not found|ENOIDENTIFIER/i.test(t)) return 'O Supabase não reconheceu o endereço. Copie de novo a opção "Session pooler" do projeto NF.';
  return `Falha na conexão: ${e.message}`;
}

async function principal() {
  const atual = await readFile(ENV, 'utf8').catch(() => '');
  if (!/^DATABASE_URL="?\S/m.test(atual)) {
    const p = perguntador();
    console.log('\n  LIGAR O SISTEMA AO SUPABASE (projeto NF)\n\n  No Supabase, abra o projeto NF, clique em "Connect" (no alto da página)\n  e copie o endereço da opção "Session pooler".\n');
    let end, senha, r;
    for (;;) {
      end = lerEndereco(await p.pedir('  Cole o endereço e aperte Enter:\n  > ')); if (end.erro) { console.log(`\n  ${end.erro}\n`); continue; }
      senha = end.senha || await p.pedir('\n  Senha do banco (não aparece enquanto você digita):\n  > ', true); console.log('\n  Testando a conexão...');
      try { r = await conferir(montarUrl(end, senha)); break; } catch (e) { console.log(`\n  ${explicar(e)}\n`); }
    }
    if (r.num < 150000) { console.log(`\n  Este banco usa PostgreSQL ${r.versao}. O sistema precisa da versão 15 ou mais nova.`); process.exit(1); }
    if (r.nossas && !r.registrada) { console.log(`\n  Já existe uma área "${ESQUEMA}" com ${r.nossas} tabelas que não são deste sistema. Nada foi alterado.`); process.exit(1); }
    console.log(`\n  Conectado. PostgreSQL ${r.versao}, ${r.outras ? `${r.outras} tabelas de outros usos, que não serão tocadas` : 'sem nenhuma tabela sua'}.`);
    if (r.nossas) console.log(`  O sistema já está instalado neste banco. Os dados serão mantidos.\n`);
    else {
      console.log(`\n  O próximo passo cria no NF a área "${ESQUEMA}", com 23 tabelas novas, e o papel app_usuario.\n  Nada do que já existe é alterado ou apagado.\n`);
      if ((await p.pedir('  Digite SIM para criar, ou outra coisa para sair:\n  > ')).toUpperCase() !== 'SIM') { console.log('\n  Tudo bem. Nada foi criado.'); process.exit(1); }
    }
    let admin = ''; if (!r.nossas) for (;;) { admin = await p.pedir('\n  E-mail de quem será o administrador do sistema:\n  > '); if (/^\S+@\S+\.\S+$/.test(admin)) break; console.log('  Digite um e-mail completo.'); }
    p.fechar();
    const v = { DATABASE_URL: montarUrl(end, senha), DB_ESQUEMA: ESQUEMA, HOST: 'localhost', PORT: '3000', ADMIN_EMAIL: admin, ENDERECO_PUBLICO: 'http://localhost:3000', CHAVE_INTEGRACOES: randomBytes(32).toString('base64') };
    let novo = atual; for (const [k, x] of Object.entries(v)) { const l = `${k}="${x}"`, re = new RegExp(`^${k}=.*$`, 'm'), m = re.exec(novo); if (!m) novo += `${novo && !novo.endsWith('\n') ? '\n' : ''}${l}\n`; else if (/^\w+=\s*$/.test(m[0]) || k === 'DATABASE_URL' || k === 'DB_ESQUEMA') novo = novo.replace(re, () => l); }
    await writeFile(ENV, novo, { mode: 0o600 });
    console.log('\n  Configuração gravada no arquivo .env desta pasta. Ele contém a senha do banco: não envie para ninguém.');
    if (admin) console.log('  A senha provisória do administrador aparece logo abaixo, UMA única vez. Anote.');
  }
  if (process.env.SO_CONFIGURAR) return;
  spawn(process.execPath, [`--env-file=${ENV}`, join(RAIZ, 'server/index.js'), '--abrir'], { stdio: 'inherit' }).on('exit', c => process.exit(c ?? 0));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await principal();
