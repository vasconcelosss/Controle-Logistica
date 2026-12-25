// Cada ação roda dentro da transação do usuário. Não há checagem de perfil aqui: quem recusa é o banco.
import { gerarHash, senhaTemporaria } from './seguranca.js';
import { ErroProvedor } from './integracoes/provedores.js';
import { Erro } from './erro.js';
export { Erro };

const TABELAS = {
  operacao: ['operacoes', ['adversario', 'sigla', 'competicao', 'data_jogo', 'cidade', 'uf', 'estadio', 'saida', 'retorno', 'delegacao', 'centro_custo', 'observacao']],
  nota: ['notas', ['numero', 'fornecedor', 'cnpj', 'emissao', 'valor'], true],
  despesa: ['despesas', ['nota_id', 'categoria', 'descricao', 'data', 'valor', 'justificativa'], true],
  pagamento: ['pagamentos', ['favorecido', 'forma', 'data', 'valor', 'documento'], true],
  devolucao: ['devolucoes', ['forma', 'data', 'valor', 'documento'], true],
  adiantamento: ['adiantamentos', ['descricao', 'responsavel'], true],
  cartao: ['cartao_lancamentos', ['estabelecimento', 'portador', 'final', 'categoria', 'data', 'valor', 'documento'], true],
};
const TRAVADO = 'Este registro está travado nesta etapa ou seu perfil não pode alterá-lo.';

async function salvar(q, tipo, p) {
  const [tabela, campos, filho] = TABELAS[tipo];
  const usados = campos.filter(c => p[c] !== undefined), v = usados.map(c => p[c] === '' && ['saida', 'retorno', 'delegacao', 'nota_id'].includes(c) ? null : p[c]);
  if (p.id) {
    const r = await q(`update ${tabela} set ${usados.map((c, i) => `${c} = $${i + 1}`).join(', ')} where id = $${v.length + 1} returning id`, [...v, p.id]);
    if (!r.rows.length) throw new Erro(409, TRAVADO); return p.id;
  }
  if (filho) { usados.push('operacao_id'); v.push(p.operacao_id); }
  return (await q(`insert into ${tabela} (${usados.join(', ')}) values (${v.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, v)).rows[0].id;
}
const funcao = (nome, ...args) => async (q, p) => { await q(`select ${nome}(${args.map((_, i) => `$${i + 1}`).join(', ')})`, args.map(a => p[a] ?? null)); };

export const ACOES = {
  'adiantamento.salvar': async (q, p) => {
    const id = await salvar(q, 'adiantamento', p);
    await q('delete from adiantamento_itens where adiantamento_id = $1', [id]);
    for (const i of p.itens || []) await q('insert into adiantamento_itens (adiantamento_id, categoria, descricao, quantidade, valor_unitario) values ($1, $2, $3, $4, $5)', [id, i.categoria, i.descricao || '', i.quantidade, i.valor_unitario]);
    if (p.solicitar) await q('select adiantamento_solicitar($1)', [id]);
    return { id };
  },
  'adiantamento.solicitar': funcao('adiantamento_solicitar', 'id'),
  'adiantamento.decidir': funcao('adiantamento_decidir', 'id', 'ok', 'motivo'),
  'adiantamento.liberar': funcao('adiantamento_liberar', 'id', 'data', 'documento'),
  'nota.conferir': funcao('nota_conferir', 'id', 'ok', 'motivo'),
  'devolucao.confirmar': funcao('devolucao_confirmar', 'id', 'ok', 'motivo'),
  'cartao.conferir': funcao('cartao_conferir', 'id', 'ok', 'motivo'),
  'email.conferir': funcao('email_conferir', 'id', 'status', 'categoria', 'operacao_id', 'fornecedor', 'valor', 'pedido_sap'),
  'documento.conferir': funcao('documento_conferir', 'id', 'status', 'categoria', 'operacao_id', 'fornecedor', 'valor'),
  'vinculo.decidir': funcao('vinculo_decidir', 'id', 'ok'),
  'vinculo.registrar': funcao('vincular_registro', 'email_id', 'documento_id', 'tipo', 'registro_id'),
  'prestacao.enviar': funcao('prestacao_enviar', 'id'),
  'prestacao.devolver': funcao('prestacao_devolver', 'id', 'motivo'),
  'prestacao.aprovar': funcao('prestacao_aprovar', 'id'),
  'prestacao.conciliar': funcao('prestacao_conciliar', 'id', 'parecer'),
  'prestacao.reabrir': funcao('prestacao_reabrir', 'id', 'motivo'),
  'permissao.definir': funcao('permissao_definir', 'perfil', 'permissao', 'ativa'),
  'usuario.salvar': async (q, p) => {
    const senha = p.id ? null : senhaTemporaria();
    const { rows } = await q('select usuario_salvar($1, $2, $3, $4, $5, $6) as id', [p.id ?? null, p.nome, p.email, p.perfil_id, p.ativo ?? true, senha && await gerarHash(senha)]);
    return { id: rows[0].id, senha };
  },
  'usuario.redefinir': async (q, p) => { const senha = senhaTemporaria(); await q('select usuario_redefinir_senha($1, $2)', [p.id, await gerarHash(senha)]); return { senha }; },
};
for (const t of Object.keys(TABELAS)) {
  ACOES[`${t}.salvar`] ??= async (q, p) => ({ id: await salvar(q, t, p) });
  ACOES[`${t}.excluir`] = async (q, p) => { if (!(await q(`delete from ${TABELAS[t][0]} where id = $1 returning id`, [p.id])).rows.length) throw new Erro(409, TRAVADO); };
}

export async function lerTudo(q, uid) {
  const r = async s => (await q(s)).rows;
  const eu = (await q('select id, nome, email, perfil_id, trocar_senha from usuarios where id = $1', [uid])).rows[0];
  eu.permissoes = (await q('select permissao_id from perfil_permissoes where perfil_id = $1', [eu.perfil_id])).rows.map(x => x.permissao_id);
  const d = {
    eu,
    operacoes: await r('select * from operacoes'), adiantamentos: await r('select * from adiantamentos order by id'), itens: await r('select * from adiantamento_itens order by id'),
    notas: await r("select n.*, case when a.nota_id is null then null else json_build_object('nome', a.nome, 'tipo', a.tipo, 'tamanho', a.tamanho) end as anexo from notas n left join anexos a on a.nota_id = n.id order by n.id"),
    despesas: await r('select * from despesas order by data, id'), pagamentos: await r('select * from pagamentos order by data, id'), devolucoes: await r('select * from devolucoes order by data, id'), cartoes: await r('select * from cartao_lancamentos order by data, id'),
    contas: await r("select c.id, c.provedor, c.endereco, c.status, c.erro, c.historico_ate, c.historico_fim, c.ultima_sincronizacao, (select max(s.inicio) from sincronizacoes s where s.conta_id = c.id and s.origem = 'automatica') as ultima_automatica from contas_conectadas c where c.status <> 'desconectada'"),
    historico: await r('select * from historico order by em desc, id desc limit 3000'),
  };
  if (eu.permissoes.includes('usuarios.gerenciar')) {
    d.usuarios = await r('select id, nome, email, perfil_id, ativo, ultimo_acesso from usuarios order by nome');
    d.permissoes = await r('select * from permissoes order by ordem'); d.perfil_permissoes = await r('select * from perfil_permissoes');
  }
  return d;
}

export function traduzirErro(e) {
  if (e instanceof Erro) return [e.codigo, e.message];
  if (e instanceof ErroProvedor) return [502, e.message];
  switch (e.code) {
    case 'P0001': return [400, e.message];
    case '42501': return [403, /permissão/.test(e.message) ? e.message : 'Seu perfil não tem permissão para esta ação, ou a prestação está travada nesta etapa.'];
    case '23505': return [409, e.constraint === 'nota_unica' || /nota_unica/.test(e.message) ? 'Já existe uma nota com este número e CNPJ.' : /email/.test(e.message) ? 'Já existe um usuário com este e-mail.' : 'Registro duplicado.'];
    case '23503': return [409, 'Há registros ligados a este. Remova as despesas vinculadas antes de excluir a nota.'];
    case '23514': return [400, /despesa_comprovada/.test(e.message) ? 'Vincule uma nota fiscal ou justifique a despesa sem nota.' : 'Confira os campos: há um valor fora do permitido.'];
    case '23502': case '22P02': case '22007': case '22008': case '22003': case '22001': return [400, 'Confira os campos: há um dado inválido ou faltando.'];
  }
  return null;
}
