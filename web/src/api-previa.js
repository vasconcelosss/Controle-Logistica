// Prévia em arquivo único: imita o servidor na memória do navegador, com dados fictícios.
// Não entra na versão de produção. As regras valem de verdade em db/001-esquema.sql.
import { gerarExemplo, USUARIOS_DEMO, SENHA_DEMO } from '../../shared/exemplo.js';
import { gerarCentral } from '../../shared/exemplo-central.js';
import { norm } from '../../shared/leitura.js';
import { PERMISSOES, montar } from '../../shared/regras.js';
const hoje = new Date().toLocaleDateString('sv'), agora = () => new Date().toISOString();
const d = gerarExemplo(hoje), central = gerarCentral(d, hoje), arquivos = new Map(); d.cartoes = central.cartoes;
d.usuarios = USUARIOS_DEMO.map(u => ({ ...u, ativo: true, ultimo_acesso: null, senha: SENHA_DEMO }));
const pp = new Set(PERMISSOES.flatMap(p => p.perfis.map(f => `${f}|${p.id}`)));
let eu = null;
const falha = (status, msg) => { throw Object.assign(new Error(msg), { status }); };
const tem = p => eu && pp.has(`${eu.perfil_id}|${p}`), exigir = p => tem(p) || falha(403, 'Seu perfil não tem permissão para esta ação.');
const T = { operacao: ['operacoes', 'operacoes.editar', 'Operação'], nota: ['notas', 'notas.cadastrar', 'Nota fiscal'], despesa: ['despesas', 'despesas.lancar', 'Despesa'], pagamento: ['pagamentos', 'pagamentos.registrar', 'Pagamento'], devolucao: ['devolucoes', 'devolucoes.registrar', 'Devolução'], adiantamento: ['adiantamentos', 'adiantamentos.compor', 'Adiantamento'], cartao: ['cartoes', 'cartoes.lancar', 'Cartão de crédito'] };
const achar = (t, id) => d[t].find(x => x.id === id) || falha(404, 'Registro não encontrado.');
const seq = t => Math.max(0, ...d[t].map(x => x.id)) + 1;
const log = (op, acao, detalhe = '') => d.historico.push({ id: seq('historico'), operacao_id: op, usuario: eu.nome, acao, detalhe, em: agora() });
const op = id => montar(d, hoje).find(o => o.id === id) || falha(404, 'Operação não encontrada.');
const motivo = (p, m) => (p.motivo || '').trim().length >= 5 || falha(400, m);
const travado = () => falha(409, 'Este registro está travado nesta etapa ou seu perfil não pode alterá-lo.');
function livre(tipo, x) {
  if (tipo === 'operacao') return ['aberta', 'devolvida'].includes(x.status) || travado();
  if (tipo === 'adiantamento') return ['rascunho', 'recusado'].includes(x.status) || travado();
  const s = achar('operacoes', x.operacao_id).status;
  if (tipo === 'devolucao' || tipo === 'cartao') return (s !== 'conciliada' && !['confirmada', 'conferida'].includes(x.status)) || travado();
  return (['aberta', 'devolvida'].includes(s) && x.status !== 'conferida') || travado();
}
// a caixa e o Drive da demonstração são da pessoa da Logística
const meu = () => eu?.id === 2, visivel = x => meu() || x.status === 'conferido', centro = (t, id) => central[t].find(x => x.id === id && visivel(x)) || falha(404, 'Item não encontrado.');
function conferir(t, p) {
  meu() || falha(403, 'Só o dono da conta pode conferir este item.'); const x = centro(t, p.id); p.status === 'conferido' && (p.categoria || 'revisar') === 'revisar' && falha(400, 'Escolha a categoria antes de concluir a conferência.');
  Object.assign(x, { status: p.status, categoria: p.categoria || x.categoria, operacao_id: p.operacao_id, fornecedor: p.fornecedor || null, valor: p.valor, ...(t === 'emails' ? { pedido_sap: p.pedido_sap || null } : {}), conferido_por: p.status === 'novo' ? null : eu.nome, conferido_em: agora() });
  if (p.status === 'conferido') log(p.operacao_id, t === 'emails' ? 'E-mail conferido' : 'Documento conferido', x.assunto || x.nome);
}
const TABELA = { nota: 'notas', adiantamento: 'adiantamentos', pagamento: 'pagamentos', devolucao: 'devolucoes', cartao: 'cartoes' };
const A = {
  'email.conferir': p => conferir('emails', p), 'documento.conferir': p => conferir('documentos', p),
  'vinculo.decidir'(p) { meu() || falha(403, 'Só o dono da conta pode decidir esta sugestão.'); Object.assign(central.vinculos.find(v => v.id === p.id), { status: p.ok ? 'confirmado' : 'recusado' }); },
  'vinculo.registrar'(p) { const r = achar(TABELA[p.tipo], p.registro_id), k = { email_id: p.email_id || null, documento_id: p.documento_id || null, [`${p.tipo}_id`]: r.id }, v = central.vinculos.find(x => Object.entries(k).every(([a, b]) => (x[a] || null) === b)); if (v) v.status = 'confirmado'; else central.vinculos.push({ id: central.vinculos.length + 1, ...k, status: 'confirmado', pontos: 100, motivos: ['registrado a partir deste item'] }); const x = p.email_id ? centro('emails', p.email_id) : centro('documentos', p.documento_id); x.operacao_id ||= r.operacao_id; },
  'cartao.conferir'(p) { exigir('cartoes.conferir'); const c = achar('cartoes', p.id); p.ok || motivo(p, 'Informe o motivo da rejeição.'); Object.assign(c, { status: p.ok ? 'conferida' : 'rejeitada', motivo: p.ok ? null : p.motivo }); log(c.operacao_id, p.ok ? 'Cartão de crédito: conferido' : 'Cartão de crédito: rejeitado', c.estabelecimento); },
  'adiantamento.solicitar'(p) { exigir('adiantamentos.compor'); const a = achar('adiantamentos', p.id); livre('adiantamento', a); d.itens.some(i => i.adiantamento_id === a.id) || falha(400, 'Inclua ao menos um item na composição.'); Object.assign(a, { status: 'solicitado', motivo: null, solicitado_em: agora() }); log(a.operacao_id, 'Adiantamento solicitado', a.descricao); },
  'adiantamento.decidir'(p) { exigir('adiantamentos.aprovar'); const a = achar('adiantamentos', p.id); a.status === 'solicitado' || travado(); p.ok || motivo(p, 'Informe o motivo da recusa.'); Object.assign(a, { status: p.ok ? 'aprovado' : 'recusado', motivo: p.ok ? null : p.motivo }); log(a.operacao_id, p.ok ? 'Adiantamento aprovado' : 'Adiantamento recusado', a.descricao); },
  'adiantamento.liberar'(p) { exigir('adiantamentos.aprovar'); const a = achar('adiantamentos', p.id); a.status === 'aprovado' || travado(); Object.assign(a, { status: 'liberado', liberado_em: p.data, documento: p.documento || '' }); log(a.operacao_id, 'Adiantamento liberado', a.descricao); },
  'nota.conferir'(p) { exigir('notas.conferir'); const n = achar('notas', p.id); ['aprovada', 'conciliada'].includes(achar('operacoes', n.operacao_id).status) && falha(400, 'A prestação desta nota já foi aprovada.'); p.ok || motivo(p, 'Informe o motivo da rejeição.'); Object.assign(n, { status: p.ok ? 'conferida' : 'rejeitada', motivo: p.ok ? null : p.motivo, conferida_em: agora(), conferida_por: eu.nome }); log(n.operacao_id, p.ok ? 'Nota fiscal conferida' : 'Nota fiscal rejeitada', `nº ${n.numero}, ${n.fornecedor}`); },
  'devolucao.confirmar'(p) { exigir('devolucoes.confirmar'); const x = achar('devolucoes', p.id); x.status === 'registrada' || travado(); p.ok || motivo(p, 'Informe o motivo da recusa.'); Object.assign(x, { status: p.ok ? 'confirmada' : 'recusada', motivo: p.ok ? null : p.motivo }); log(x.operacao_id, p.ok ? 'Devolução confirmada' : 'Devolução recusada'); },
  'prestacao.enviar'(p) { exigir('prestacoes.enviar'); const o = achar('operacoes', p.id), m = op(p.id); livre('operacao', o); m.despesas.length || falha(400, 'Lance ao menos uma despesa antes de enviar.'); m.notas.some(n => n.status === 'rejeitada') && falha(400, 'Corrija as notas rejeitadas antes de enviar.'); Object.assign(o, { status: 'enviada', enviada_em: agora(), motivo: null }); log(o.id, 'Prestação enviada ao Financeiro'); },
  'prestacao.devolver'(p) { exigir('prestacoes.aprovar'); const o = achar('operacoes', p.id); ['enviada', 'aprovada'].includes(o.status) || travado(); motivo(p, 'Explique à Logística o que precisa ser ajustado.'); Object.assign(o, { status: 'devolvida', motivo: p.motivo, aprovada_em: null }); log(o.id, 'Prestação devolvida para ajuste', p.motivo); },
  'prestacao.aprovar'(p) { exigir('prestacoes.aprovar'); const o = achar('operacoes', p.id); o.status === 'enviada' || travado(); op(p.id).notas.some(n => n.status !== 'conferida') && falha(400, 'Ainda há notas fiscais sem conferência.'); Object.assign(o, { status: 'aprovada', aprovada_em: agora() }); log(o.id, 'Prestação aprovada'); },
  'prestacao.conciliar'(p) { exigir('prestacoes.conciliar'); const o = achar('operacoes', p.id), m = op(p.id); o.status === 'aprovada' || falha(400, 'Aprove a prestação antes de conciliar.'); m.adiantamentos.some(a => ['solicitado', 'aprovado'].includes(a.status)) && falha(400, 'Há adiantamento aguardando decisão ou liberação.'); m.devolucoes.some(x => x.status === 'registrada') && falha(400, 'Há devolução aguardando confirmação.'); m.saldo && (p.parecer || '').trim().length < 10 && falha(400, 'O saldo não está zerado. Registre um parecer justificando a diferença.'); Object.assign(o, { status: 'conciliada', conciliada_em: agora(), parecer: p.parecer || null }); log(o.id, 'Prestação conciliada'); },
  'prestacao.reabrir'(p) { exigir('prestacoes.conciliar'); const o = achar('operacoes', p.id); motivo(p, 'Informe o motivo da reabertura.'); Object.assign(o, { status: 'aprovada', conciliada_em: null }); log(o.id, 'Conciliação reaberta', p.motivo); },
  'permissao.definir'(p) { exigir('usuarios.gerenciar'); (p.perfil === 'admin' || p.permissao === 'usuarios.gerenciar') && falha(400, 'Esta permissão é fixa.'); pp[p.ativa ? 'add' : 'delete'](`${p.perfil}|${p.permissao}`); log(null, p.ativa ? 'Permissão concedida' : 'Permissão retirada', `${p.perfil}: ${p.permissao}`); },
  'usuario.salvar'(p) { exigir('usuarios.gerenciar'); d.usuarios.some(u => u.email === p.email && u.id !== p.id) && falha(409, 'Já existe um usuário com este e-mail.'); if (p.id) { p.id === eu.id && (!p.ativo || p.perfil_id !== eu.perfil_id) && falha(400, 'Você não pode desativar nem mudar o perfil do seu próprio usuário.'); Object.assign(achar('usuarios', p.id), p); return { id: p.id }; } const senha = 'previa-' + Math.random().toString(36).slice(2, 9); d.usuarios.push({ id: seq('usuarios'), ativo: true, ultimo_acesso: null, ...p, senha, trocar_senha: true }); log(null, 'Usuário criado', p.email); return { senha }; },
  'usuario.redefinir'(p) { exigir('usuarios.gerenciar'); const senha = 'previa-' + Math.random().toString(36).slice(2, 9); Object.assign(achar('usuarios', p.id), { senha, trocar_senha: true }); return { senha }; },
};
function salvar(tipo, { itens, solicitar, ...p }) {
  const [t, perm, nome] = T[tipo]; exigir(perm);
  if (tipo === 'nota' && d.notas.some(n => n.id !== p.id && n.cnpj === p.cnpj && n.numero === p.numero)) falha(409, 'Já existe uma nota com este número e CNPJ.');
  if (tipo === 'despesa' && !p.nota_id && (p.justificativa || '').trim().length < 5) falha(400, 'Vincule uma nota fiscal ou justifique a despesa sem nota.');
  let x;
  if (p.id) { x = achar(t, p.id); livre(tipo, x); Object.assign(x, p); if (x.status === 'rejeitada') Object.assign(x, { status: 'pendente', motivo: null }); if (tipo === 'devolucao' && x.status === 'recusada') Object.assign(x, { status: 'registrada', motivo: null }); }
  else {
    const ini = { operacao: { status: 'aberta', motivo: null }, nota: { status: 'pendente', anexo: null }, devolucao: { status: 'registrada' }, cartao: { status: 'pendente' }, adiantamento: { status: 'rascunho' } }[tipo];
    x = { id: seq(t), ...ini, ...p, criado_em: agora() }; if (tipo !== 'operacao') livre(tipo, tipo === 'adiantamento' ? x : { ...x }); d[t].push(x);
  }
  if (tipo === 'adiantamento') { d.itens = d.itens.filter(i => i.adiantamento_id !== x.id); for (const i of itens) d.itens.push({ id: seq('itens'), adiantamento_id: x.id, ...i }); }
  log(tipo === 'operacao' ? x.id : x.operacao_id, `${nome}: ${p.id ? 'alteração' : 'inclusão'}`, x.descricao || x.fornecedor || x.estabelecimento || x.favorecido || x.forma || `CAM x ${x.sigla}`);
  if (solicitar) A['adiantamento.solicitar']({ id: x.id });
  return { id: x.id };
}
function excluir(tipo, { id }) {
  const [t, perm, nome] = T[tipo]; exigir(perm); const x = achar(t, id); livre(tipo, x);
  if (tipo === 'nota' && d.despesas.some(e => e.nota_id === id)) falha(409, 'Há registros ligados a este. Remova as despesas vinculadas antes de excluir a nota.');
  if (tipo === 'operacao') { d.adiantamentos.some(a => a.operacao_id === id && ['solicitado', 'aprovado', 'liberado'].includes(a.status)) && travado(); for (const k of ['adiantamentos', 'notas', 'despesas', 'pagamentos', 'devolucoes', 'cartoes']) d[k] = d[k].filter(y => y.operacao_id !== id); }
  d[t] = d[t].filter(y => y.id !== id); log(tipo === 'operacao' ? id : x.operacao_id, `${nome}: exclusão`);
}
export const api = {
  info: () => ({ demo: true, previa: true }),
  entrar({ email, senha, ambiente }) {
    const u = d.usuarios.find(u => u.email === email.trim().toLowerCase() && u.ativo); if (!u || u.senha !== senha) falha(401, 'E-mail ou senha incorretos.');
    pp.has(`${u.perfil_id}|ambiente.${ambiente}`) || falha(403, `Seu usuário não tem acesso ${ambiente === 'logistica' ? 'à Logística' : 'ao Financeiro'}. Use a outra área.`);
    eu = u; u.ultimo_acesso = agora(); return { ok: true };
  },
  sair() { eu = null; },
  senha({ atual, nova }) { atual === eu.senha || falha(400, 'A senha atual não confere.'); nova.length >= 10 || falha(400, 'A nova senha precisa ter ao menos 10 caracteres.'); eu.senha = nova; eu.trocar_senha = false; },
  dados() {
    eu || falha(401, 'Entre para continuar.');
    const permissoes = PERMISSOES.filter(p => tem(p.id)).map(p => p.id), r = { ...d, integracoes: { demo: true }, contas: [], eu: { ...eu, senha: undefined, permissoes }, historico: [...d.historico].sort((a, b) => a.em < b.em ? 1 : -1) };
    if (!tem('adiantamentos.compor')) r.adiantamentos = d.adiantamentos.filter(a => a.status !== 'rascunho');
    if (tem('usuarios.gerenciar')) Object.assign(r, { permissoes: PERMISSOES, perfil_permissoes: [...pp].map(x => { const [perfil_id, permissao_id] = x.split('|'); return { perfil_id, permissao_id }; }) }); else delete r.usuarios;
    return r;
  },
  acao(n, p) { const [t, a] = n.split('.'); return (A[n] ? A[n](p) : a === 'salvar' ? salvar(t, p) : excluir(t, p)) || { ok: true }; },
  anexar(nota, arq) { exigir('notas.cadastrar'); const n = achar('notas', nota); livre('nota', n); n.anexo = { nome: arq.name, tipo: arq.type, tamanho: arq.size }; arquivos.set(nota, URL.createObjectURL(arq)); },
  urlAnexo: nota => arquivos.get(nota),
  consultar(t, f) {
    const q = norm(f.texto), forn = norm(f.fornecedor), em = t === 'emails', dia = x => (x.recebido_em || x.modificado_em).slice(0, 10), sug = x => central.vinculos.filter(v => v[em ? 'email_id' : 'documento_id'] === x.id && v.status === 'sugerido').length;
    const base = central[t].filter(visivel).filter(x => (!q || norm([x.assunto, x.corpo, x.remetente_nome, x.nome, x.pedido_sap, ...x.notas].join(' ')).includes(q)) && (!forn || norm(x.fornecedor).includes(forn)) && (!f.de || dia(x) >= f.de) && (!f.ate || dia(x) <= f.ate) && (!f.jogo || x.operacao_id === Number(f.jogo)) && (f.status === 'todos' || (f.status ? x.status === f.status : x.status !== 'descartado')));
    const l = base.filter(x => !f.categoria || x.categoria === f.categoria).sort((a, b) => dia(a) < dia(b) ? 1 : -1), contagem = {}; for (const x of base) contagem[x.categoria] = (contagem[x.categoria] || 0) + 1;
    return { itens: l.map(x => ({ ...x, corpo: undefined, anexos: x.anexos?.length, sugestoes: sug(x), copia_de: em ? null : central.documentos.find(y => y.id < x.id && y.assinatura === x.assinatura)?.nome })), contagem, total: l.length, por: 50 };
  },
  item(t, id) {
    const x = centro(t, id), em = t === 'emails', rot = v => { const e = v.email_id && !em && central.emails.find(k => k.id === v.email_id), c = v.documento_id && em && central.documentos.find(k => k.id === v.documento_id), n = v.nota_id && d.notas.find(k => k.id === v.nota_id); if (e) return [e.assunto, e.valor]; if (c) return [c.nome, c.valor]; if (n) return [`Nota nº ${n.numero}, ${n.fornecedor}`, n.valor]; const tp = Object.keys(TABELA).find(k => v[`${k}_id`]), r = d[TABELA[tp]].find(k => k.id === v[`${tp}_id`]); return [{ adiantamento: 'Adiantamento: ', pagamento: 'Pagamento a ', devolucao: 'Devolução por ', cartao: 'Cartão: ' }[tp] + (r?.descricao || r?.favorecido || r?.forma || r?.estabelecimento || ''), r?.valor]; };
    return { ...x, meu: meu(), copia_de: em ? null : central.documentos.find(y => y.id < x.id && y.assinatura === x.assinatura)?.nome, vinculos: central.vinculos.filter(v => v[em ? 'email_id' : 'documento_id'] === id && v.status !== 'recusado').map(v => ({ ...v, titulo: rot(v)[0], valor: rot(v)[1] })) };
  },
  integrar: () => falha(409, 'Na prévia não há conta real ligada. Os itens são exemplos.'),
  urlArquivo: () => null,
};
