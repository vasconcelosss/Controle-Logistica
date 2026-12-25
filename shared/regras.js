// Vocabulário e contas do sistema, usados pelo servidor, pela interface e pelos testes.
export const PERMISSOES = [
  ['ambiente.financeiro', 'Ambientes', 'Entrar no ambiente Financeiro', ['financeiro']],
  ['ambiente.logistica', 'Ambientes', 'Entrar no ambiente Logística', ['logistica']],
  ['operacoes.ver', 'Consulta', 'Ver jogos, viagens e movimentos', ['financeiro', 'logistica']],
  ['relatorios.ver', 'Consulta', 'Ver e exportar relatórios', ['financeiro']],
  ['operacoes.editar', 'Cadastro', 'Cadastrar jogos e viagens', ['logistica']],
  ['adiantamentos.compor', 'Cadastro', 'Compor e solicitar adiantamentos', ['logistica']],
  ['notas.cadastrar', 'Cadastro', 'Cadastrar notas fiscais', ['logistica']],
  ['despesas.lancar', 'Cadastro', 'Lançar despesas', ['logistica']],
  ['pagamentos.registrar', 'Cadastro', 'Registrar pagamentos', ['logistica']],
  ['devolucoes.registrar', 'Cadastro', 'Registrar devoluções', ['logistica']],
  ['prestacoes.enviar', 'Cadastro', 'Enviar prestação de contas', ['logistica']],
  ['adiantamentos.aprovar', 'Conferência', 'Aprovar e liberar adiantamentos', ['financeiro']],
  ['notas.conferir', 'Conferência', 'Conferir ou rejeitar notas fiscais', ['financeiro']],
  ['devolucoes.confirmar', 'Conferência', 'Confirmar devoluções', ['financeiro']],
  ['prestacoes.aprovar', 'Conferência', 'Aprovar ou devolver prestações', ['financeiro']],
  ['prestacoes.conciliar', 'Conferência', 'Conciliar e reabrir jogos', ['financeiro']],
  ['emails.ver', 'Integrações', 'Ver a central de e-mails', ['financeiro', 'logistica']],
  ['documentos.ver', 'Integrações', 'Ver documentos do Google Drive', ['financeiro', 'logistica']],
  ['integracoes.conectar', 'Integrações', 'Conectar o próprio e-mail e Drive', ['financeiro', 'logistica']],
  ['cartoes.lancar', 'Cadastro', 'Lançar compras no cartão de crédito', ['logistica']],
  ['cartoes.conferir', 'Conferência', 'Conferir compras no cartão de crédito', ['financeiro']],
  ['usuarios.gerenciar', 'Administração', 'Gerenciar usuários e permissões', []],
].map(([id, grupo, descricao, perfis], ordem) => ({ id, grupo, descricao, ordem, perfis: [...perfis, 'admin'] }));

export const PERFIS = [{ id: 'financeiro', nome: 'Financeiro' }, { id: 'logistica', nome: 'Logística' }, { id: 'admin', nome: 'Administrador' }];
export const CATEGORIAS = ['Hospedagem', 'Alimentação', 'Transporte terrestre', 'Passagens', 'Diárias', 'Material esportivo', 'Saúde e fisioterapia', 'Taxas e credenciamento', 'Outros'];
export const FORMAS_PAGAMENTO = ['PIX', 'TED', 'Cartão', 'Dinheiro', 'Boleto'];
export const FORMAS_DEVOLUCAO = ['PIX', 'TED', 'Depósito', 'Dinheiro'];

const soma = (l, f) => l.reduce((t, x) => t + f(x), 0);
export const valorAdto = a => soma(a.itens, i => i.quantidade * i.valor_unitario);

/** Junta os movimentos de cada operação e calcula saldo, etapas e pendências. */
export function montar(d, hoje) {
  const por = (l, k) => { const m = new Map(); for (const x of l) { if (!m.has(x[k])) m.set(x[k], []); m.get(x[k]).push(x); } return m; };
  const itens = por(d.itens, 'adiantamento_id'), ad = por(d.adiantamentos, 'operacao_id'), no = por(d.notas, 'operacao_id'),
    de = por(d.despesas, 'operacao_id'), pa = por(d.pagamentos, 'operacao_id'), dv = por(d.devolucoes, 'operacao_id'), ca = por(d.cartoes || [], 'operacao_id'), porNota = por(d.despesas.filter(x => x.nota_id), 'nota_id');
  return d.operacoes.map(o => {
    const op = { ...o, titulo: `CAM x ${o.sigla}` };
    op.adiantamentos = (ad.get(o.id) || []).map(a => { const x = { ...a, itens: itens.get(a.id) || [] }; x.valor = valorAdto(x); return x; });
    op.notas = (no.get(o.id) || []).map(n => { const usado = soma(porNota.get(n.id) || [], x => x.valor); return { ...n, usado, divergencia: n.valor - usado }; });
    op.despesas = de.get(o.id) || []; op.pagamentos = pa.get(o.id) || []; op.devolucoes = dv.get(o.id) || []; op.cartoes = ca.get(o.id) || []; // cartão fica fora do saldo do adiantamento
    op.adiantado = soma(op.adiantamentos.filter(a => a.status === 'liberado'), a => a.valor);
    op.comprovado = soma(op.despesas, x => x.valor);
    op.pago = soma(op.pagamentos, x => x.valor);
    op.devolvido = soma(op.devolucoes.filter(x => x.status === 'confirmada'), x => x.valor);
    op.saldo = op.adiantado - op.comprovado - op.devolvido;
    op.jogado = o.data_jogo < hoje;
    op.checagem = checar(op);
    const e = { aberta: 1, devolvida: 1, enviada: 2, aprovada: 3, conciliada: 4 }[o.status];
    op.etapa = e === 1 && !op.adiantado && !op.despesas.length ? 0 : e; // 0 preparação … 4 conciliada
    return op;
  }).sort((a, b) => a.data_jogo < b.data_jogo ? -1 : 1);
}
export const ETAPAS = ['Preparação', 'Lançamento', 'Conferência', 'Aprovada', 'Conciliada'];

function checar(op) {
  const n = (l, f) => l.filter(f).length;
  const semConf = n(op.notas, x => x.status === 'pendente'), rej = n(op.notas, x => x.status === 'rejeitada'),
    div = n(op.notas, x => x.divergencia !== 0), adP = n(op.adiantamentos, a => ['solicitado', 'aprovado'].includes(a.status)), devP = n(op.devolucoes, x => x.status === 'registrada');
  const pl = (q, s, p) => `${q} ${q === 1 ? s : p}`;
  return [
    { id: 'adto', texto: 'Adiantamento liberado', ok: op.adiantado > 0 && !adP, nota: adP ? pl(adP, 'aguardando o Financeiro', 'aguardando o Financeiro') : op.adiantado ? '' : 'Nada liberado' },
    { id: 'desp', texto: 'Despesas lançadas', ok: op.despesas.length > 0, nota: op.despesas.length ? pl(op.despesas.length, 'lançamento', 'lançamentos') : 'Nenhuma ainda' },
    { id: 'notas', texto: 'Notas fiscais conferidas', ok: op.notas.length > 0 && !semConf && !rej, nota: rej ? pl(rej, 'rejeitada', 'rejeitadas') : semConf ? pl(semConf, 'sem conferência', 'sem conferência') : op.notas.length ? '' : 'Nenhuma nota' },
    { id: 'valores', texto: 'Notas batem com as despesas', ok: op.notas.length > 0 && !div, nota: div ? pl(div, 'nota com diferença', 'notas com diferença') : '' },
    { id: 'pag', texto: 'Pagamentos cobrem as despesas', ok: op.despesas.length > 0 && op.pago === op.comprovado, nota: op.pago === op.comprovado ? '' : `Diferença de ${reais(op.comprovado - op.pago)}` },
    { id: 'dev', texto: 'Devoluções confirmadas', ok: !devP && op.saldo <= 0 && op.despesas.length > 0, nota: devP ? pl(devP, 'aguardando confirmação', 'aguardando confirmação') : op.saldo > 0 && op.despesas.length ? `Falta devolver ${reais(op.saldo)}` : '' },
    { id: 'saldo', texto: 'Saldo zerado', ok: op.saldo === 0 && op.despesas.length > 0, nota: op.saldo ? reais(op.saldo) : '' },
  ];
}

/** O que está parado e com quem. nivel: 'erro' trava o fluxo, 'aviso' pede ação. */
export function pendencias(ops, hoje) {
  const l = [], add = (op, area, nivel, texto, aba, valor) => l.push({ id: `${op.id}-${l.length}`, op, area, nivel, texto, aba, valor });
  for (const op of ops) {
    if (op.status === 'conciliada') continue;
    for (const a of op.adiantamentos) {
      if (a.status === 'solicitado') add(op, 'financeiro', 'aviso', 'Aprovar adiantamento', 'adiantamento', a.valor);
      if (a.status === 'aprovado') add(op, 'financeiro', 'aviso', 'Liberar adiantamento aprovado', 'adiantamento', a.valor);
      if (a.status === 'recusado') add(op, 'logistica', 'erro', 'Adiantamento recusado, revisar composição', 'adiantamento', a.valor);
    }
    const pend = op.notas.filter(n => n.status === 'pendente'), rej = op.notas.filter(n => n.status === 'rejeitada'), dev = op.devolucoes.filter(x => x.status === 'registrada');
    if (op.status === 'enviada' && pend.length) add(op, 'financeiro', 'aviso', `Conferir ${pend.length} ${pend.length === 1 ? 'nota fiscal' : 'notas fiscais'}`, 'notas', soma(pend, n => n.valor));
    if (op.status === 'enviada' && !pend.length && !rej.length) add(op, 'financeiro', 'aviso', 'Aprovar prestação', 'conciliacao', op.comprovado);
    if (rej.length) add(op, 'logistica', 'erro', `Corrigir ${rej.length} ${rej.length === 1 ? 'nota rejeitada' : 'notas rejeitadas'}`, 'notas', soma(rej, n => n.valor));
    else if (op.status === 'devolvida') add(op, 'logistica', 'erro', 'Ajustar e reenviar prestação', 'conciliacao', op.comprovado);
    if (dev.length) add(op, 'financeiro', 'aviso', 'Confirmar devolução', 'devolucoes', soma(dev, x => x.valor));
    if (op.devolucoes.some(x => x.status === 'recusada')) add(op, 'logistica', 'erro', 'Corrigir devolução recusada', 'devolucoes');
    if (op.status === 'aprovada' && !dev.length) {
      if (op.saldo > 0) add(op, 'logistica', 'aviso', 'Devolver saldo do adiantamento', 'devolucoes', op.saldo);
      else add(op, 'financeiro', 'aviso', op.saldo ? 'Conciliar com parecer' : 'Conciliar, saldo zerado', 'conciliacao', Math.abs(op.saldo) || op.adiantado);
    }
    if (op.status === 'aberta' && op.jogado) {
      const dias = difDias(op.data_jogo, hoje);
      add(op, 'logistica', dias > 5 ? 'erro' : 'aviso', `Enviar prestação, jogo há ${dias} ${dias === 1 ? 'dia' : 'dias'}`, 'despesas', op.saldo);
    }
    if (op.status === 'aberta' && !op.jogado && !op.adiantamentos.some(a => a.status !== 'recusado')) add(op, 'logistica', 'aviso', 'Compor adiantamento da viagem', 'adiantamento');
  }
  return l.sort((a, b) => (a.nivel === 'erro' ? 0 : 1) - (b.nivel === 'erro' ? 0 : 1) || (a.op.data_jogo < b.op.data_jogo ? -1 : 1));
}

const f2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const numero = c => f2.format(c / 100);
export const reais = c => `${c < 0 ? '−' : ''}R$ ${f2.format(Math.abs(c) / 100)}`;
/** "1.234,56" ou "1234.5" → centavos (null se não for número) */
export function centavos(t) {
  let s = String(t ?? '').replace(/[R$\s]/g, ''); if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null;
}
export const difDias = (a, b) => Math.round((Date.parse(b + 'T12:00Z') - Date.parse(a + 'T12:00Z')) / 864e5);
export const somaDias = (d, n) => new Date(Date.parse(d + 'T12:00Z') + n * 864e5).toISOString().slice(0, 10);
export const limparCnpj = t => String(t || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
export const formatarCnpj = c => c.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5');
/** Dígitos verificadores do CNPJ, inclusive no formato alfanumérico. */
export function dvCnpj(b12) {
  const dv = s => { let p = 2, t = 0; for (let i = s.length - 1; i >= 0; i--) { t += (s.charCodeAt(i) - 48) * p; p = p === 9 ? 2 : p + 1; } const r = t % 11; return r < 2 ? 0 : 11 - r; };
  const a = dv(b12); return `${a}${dv(b12 + a)}`;
}
export const cnpjValido = c => /^[0-9A-Z]{12}\d{2}$/.test(c) && !/^(.)\1+$/.test(c) && dvCnpj(c.slice(0, 12)) === c.slice(12);
