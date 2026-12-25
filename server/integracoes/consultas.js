// Leituras da central. Rodam como o usuário logado: quem decide o que aparece é o banco (RLS).
const sem = c => `translate(lower(${c}), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn')`;
const POR = 50;
export async function listar(q, tipo, f) {
  const em = tipo === 'emails', data = em ? 'x.recebido_em' : 'x.modificado_em', w = [], v = [], por = (s, ...p) => { let i = v.length; v.push(...p); w.push(s.replace(/\?/g, () => `$${++i}`)); };
  const like = t => `%${t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\\%_]/g, '\\$&')}%`;
  if (f.texto) por(`(${(em ? ['x.assunto', 'x.corpo', "x.remetente_nome || ' ' || x.remetente_email"] : ['x.nome', "coalesce(x.proprietario, '')"]).map(c => `${sem(c)} like ?`).join(' or ')} or ? = any(x.notas || x.acps${em ? " || coalesce(x.pedido_sap, '')" : ''}))`, ...Array(em ? 3 : 2).fill(like(f.texto)), f.texto.trim());
  if (f.fornecedor) por(`${sem("coalesce(x.fornecedor, '')")} like ?`, like(f.fornecedor));
  if (f.de) por(`(${data} at time zone 'America/Sao_Paulo')::date >= ?::date`, f.de); if (f.ate) por(`(${data} at time zone 'America/Sao_Paulo')::date <= ?::date`, f.ate);
  if (f.jogo) por('x.operacao_id = ?', Number(f.jogo));
  if (['novo', 'conferido', 'descartado'].includes(f.status)) por('x.status = ?', f.status); else if (f.status !== 'todos') w.push("x.status <> 'descartado'");
  const base = w.length ? 'where ' + w.join(' and ') : '', cont = (await q(`select categoria, count(*)::int as n from ${tipo} x ${base} group by 1`, v)).rows;
  const cat = f.categoria && /^[a-z]+$/.test(f.categoria) ? (v.push(f.categoria), `${base ? base + ' and' : 'where'} x.categoria = $${v.length}`) : base, pag = Math.max(0, Math.min(1000, Number(f.pagina) || 0));
  const campos = em ? "x.id, x.remetente_nome, x.remetente_email, x.assunto, x.recebido_em, x.categoria, x.certeza, x.fornecedor, x.valor, x.valor_certo, x.pedido_sap, x.acps, x.operacao_id, x.jogo_citado, x.status, (select count(*)::int from email_anexos a where a.email_id = x.id) as anexos, (select count(*)::int from vinculos k where k.email_id = x.id and k.status = 'sugerido') as sugestoes"
    : "x.id, x.nome, x.tipo, x.tamanho, x.proprietario, x.modificado_em, x.categoria, x.certeza, x.planilha, x.despesa, x.fornecedor, x.valor, x.notas, x.operacao_id, x.jogo_citado, x.status, (select min(y.nome) from documentos y where y.assinatura = x.assinatura and y.id < x.id) as copia_de, (select count(*)::int from vinculos k where k.documento_id = x.id and k.status = 'sugerido') as sugestoes";
  return { itens: (await q(`select ${campos} from ${tipo} x ${cat} order by ${data} desc, x.id desc limit ${POR} offset ${pag * POR}`, v)).rows, contagem: Object.fromEntries(cont.map(c => [c.categoria, c.n])), total: cont.filter(c => !f.categoria || c.categoria === f.categoria).reduce((s, c) => s + c.n, 0), por: POR };
}
export async function abrirItem(q, tipo, id) {
  const em = tipo === 'emails', x = (await q(em ? "select x.*, minha_conta(conta_id) as meu, coalesce((select json_agg(json_build_object('id', a.id, 'nome', a.nome, 'tipo', a.tipo, 'tamanho', a.tamanho, 'notas', a.notas, 'cnpj', a.cnpj, 'valor', a.valor, 'fornecedor', a.fornecedor) order by a.id) from email_anexos a where a.email_id = x.id), '[]') as anexos from emails x where id = $1"
    : 'select x.*, minha_conta(conta_id) as meu, (select min(y.nome) from documentos y where y.assinatura = x.assinatura and y.id < x.id) as copia_de from documentos x where id = $1', [id])).rows[0];
  if (!x) return null; delete x.mensagem_id; delete x.arquivo_id; delete x.conversa_id; delete x.internet_id;
  x.vinculos = (await q(`select k.id, k.status, k.pontos, k.motivos, k.email_id, k.documento_id, k.nota_id, k.adiantamento_id, k.pagamento_id, k.devolucao_id, k.cartao_id,
    coalesce(e.assunto, d.nome, 'Nota nº ' || n.numero || ', ' || n.fornecedor, 'Adiantamento: ' || a.descricao, 'Pagamento a ' || p.favorecido, 'Devolução por ' || v.forma, 'Cartão: ' || c.estabelecimento) as titulo, coalesce(e.valor, d.valor, n.valor, p.valor, v.valor, c.valor) as valor
    from vinculos k left join emails e on e.id = k.email_id and ${em ? 'false' : 'true'} left join documentos d on d.id = k.documento_id and ${em ? 'true' : 'false'} left join notas n on n.id = k.nota_id left join adiantamentos a on a.id = k.adiantamento_id left join pagamentos p on p.id = k.pagamento_id left join devolucoes v on v.id = k.devolucao_id left join cartao_lancamentos c on c.id = k.cartao_id
    where ${em ? 'k.email_id' : 'k.documento_id'} = $1 and k.status <> 'recusado' order by k.status, k.pontos desc`, [id])).rows;
  return x;
}
