// Sobe o servidor de verdade e tenta furar as permissões pela API e direto no banco.
// Com DATABASE_URL_TESTE usa um PostgreSQL externo (banco vazio); sem ela, o embutido.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarServidor } from '../server/index.js';
import { SENHA_DEMO } from '../shared/exemplo.js';
import { montar, valorAdto } from '../shared/regras.js';
let s, base; const hoje = new Date().toISOString().slice(0, 10);
before(async () => { s = await criarServidor({ demo: true, url: process.env.DATABASE_URL_TESTE }); await new Promise(r => s.servidor.listen(0, r)); base = `http://localhost:${s.servidor.address().port}/api/`; });
after(async () => { s.servidor.close(); s.servidor.closeAllConnections(); await s.db.fechar(); });
const entrar = async (quem, ambiente = quem, senha = SENHA_DEMO) => {
  const r = await fetch(base + 'login', { method: 'POST', headers: { 'x-galo': '1' }, body: JSON.stringify({ email: `${quem}@demo.galo`, senha, ambiente }) });
  const c = r.headers.get('set-cookie')?.split(';')[0], h = { cookie: c, 'x-galo': '1' };
  return { status: r.status, corpo: await r.json(), cookie: r.headers.get('set-cookie'),
    dados: async () => (await fetch(base + 'dados', { headers: h })).json(),
    acao: async (n, p) => { const x = await fetch(base + 'acoes/' + n, { method: 'POST', headers: h, body: JSON.stringify(p) }); return { status: x.status, ...await x.json() }; },
    pedir: (rota, o) => fetch(base + rota, { ...o, headers: h }) };
};
const op = async (u, sigla) => montar(await u.dados(), hoje).find(o => o.sigla === sigla);
const jogo = { adversario: 'Teste FC', sigla: 'TST', competicao: 'Amistoso', data_jogo: hoje, cidade: 'Betim', uf: 'MG' };

test('login: senha errada, área errada e cookie protegido', async () => {
  assert.equal((await entrar('financeiro', 'financeiro', 'errada')).status, 401);
  assert.equal((await entrar('financeiro', 'logistica')).status, 403);
  assert.equal((await entrar('logistica', 'financeiro')).status, 403);
  const ok = await entrar('financeiro'); assert.equal(ok.status, 200); assert.match(ok.cookie, /HttpOnly; SameSite=Strict/);
  assert.equal((await fetch(base + 'dados')).status, 401);
  assert.equal((await fetch(base + 'acoes/operacao.salvar', { method: 'POST', body: '{}' })).status, 403);
});
test('cada perfil só grava o que é seu', async () => {
  const fin = await entrar('financeiro'), log = await entrar('logistica');
  for (const [n, p] of [['operacao.salvar', jogo], ['despesa.salvar', { operacao_id: 8, categoria: 'Outros', descricao: 'x y z', data: hoje, valor: 100, justificativa: 'teste teste' }], ['prestacao.enviar', { id: 8 }], ['usuario.salvar', { nome: 'Xis', email: 'x@x.com', perfil_id: 'admin' }]]) assert.equal((await fin.acao(n, p)).status, 403, n);
  const pal = await op(log, 'PAL'), cap = await op(log, 'CAP'), fla = await op(log, 'FLA');
  for (const [n, p] of [['adiantamento.decidir', { id: cap.adiantamentos[0].id, ok: true }], ['nota.conferir', { id: fla.notas[4].id, ok: true }], ['devolucao.confirmar', { id: pal.devolucoes[0].id, ok: true }], ['prestacao.aprovar', { id: fla.id }], ['prestacao.conciliar', { id: pal.id }], ['permissao.definir', { perfil: 'logistica', permissao: 'prestacoes.conciliar', ativa: true }]]) assert.equal((await log.acao(n, p)).status, 403, n);
  assert.equal((await log.dados()).usuarios, undefined);
});
test('direto no banco: status não é gravável e senha não é legível', async () => {
  const como = sql => s.db.comoUsuario(2, q => q(sql));
  await assert.rejects(como("update operacoes set status = 'conciliada' where id = 7"), { code: '42501' });
  await assert.rejects(como("update notas set status = 'conferida' where id = 1"), { code: '42501' });
  await assert.rejects(como('select senha_hash from usuarios'), { code: '42501' });
  await assert.rejects(como('select * from sessoes'), { code: '42501' });
  await assert.rejects(como("select registrar(1, 'forjado', '')"), { code: '42501' });
  assert.equal((await como('select id, nome from usuarios')).rows.length, 1);
  assert.equal((await s.db.comoUsuario(0, q => q('select * from operacoes'))).rows.length, 0);
});
test('prestação enviada trava os lançamentos', async () => {
  const log = await entrar('logistica'), fla = await op(log, 'FLA');
  assert.equal((await log.acao('despesa.excluir', { id: fla.despesas[0].id })).status, 409);
  assert.equal((await log.acao('operacao.excluir', { id: fla.id })).status, 409);
  assert.equal((await log.acao('nota.salvar', { operacao_id: fla.id, numero: '1', fornecedor: 'Teste', cnpj: '99000001000100', emissao: hoje, valor: 100 })).status, 403);
});
test('jornada completa, do cadastro à conciliação', async () => {
  const log = await entrar('logistica'), fin = await entrar('financeiro'), ok = r => { assert.equal(r.status, 200, JSON.stringify(r)); return r; };
  const { id } = ok(await log.acao('operacao.salvar', jogo));
  assert.equal((await log.acao('operacao.salvar', { ...jogo, sigla: 'x' })).status, 400);
  const a = ok(await log.acao('adiantamento.salvar', { operacao_id: id, descricao: 'Viagem', responsavel: 'Caio', itens: [{ categoria: 'Hospedagem', quantidade: 2, valor_unitario: 50000 }] }));
  assert.equal((await op(fin, 'TST')).adiantamentos.length, 0, 'rascunho não aparece para o Financeiro');
  ok(await log.acao('adiantamento.solicitar', { id: a.id }));
  assert.equal((await log.acao('adiantamento.salvar', { id: a.id, descricao: 'Mudou', responsavel: 'Caio', itens: [] })).status, 409);
  assert.equal((await fin.acao('adiantamento.liberar', { id: a.id, data: hoje })).status, 400);
  ok(await fin.acao('adiantamento.decidir', { id: a.id, ok: true })); ok(await fin.acao('adiantamento.liberar', { id: a.id, data: hoje, documento: 'TED 1' }));
  const nota = { operacao_id: id, numero: '77', fornecedor: 'Hotel Teste', cnpj: '99000001000100', emissao: hoje, valor: 80000 };
  const n = ok(await log.acao('nota.salvar', nota)); assert.equal((await log.acao('nota.salvar', nota)).status, 409);
  assert.equal((await log.acao('despesa.salvar', { operacao_id: id, categoria: 'Hospedagem', descricao: 'Hotel', data: hoje, valor: 80000 })).status, 400, 'sem nota nem justificativa');
  assert.equal((await log.acao('despesa.salvar', { operacao_id: id, nota_id: 1, categoria: 'Hospedagem', descricao: 'Hotel', data: hoje, valor: 80000 })).status, 400, 'nota de outro jogo');
  ok(await log.acao('despesa.salvar', { operacao_id: id, nota_id: n.id, categoria: 'Hospedagem', descricao: 'Hotel', data: hoje, valor: 80000 }));
  assert.equal((await log.acao('nota.excluir', { id: n.id })).status, 409);
  const pdf = Buffer.from('%PDF-1.4 teste');
  assert.equal((await log.pedir(`anexos/${n.id}?nome=nf.pdf`, { method: 'POST', body: Buffer.from('<script>') })).status, 400);
  assert.equal((await log.pedir(`anexos/${n.id}?nome=nf.pdf`, { method: 'POST', body: pdf })).status, 200);
  assert.equal((await fin.pedir(`anexos/${n.id}?nome=nf.pdf`, { method: 'POST', body: pdf })).status, 403);
  assert.deepEqual(Buffer.from(await (await fin.pedir(`anexos/${n.id}`)).arrayBuffer()), pdf);
  ok(await log.acao('pagamento.salvar', { operacao_id: id, favorecido: 'Hotel Teste', forma: 'PIX', data: hoje, valor: 80000 }));
  ok(await log.acao('prestacao.enviar', { id }));
  assert.equal((await fin.acao('prestacao.aprovar', { id })).status, 400, 'nota sem conferência');
  ok(await fin.acao('nota.conferir', { id: n.id, ok: false, motivo: 'Valor não confere' })); ok(await fin.acao('prestacao.devolver', { id, motivo: 'Corrigir a nota' }));
  assert.equal((await log.acao('prestacao.enviar', { id })).status, 400, 'nota rejeitada impede reenvio');
  ok(await log.acao('nota.salvar', { id: n.id, numero: '78' })); assert.equal((await op(log, 'TST')).notas[0].status, 'pendente');
  ok(await log.acao('prestacao.enviar', { id })); ok(await fin.acao('nota.conferir', { id: n.id, ok: true })); ok(await fin.acao('prestacao.aprovar', { id }));
  assert.equal((await op(fin, 'TST')).saldo, 20000);
  assert.equal((await fin.acao('prestacao.conciliar', { id })).status, 400, 'saldo aberto exige parecer');
  const d = ok(await log.acao('devolucao.salvar', { operacao_id: id, forma: 'PIX', data: hoje, valor: 20000 }));
  assert.equal((await fin.acao('prestacao.conciliar', { id })).status, 400, 'devolução sem confirmação');
  ok(await fin.acao('devolucao.confirmar', { id: d.id, ok: true })); ok(await fin.acao('prestacao.conciliar', { id }));
  const fim = await op(fin, 'TST'); assert.equal(fim.status, 'conciliada'); assert.equal(fim.saldo, 0); assert.equal(fim.etapa, 4);
  assert.equal((await log.acao('devolucao.salvar', { operacao_id: id, forma: 'PIX', data: hoje, valor: 1 })).status, 403);
  assert.ok((await fin.dados()).historico.filter(h => h.operacao_id === id).length >= 15);
});
test('administrador: usuários, troca de senha obrigatória e permissões valendo na hora', async () => {
  const adm = await entrar('admin', 'financeiro'), log = await entrar('logistica');
  const r = await adm.acao('usuario.salvar', { nome: 'Pessoa Nova', email: 'nova@demo.galo', perfil_id: 'logistica' }); assert.equal(r.status, 200);
  const nova = await entrar('nova', 'logistica', r.senha); assert.equal(nova.status, 200);
  assert.deepEqual(Object.keys(await nova.dados()), ['eu']); assert.equal((await nova.acao('operacao.salvar', jogo)).status, 403);
  assert.equal((await nova.pedir('senha', { method: 'POST', body: JSON.stringify({ atual: r.senha, nova: 'curta' }) })).status, 400);
  assert.equal((await nova.pedir('senha', { method: 'POST', body: JSON.stringify({ atual: r.senha, nova: 'senha-bem-longa' }) })).status, 200);
  assert.ok((await nova.dados()).operacoes.length);
  assert.equal((await adm.acao('permissao.definir', { perfil: 'logistica', permissao: 'operacoes.editar', ativa: false })).status, 200);
  assert.equal((await log.acao('operacao.salvar', jogo)).status, 403);
  await adm.acao('permissao.definir', { perfil: 'logistica', permissao: 'operacoes.editar', ativa: true });
  assert.equal((await adm.acao('usuario.salvar', { id: 3, nome: 'Administrador', email: 'admin@demo.galo', perfil_id: 'logistica', ativo: true })).status, 400);
  await adm.acao('usuario.salvar', { id: r.id, nome: 'Pessoa Nova', email: 'nova@demo.galo', perfil_id: 'logistica', ativo: false });
  assert.equal((await nova.pedir('dados')).status, 401);
});
test('exemplo: conciliadas fecham em zero', async () => { const d = await (await entrar('financeiro')).dados(); for (const o of montar(d, hoje).filter(o => o.status === 'conciliada')) assert.equal(o.saldo, 0, o.sigla); assert.ok(valorAdto({ itens: [] }) === 0); });
test('trava após tentativas repetidas', async () => { for (let i = 0; i < 8; i++) await entrar('logistica', 'logistica', 'x'); assert.equal((await entrar('logistica')).status, 429); });
