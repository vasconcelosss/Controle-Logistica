import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, access } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirBanco, semearExemplo } from './banco.js';
import { ACOES, lerTudo, traduzirErro, Erro } from './acoes.js';
import { gerarHash, conferirSenha, novoToken, resumo, senhaTemporaria, criarTrava } from './seguranca.js';
import { configurar, criarIntegracoes } from './integracoes/index.js';
import { abrirItem, listar } from './integracoes/consultas.js';
import { semearCentral } from './integracoes/demonstracao.js';
import { gerarExemplo, USUARIOS_DEMO, SENHA_DEMO } from '../shared/exemplo.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url)), DIST = join(RAIZ, 'dist');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const HORAS = 12;

export async function criarServidor({ demo = false, url, pasta, admin = {}, proxy = false, esquema, ca, integracoes = { provedores: {} }, avisar = console.log } = {}) {
  const db = await abrirBanco({ url, pasta, esquema, ca }), integ = criarIntegracoes(db, { demo, ...integracoes });
  if (!(await db.consulta('select 1 from usuarios limit 1')).rows.length) {
    if (demo) {
      const senha_hash = await gerarHash(SENHA_DEMO);
      await semearExemplo(db, gerarExemplo(new Date().toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' })), USUARIOS_DEMO.map(u => ({ ...u, senha_hash })));
      await semearCentral(db);
    } else {
      const senha = admin.senha || senhaTemporaria(), email = (admin.email || 'admin@galo.local').toLowerCase();
      await db.consulta("insert into usuarios (nome, email, perfil_id, senha_hash, trocar_senha) values ('Administrador', $1, 'admin', $2, true)", [email, await gerarHash(senha)]);
      avisar(`\n  Primeiro acesso\n  e-mail: ${email}\n  senha:  ${admin.senha ? '(a definida em ADMIN_SENHA)' : senha}\n  A senha precisa ser trocada na primeira entrada.\n`);
    }
  }
  const travaConta = criarTrava(8), travaIp = criarTrava(40);

  const corpo = async (req, max) => { const p = []; let n = 0; for await (const c of req) { if ((n += c.length) > max) throw new Erro(413, 'Arquivo muito grande. O limite é 8 MB.'); p.push(c); } return Buffer.concat(p); };
  const seguro = req => !!req.socket.encrypted || (proxy && req.headers['x-forwarded-proto'] === 'https');
  const ip = req => (proxy && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress;
  const lerToken = req => /(?:^|;\s*)sessao=([\w-]{20,})/.exec(req.headers.cookie || '')?.[1];
  const cookie = (req, t, s) => `sessao=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${s}${seguro(req) ? '; Secure' : ''}`;

  async function sessao(req) {
    const t = lerToken(req); if (!t) throw new Erro(401, 'Entre para continuar.');
    const { rows } = await db.consulta('select u.id, u.trocar_senha from sessoes s join usuarios u on u.id = s.usuario_id where s.token_hash = $1 and s.expira_em > now() and u.ativo', [resumo(t)]);
    if (!rows.length) throw new Erro(401, 'Sua sessão terminou. Entre novamente.');
    return rows[0];
  }

  async function api(req, res, rota, busca) {
    const json = (c, d, h) => { res.writeHead(c, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h }); res.end(JSON.stringify(d)); };
    if (req.method !== 'GET') { // só a própria página pode gravar
      const o = req.headers.origin; if (o && new URL(o).host !== req.headers.host) throw new Erro(403, 'Origem não autorizada.');
      if (req.headers['x-galo'] !== '1') throw new Erro(403, 'Origem não autorizada.');
    }
    const dados = async () => { try { const d = JSON.parse(await corpo(req, 2e6) || '{}'); if (!d || typeof d !== 'object') throw 0; return d; } catch (e) { if (e instanceof Erro) throw e; throw new Erro(400, 'Pedido inválido.'); } };
    const chave = `${req.method} ${rota}`;
    if (chave === 'GET info') return json(200, { demo });
    if (chave === 'POST login') {
      const { email = '', senha = '', ambiente } = await dados(), conta = String(email).trim().toLowerCase(), origem = ip(req);
      if (travaConta.presa(conta) || travaIp.presa(origem)) throw new Erro(429, 'Muitas tentativas. Aguarde 15 minutos e tente de novo.');
      const u = (await db.consulta('select id, nome, senha_hash, perfil_id from usuarios where email = $1 and ativo', [conta])).rows[0];
      if (!await conferirSenha(String(senha).slice(0, 200), u?.senha_hash)) { travaConta.falha(conta); travaIp.falha(origem); throw new Erro(401, 'E-mail ou senha incorretos.'); }
      const pode = ['financeiro', 'logistica'].includes(ambiente) && (await db.consulta('select 1 from perfil_permissoes where perfil_id = $1 and permissao_id = $2', [u.perfil_id, `ambiente.${ambiente}`])).rows.length;
      if (!pode) throw new Erro(403, `Seu usuário não tem acesso ${ambiente === 'logistica' ? 'à Logística' : 'ao Financeiro'}. Use a outra área.`);
      travaConta.limpa(conta);
      const t = novoToken();
      await db.consulta('delete from sessoes where expira_em < now()');
      await db.consulta(`insert into sessoes values ($1, $2, now() + interval '${HORAS} hours')`, [resumo(t), u.id]);
      await db.consulta('update usuarios set ultimo_acesso = now() where id = $1', [u.id]);
      return json(200, { ok: true }, { 'set-cookie': cookie(req, t, HORAS * 3600) });
    }
    if (chave === 'POST sair') { const t = lerToken(req); if (t) await db.consulta('delete from sessoes where token_hash = $1', [resumo(t)]); return json(200, { ok: true }, { 'set-cookie': cookie(req, '', 0) }); }
    const itg = /^integracoes\/([a-z]+)\/(conectar|retorno|desconectar|sincronizar)$/.exec(rota);
    if (itg?.[2] === 'retorno' && req.method === 'GET') { // volta da Microsoft ou do Google
      const nav = /(?:^|;\s*)conexao=([\w-]{20,})/.exec(req.headers.cookie || '')?.[1], pagina = itg[1] === 'google' ? 'documentos' : 'emails';
      const fim = await integ.retorno(itg[1], busca, nav).then(() => 'conectado', e => { if (!['negado', 'recusado'].includes(e.message)) console.error('conexão', itg[1], e.message); return e.message === 'negado' ? 'negado' : 'falhou'; });
      res.writeHead(303, { location: `/#/${pagina}/${fim}`, 'cache-control': 'no-store', 'set-cookie': `conexao=; HttpOnly; SameSite=Lax; Path=/api/integracoes; Max-Age=0${seguro(req) ? '; Secure' : ''}` }); return res.end();
    }
    const u = await sessao(req);
    if (chave === 'POST senha') {
      const { atual = '', nova = '' } = await dados();
      if (String(nova).length < 10 || String(nova).length > 200) throw new Erro(400, 'A nova senha precisa ter ao menos 10 caracteres.');
      if (nova === atual) throw new Erro(400, 'Escolha uma senha diferente da atual.');
      if (travaConta.presa(`s${u.id}`)) throw new Erro(429, 'Muitas tentativas. Aguarde 15 minutos.');
      const h = (await db.consulta('select senha_hash from usuarios where id = $1', [u.id])).rows[0].senha_hash;
      if (!await conferirSenha(String(atual).slice(0, 200), h)) { travaConta.falha(`s${u.id}`); throw new Erro(400, 'A senha atual não confere.'); }
      await db.consulta('update usuarios set senha_hash = $1, trocar_senha = false where id = $2', [await gerarHash(nova), u.id]);
      await db.consulta('delete from sessoes where usuario_id = $1 and token_hash <> $2', [u.id, resumo(lerToken(req))]);
      return json(200, { ok: true });
    }
    if (chave === 'GET dados') return json(200, u.trocar_senha ? { eu: { id: u.id, trocar_senha: true } } : { ...await db.comoUsuario(u.id, q => lerTudo(q, u.id)), integracoes: { ...integ.estado(), demo: demo && !Object.values(integ.estado()).some(Boolean) } });
    if (u.trocar_senha) throw new Erro(403, 'Troque sua senha antes de continuar.');
    const anexo = /^anexos\/(\d+)$/.exec(rota)?.[1];
    if (anexo && req.method === 'POST') {
      const conteudo = await corpo(req, 8 * 1024 * 1024), tipo = identificar(conteudo);
      if (!tipo) throw new Erro(400, 'Envie um arquivo PDF, PNG, JPG ou WebP.');
      const nome = (busca.get('nome') || 'nota').replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 120) || 'nota';
      await db.comoUsuario(u.id, async q => { await q('delete from anexos where nota_id = $1', [anexo]); await q('insert into anexos (nota_id, nome, tipo, tamanho, conteudo) values ($1, $2, $3, $4, $5)', [anexo, nome, tipo, conteudo.length, conteudo]); });
      return json(200, { ok: true });
    }
    if (anexo && req.method === 'GET') {
      const a = (await db.comoUsuario(u.id, q => q('select nome, tipo, conteudo from anexos where nota_id = $1', [anexo]))).rows[0];
      if (!a) throw new Erro(404, 'Anexo não encontrado.');
      res.writeHead(200, { 'content-type': a.tipo, 'cache-control': 'private, no-store', 'content-security-policy': "default-src 'self' 'unsafe-inline'; frame-ancestors 'self'", 'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.nome)}` });
      return res.end(Buffer.from(a.conteudo));
    }
    if (itg && req.method === 'POST') {
      if (!(await db.comoUsuario(u.id, q => q("select tem('integracoes.conectar') as ok"))).rows[0].ok) throw new Erro(403, 'Seu perfil não pode conectar contas.');
      if (itg[2] === 'conectar') { const { url, navegador } = await integ.conectar(itg[1], u.id); return json(200, { url }, { 'set-cookie': `conexao=${navegador}; HttpOnly; SameSite=Lax; Path=/api/integracoes; Max-Age=600${seguro(req) ? '; Secure' : ''}` }); }
      return json(200, (await integ[itg[2]](itg[1], u.id)) || { ok: true });
    }
    const central = req.method === 'GET' && /^(emails|documentos)(?:\/(\d+)(?:\/(original|arquivo|anexos)(?:\/(\d+))?)?)?$/.exec(rota);
    if (central) {
      const [, tipo, id, parte, sub] = central;
      if (!id) return json(200, await db.comoUsuario(u.id, q => listar(q, tipo, Object.fromEntries([...busca].map(([k, v]) => [k, v.slice(0, 200)])))));
      if (!parte) { const x = await db.comoUsuario(u.id, q => abrirItem(q, tipo, id)); if (!x) throw new Erro(404, 'Item não encontrado.'); return json(200, x); }
      if (tipo === 'emails' && parte === 'original') { const t = await integ.original(u.id, id); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'; sandbox allow-popups" }); return res.end(t); }
      const a = tipo === 'emails' && parte === 'anexos' && sub ? await integ.anexo(u.id, id, sub) : tipo === 'documentos' && parte === 'arquivo' ? await integ.arquivo(u.id, id) : null; if (!a) throw new Erro(404, 'Endereço não encontrado.');
      // só PDF e imagem abrem na tela; o resto é baixado
      const mime = identificar(a.conteudo); res.writeHead(200, { 'content-type': mime || 'application/octet-stream', 'cache-control': 'private, no-store', 'content-security-policy': "default-src 'self' 'unsafe-inline'; frame-ancestors 'self'", 'content-disposition': `${mime ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.nome)}` }); return res.end(a.conteudo);
    }
    const nome = /^acoes\/([a-z.]+)$/.exec(rota)?.[1];
    if (nome && req.method === 'POST' && Object.hasOwn(ACOES, nome)) { const p = await dados(); return json(200, (await db.comoUsuario(u.id, q => ACOES[nome](q, p))) || { ok: true }); }
    throw new Erro(404, 'Endereço não encontrado.');
  }

  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'same-origin'); res.setHeader('x-frame-options', 'SAMEORIGIN');
    res.setHeader('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'");
    if (seguro(req)) res.setHeader('strict-transport-security', 'max-age=31536000');
    try {
      if (url.pathname.startsWith('/api/')) return await api(req, res, url.pathname.slice(5), url.searchParams);
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new Erro(405, 'Método não aceito.');
      let arq = normalize(join(DIST, decodeURIComponent(url.pathname))); if (!arq.startsWith(DIST + sep) || !extname(arq)) arq = join(DIST, 'index.html');
      const c = await readFile(arq).catch(() => null); if (!c) throw new Erro(404, 'Não encontrado. Rode "npm run build" antes de iniciar.');
      res.writeHead(200, { 'content-type': TIPOS[extname(arq)] || 'application/octet-stream', 'cache-control': arq.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache' }); res.end(c);
    } catch (e) {
      const t = traduzirErro(e) || (e instanceof URIError ? [400, 'Endereço inválido.'] : null); if (!t) console.error(e);
      const [c, erro] = t || [500, 'Algo falhou no servidor. Tente de novo.'];
      if (!res.headersSent) res.writeHead(c, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify({ erro }));
    }
  });
  return { servidor, db, integ };
}

/** O tipo vem dos primeiros bytes, não do que o navegador declarou. */
function identificar(b) {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return 'image/jpeg';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const demo = process.env.MODO_DEMO === '1' || process.argv.includes('--demo'), host = process.env.HOST || (demo ? 'localhost' : undefined); // as senhas da demonstração são públicas: só atende este computador
  let porta = Number(process.env.PORT || 3000);
  await access(join(DIST, 'index.html')).catch(() => console.warn('Aviso: rode "npm run build" para gerar a interface.'));
  const ca = process.env.DATABASE_CA && await readFile(process.env.DATABASE_CA, 'utf8');
  const { servidor, integ } = await criarServidor({ demo, url: demo ? undefined : process.env.DATABASE_URL, esquema: process.env.DB_ESQUEMA, ca, integracoes: demo ? undefined : configurar(process.env), pasta: process.env.PASTA_DADOS || join(RAIZ, demo ? 'dados-demo' : 'dados'), admin: { email: process.env.ADMIN_EMAIL, senha: process.env.ADMIN_SENHA }, proxy: process.env.ATRAS_DE_PROXY === '1' });
  const limite = porta + 10;
  servidor.on('error', e => {
    if (e.code === 'EADDRINUSE' && demo && porta < limite) return servidor.listen(++porta, host);
    console.error(e.code === 'EADDRINUSE' ? `A porta ${porta} já está em uso. Defina outra em PORT.` : e); process.exit(1);
  });
  servidor.on('listening', () => {
    const endereco = `http://localhost:${porta}`;
    console.log(`Prestação de contas em ${endereco}${demo ? '  (demonstração, dados fictícios)' : ''}`);
    if (integ.agendar()) console.log(`E-mail e Drive: sincronização automática a cada ${process.env.SINCRONIZAR_A_CADA} min, enquanto este servidor estiver no ar.`);
    if (process.argv.includes('--abrir')) abrirNavegador(endereco);
  });
  servidor.listen(porta, host);
}

function abrirNavegador(endereco) {
  const [c, a] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', endereco]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [endereco]];
  spawn(c, a, { stdio: 'ignore', detached: true, windowsVerbatimArguments: true }).on('error', () => console.log(`Abra ${endereco} no navegador.`)).unref();
}
