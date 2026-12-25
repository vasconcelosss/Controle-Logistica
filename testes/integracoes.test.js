// Servidor real, banco real e provedores imitados. Nenhuma chamada sai deste computador.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { criarServidor } from '../server/index.js';
import { configurar } from '../server/integracoes/index.js';
import { sincronizarConta, sincronizarTodas } from '../server/integracoes/sincronizar.js';
import { SENHA_DEMO } from '../shared/exemplo.js';
import { falsos } from './provedores-falsos.js';
const F = falsos(), CHAVE = randomBytes(32).toString('base64'), esquema = process.env.DB_ESQUEMA_TESTE || 'prestacao'; let s, base, log, fin, conta, drive;
const env = { ENDERECO_PUBLICO: 'http://localhost:3000', CHAVE_INTEGRACOES: CHAVE, MICROSOFT_CLIENTE_ID: 'app-ms', MICROSOFT_CLIENTE_SEGREDO: 'segredo-ms', GOOGLE_CLIENTE_ID: 'app-g', GOOGLE_CLIENTE_SEGREDO: 'segredo-g' };
const q = (t, p) => s.db.consulta(t, p), um = async (t, p) => (await q(t, p)).rows[0];
before(async () => {
  s = await criarServidor({ demo: true, url: process.env.DATABASE_URL_TESTE, esquema, integracoes: configurar(env, { microsoft: { buscar: F.buscar }, google: { buscar: F.buscar } }) });
  await q('delete from contas_conectadas'); await new Promise(r => s.servidor.listen(0, r)); base = `http://localhost:${s.servidor.address().port}/api/`; log = await entrar('logistica'); fin = await entrar('financeiro');
});
after(async () => { s.servidor.close(); s.servidor.closeAllConnections(); await s.db.fechar(); });
const entrar = async quem => {
  const r = await fetch(base + 'login', { method: 'POST', headers: { 'x-galo': '1' }, body: JSON.stringify({ email: `${quem}@demo.galo`, senha: SENHA_DEMO, ambiente: quem }) }), cookie = r.headers.get('set-cookie').split(';')[0];
  const pedir = (rota, o = {}) => fetch(base + rota, { redirect: 'manual', ...o, headers: { cookie, 'x-galo': '1', ...o.headers } }), json = async (rota, o) => { const r = await pedir(rota, o); return { status: r.status, ...await r.json() }; };
  return { cookie, pedir, json, post: (rota, p = {}) => json(rota, { method: 'POST', body: JSON.stringify(p) }), acao: (n, p) => json('acoes/' + n, { method: 'POST', body: JSON.stringify(p) }) };
};
const autorizar = async (nome, { codigo = 'codigo-bom', navegador, estado } = {}) => {
  const r = await log.pedir(`integracoes/${nome}/conectar`, { method: 'POST', body: '{}' }), { url } = await r.json(), c = r.headers.get('set-cookie'), u = new URL(url);
  const v = await fetch(`${base}integracoes/${nome}/retorno?code=${codigo}&state=${estado || u.searchParams.get('state')}`, { redirect: 'manual', headers: { cookie: navegador ?? c.split(';')[0] } });
  return { u, cookie: c, destino: v.headers.get('location'), estado: u.searchParams.get('state'), nav: c.split(';')[0] };
};
const tudo = async (id, passos = 40) => { for (let i = 1; i <= passos; i++) { const r = await sincronizarConta(s.integ.deps, id, { prazoMs: 20e3 }); assert.equal(r.erro, null); if (r.completa) return i; } assert.fail('não terminou'); };

test('conexão: só leitura, PKCE, e o retorno só vale no navegador que pediu', async () => {
  const semLogin = await fetch(base + 'integracoes/microsoft/conectar', { method: 'POST', headers: { 'x-galo': '1' } }); assert.equal(semLogin.status, 401);
  assert.equal((await autorizar('microsoft', { navegador: 'conexao=' + 'x'.repeat(40) })).destino, '/#/emails/falhou');
  assert.equal((await autorizar('microsoft', { navegador: '' })).destino, '/#/emails/falhou');
  assert.equal((await autorizar('microsoft', { estado: 'forjado' })).destino, '/#/emails/falhou');
  assert.equal((await autorizar('microsoft', { codigo: 'ruim' })).destino, '/#/emails/falhou');
  assert.equal(Number((await um('select count(*) as n from contas_conectadas')).n), 0);
  const a = await autorizar('microsoft'); assert.equal(a.destino, '/#/emails/conectado');
  assert.equal(a.u.searchParams.get('scope'), 'offline_access User.Read Mail.Read'); assert.equal(a.u.searchParams.get('code_challenge_method'), 'S256'); assert.match(a.cookie, /HttpOnly; SameSite=Lax; Path=\/api\/integracoes/);
  const rep = await fetch(`${base}integracoes/microsoft/retorno?code=codigo-bom&state=${a.estado}`, { redirect: 'manual', headers: { cookie: a.nav } }); assert.equal(rep.headers.get('location'), '/#/emails/falhou', 'estado vale uma vez');
  const g = await autorizar('google'); assert.equal(g.destino, '/#/documentos/conectado'); assert.equal(g.u.searchParams.get('scope'), 'https://www.googleapis.com/auth/drive.readonly');
  conta = (await um("select id from contas_conectadas where provedor = 'microsoft'")).id; drive = (await um("select id from contas_conectadas where provedor = 'google'")).id;
});
test('a autorização fica cifrada e nunca chega ao navegador', async () => {
  const c = await um('select segredo from contas_conectadas where id = $1', [conta]); assert.match(c.segredo, /^v1\./); assert.doesNotMatch(c.segredo, /renovacao/);
  await assert.rejects(s.db.comoUsuario(2, q => q('select segredo from contas_conectadas')), { code: '42501' }); await assert.rejects(s.db.comoUsuario(2, q => q('select * from oauth_estados')), { code: '42501' });
  const d = JSON.stringify(await log.json('dados')); assert.doesNotMatch(d, /segredo|renovacao|v1\./); assert.match(d, /logistica@clube\.example/);
  assert.doesNotMatch(JSON.stringify((await fin.json('dados')).contas), /logistica@/);
});
test('histórico completo em pedaços, sem repetir, sem lixo nem rascunho', async () => {
  F.pagina = 7;
  const termos = ['Antecipado', 'ADIANTAMENTO', 'adiantamentos', 'Cartão de crédito', 'Cartao de credito', 'cartão', 'CARTAO'];
  termos.forEach((t, i) => F.email(`a${i}`, 1 + i * 150, i % 2 ? `Assunto ${t}` : 'Sem termo no assunto', i % 2 ? 'corpo' : `corpo com ${t} no meio`));
  for (let i = 0; i < 60; i++) F.email(`z${i}`, 2 + i * 11, `Reunião ${i}`, 'Nada a ver, só descartar.');
  F.email('lixo', 3, 'Adiantamento', 'x', { parentFolderId: 'pasta-junkemail' }); F.email('excluido', 3, 'Adiantamento', 'x', { parentFolderId: 'pasta-deleteditems' }); F.email('rascunho', 3, 'Adiantamento', 'x', { isDraft: true });
  F.email('nota', 5, 'FLA x CAM - Hospedagem: adiantamento', 'Segue a nota.\nValor R$ 1.234,56', { hasAttachments: true });
  F.anexos.nota = [{ id: 'an1', name: 'documento.pdf', contentType: 'application/pdf', size: 900, isInline: false, dados: pdfNota() }, { id: 'logo', name: 'logo.png', contentType: 'image/png', size: 10, isInline: true }];
  // prazo curtíssimo: uma página por vez, como numa função agendada interrompida
  let voltas = 0; for (; voltas < 60; voltas++) { const r = await sincronizarConta(s.integ.deps, conta, { prazoMs: 1 }); assert.equal(r.erro, null); if ((await um('select historico_fim as f from contas_conectadas where id = $1', [conta])).f) break; }
  assert.ok(voltas > 5, `retomou ${voltas} vezes`); await tudo(conta);
  const l = (await q('select mensagem_id from emails order by 1')).rows.map(r => r.mensagem_id); assert.deepEqual(l, [...termos.map((_, i) => `a${i}`), 'nota']);
  await tudo(conta); assert.equal(Number((await um('select count(*) as n from emails')).n), 8);
});
const pdfNota = () => F.pdf(['DANFE - Nota Fiscal', 'NF 7781', 'Emitente: Hotel Teste do Porto LTDA', 'CNPJ 11.222.333/0001-81', 'VALOR TOTAL DA NOTA R$ 1.234,56']);
test('PDF anexado é lido; anexo embutido na assinatura é ignorado', async () => {
  const a = (await q('select nome, lido, notas, cnpj, valor from email_anexos')).rows; assert.equal(a.length, 1); assert.equal(a[0].lido, true); assert.deepEqual(a[0].notas, ['7781']); assert.equal(a[0].valor, 123456); assert.match(a[0].cnpj, /^11\D?222\D?333/);
});
test('mensagem nova entra na próxima busca, e só ela', async () => {
  F.email('nova', 0, 'Novo adiantamento', 'Valor de R$ 500,00'); const r = await log.post('integracoes/microsoft/sincronizar'); assert.equal(r.status, 200, r.erro); assert.equal(r.novos, 1); assert.equal(r.completa, true);
});
test('Drive: histórico, cópia, arquivo alterado e conferência preservada', async () => {
  F.pagina = 2; F.arquivo('d1', 5, 'documento.pdf', { md5Checksum: 'igual' }); F.arquivo('d2', 4, 'copia do documento.pdf', { md5Checksum: 'igual' }); F.arquivo('d3', 90, 'Fatura do cartão.pdf'); F.arquivo('d4', 200, 'Controle de adiantamentos.xlsx', { mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }); F.arquivo('d5', 300, 'Prestação de contas', { mimeType: 'application/vnd.google-apps.document', md5Checksum: undefined });
  for (const k of ['d1', 'd2', 'd3', 'd5']) F.conteudos[k] = pdfNota(); await tudo(drive);
  assert.equal(Number((await um('select count(*) as n from documentos')).n), 5); const d1 = await um("select * from documentos where arquivo_id = 'd1'"); assert.equal(d1.categoria, 'nota'); assert.equal(d1.valor, 123456); assert.deepEqual(d1.notas, ['7781']);
  const lista = await log.json('documentos'); assert.equal(lista.itens.filter(x => x.copia_de).length, 1);
  assert.equal((await log.acao('documento.conferir', { id: d1.id, status: 'conferido', categoria: 'comprovante', fornecedor: 'Corrigido à mão', valor: 999 })).status, 200);
  Object.assign(F.arquivos[0], { name: 'renomeado.pdf', md5Checksum: 'outra', modifiedTime: new Date().toISOString() }); await tudo(drive);
  const n = await um("select * from documentos where arquivo_id = 'd1'"); assert.equal(n.nome, 'renomeado.pdf'); assert.equal(n.fornecedor, 'Corrigido à mão'); assert.equal(n.valor, 999); assert.equal(n.categoria, 'comprovante');
});
test('cruzamento sugere e não lança nada sozinho', async () => {
  const antes = await um('select (select count(*) from notas) n, (select count(*) from despesas) d, (select count(*) from pagamentos) p, (select count(*) from cartao_lancamentos) c, (select count(*) from adiantamentos) a'); await tudo(conta);
  const v = (await q("select k.* from vinculos k join emails e on e.id = k.email_id where e.mensagem_id = 'nota' and k.documento_id is not null")).rows; assert.ok(v.length >= 1); assert.ok(v.every(x => x.status === 'sugerido'));
  assert.deepEqual(await um('select (select count(*) from notas) n, (select count(*) from despesas) d, (select count(*) from pagamentos) p, (select count(*) from cartao_lancamentos) c, (select count(*) from adiantamentos) a'), antes);
  assert.equal((await fin.acao('vinculo.decidir', { id: v[0].id, ok: true })).status, 403); assert.equal((await log.acao('vinculo.decidir', { id: v[0].id, ok: false })).status, 200); await tudo(conta);
  assert.equal((await um('select status from vinculos where id = $1', [v[0].id])).status, 'recusado', 'sugestão recusada não volta');
});
test('colega só vê depois da conferência do dono', async () => {
  const e = await um("select id from emails where mensagem_id = 'nota'"); assert.equal((await fin.json('emails')).itens.length, 0); assert.equal((await fin.json(`emails/${e.id}`)).status, 404); assert.equal((await fin.json(`emails/${e.id}/original`)).status, 404);
  assert.equal((await fin.acao('email.conferir', { id: e.id, status: 'conferido', categoria: 'outros' })).status, 403); assert.equal((await log.acao('email.conferir', { id: e.id, status: 'conferido', categoria: 'revisar' })).status, 400);
  assert.equal((await log.acao('email.conferir', { id: e.id, status: 'conferido', categoria: 'prestacao', operacao_id: 6, fornecedor: 'Hotel Teste', valor: 123456 })).status, 200);
  const f = await fin.json('emails'); assert.equal(f.itens.length, 1); assert.equal((await fin.json(`emails/${e.id}`)).meu, false);
});
test('busca e filtros', async () => {
  const n = async f => (await log.json('emails?' + new URLSearchParams(f))).total;
  assert.equal(await n({}), 9); assert.equal(await n({ texto: 'credito' }), 2); assert.equal(await n({ texto: 'CRÉDITO' }), 2); assert.equal(await n({ fornecedor: 'hotel' }), 1); assert.equal(await n({ texto: '100%' }), 0); assert.equal(await n({ texto: "'; drop table emails; --" }), 0);
  const dia = d => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10); assert.equal(await n({ de: dia(10) }), 3); assert.equal(await n({ ate: dia(100) }), 6); assert.equal(await n({ categoria: 'prestacao', status: 'conferido' }), 1);
  assert.equal((await log.json('emails?de=ontem')).status, 400);
});
test('original e anexos abrem sem executar nada da mensagem', async () => {
  const e = await um("select e.id, a.id as anexo from emails e join email_anexos a on a.email_id = e.id"), o = await log.pedir(`emails/${e.id}/original`); assert.match(o.headers.get('content-security-policy'), /default-src 'none'.*sandbox/); assert.match(await o.text(), /original/);
  const a = await log.pedir(`emails/${e.id}/anexos/${e.anexo}`); assert.equal(a.headers.get('content-type'), 'application/pdf'); assert.equal((await log.pedir(`emails/${e.id + 1}/anexos/${e.anexo}`)).status, 404);
  const d = await um("select id from documentos where arquivo_id = 'd4'"), x = await log.pedir(`documentos/${d.id}/arquivo`); assert.match(x.headers.get('content-disposition'), /^attachment/); assert.equal(x.headers.get('content-type'), 'application/octet-stream');
});
test('registro preparado a partir do e-mail fica ligado a ele', async () => {
  const e = await um("select id from emails where mensagem_id = 'nota'"), op = (await um("select id from operacoes where status = 'aberta' limit 1")).id, hoje = new Date().toISOString().slice(0, 10);
  const c = await log.acao('cartao.salvar', { operacao_id: op, estabelecimento: 'Loja Teste', portador: 'Caio', final: '4821', categoria: 'Outros', data: hoje, valor: 5000 }); assert.equal(c.status, 200, c.erro);
  assert.equal((await fin.acao('vinculo.registrar', { email_id: e.id, tipo: 'cartao', registro_id: c.id })).status, 403); for (let i = 0; i < 2; i++) assert.equal((await log.acao('vinculo.registrar', { email_id: e.id, tipo: 'cartao', registro_id: c.id })).status, 200);
  assert.equal((await q('select 1 from vinculos where cartao_id = $1', [c.id])).rows.length, 1);
  assert.equal((await log.acao('cartao.conferir', { id: c.id, ok: true })).status, 403); assert.equal((await fin.acao('cartao.salvar', { operacao_id: op, estabelecimento: 'Outra', categoria: 'Outros', data: hoje, valor: 1 })).status, 403);
  assert.equal((await log.acao('cartao.salvar', { operacao_id: op, estabelecimento: 'Número inteiro', final: '4111111111111111', categoria: 'Outros', data: hoje, valor: 5000 })).status, 400, 'número completo do cartão é recusado');
  assert.equal((await fin.acao('cartao.conferir', { id: c.id, ok: false, motivo: 'Falta o cupom' })).status, 200); assert.equal((await log.acao('cartao.salvar', { id: c.id, documento: 'AUT 1' })).status, 200); assert.equal((await um('select status from cartao_lancamentos where id = $1', [c.id])).status, 'pendente');
  assert.equal((await fin.acao('cartao.conferir', { id: c.id, ok: true })).status, 200); assert.equal((await log.acao('cartao.excluir', { id: c.id })).status, 409);
});
test('falhas: espera quando o provedor pede, registra o erro e pede nova conexão', async () => {
  F.falhar = [{ status: 429, headers: { 'retry-after': '1' } }]; const t = Date.now(); assert.equal((await sincronizarConta(s.integ.deps, conta)).erro, null); assert.ok(Date.now() - t >= 1000);
  F.falhar = [{ status: 403, cod: 'Bloqueado' }]; const r = await log.post('integracoes/microsoft/sincronizar'); assert.equal(r.status, 502); assert.match(r.erro, /Bloqueado/); assert.match((await um('select erro from sincronizacoes order by id desc limit 1')).erro, /Acesso negado/); F.falhar = [];
  await q('update contas_conectadas set travada_ate = now() + interval \'1 minute\' where id = $1', [conta]); assert.equal(await sincronizarConta(s.integ.deps, conta), null); await q('update contas_conectadas set travada_ate = null');
  F.invalidar = true; await sincronizarTodas(s.integ.deps); assert.equal((await um('select status from contas_conectadas where id = $1', [conta])).status, 'reconectar'); F.invalidar = false;
  const antes = Number((await um('select count(*) as n from emails')).n); assert.equal((await autorizar('microsoft')).destino, '/#/emails/conectado'); await tudo(conta); assert.equal(Number((await um('select count(*) as n from emails')).n), antes, 'reconectar não duplica');
});
test('desconectar apaga a autorização e mantém o que foi encontrado', async () => {
  const n = Number((await um('select count(*) as n from documentos')).n); assert.equal((await log.post('integracoes/google/desconectar')).status, 200); assert.equal((await um('select segredo from contas_conectadas where id = $1', [drive])).segredo, null);
  assert.equal(Number((await um('select count(*) as n from documentos')).n), n); const d = await um('select id from documentos limit 1'); assert.equal((await log.json(`documentos/${d.id}/arquivo`)).status, 409); assert.equal((await log.post('integracoes/google/sincronizar')).status, 409);
});
test('em toda a bateria, só GET nas APIs de dados e token só para o provedor certo', () => {
  const dados = F.chamadas.filter(c => ['graph.microsoft.com', 'www.googleapis.com'].includes(c.host)); assert.ok(dados.length > 50); assert.deepEqual([...new Set(dados.map(c => c.metodo))], ['GET']);
  assert.deepEqual([...new Set(F.chamadas.filter(c => c.metodo !== 'GET').map(c => c.host + c.caminho))].sort(), ['login.microsoftonline.com/organizations/oauth2/v2.0/token', 'oauth2.googleapis.com/token']);
});
