// Motor de sincronização. Roda igual no servidor Node e na Edge Function do Supabase.
// Cada execução tem um prazo; o que faltar continua na próxima, a partir do ponto gravado no banco.
import { acharPalavras, cruzar, lerDocumento, lerEmail } from '../../shared/leitura.js';
import { ErroProvedor } from './provedores.js';
const iso = (d, ms = 0) => new Date(new Date(d).getTime() + ms).toISOString(), LIMITE_PDF = 6 * 1024 * 1024;

async function textoPdf(resposta) {
  const n = Number(resposta.headers.get('content-length')); if (n > LIMITE_PDF) { await resposta.body?.cancel(); return ''; }
  const b = new Uint8Array(await resposta.arrayBuffer()); if (b.length > LIMITE_PDF || String.fromCharCode(...b.subarray(0, 5)) !== '%PDF-') return '';
  const { extractText, getDocumentProxy } = await import('unpdf'), pdf = await getDocumentProxy(b);
  try { const { text } = await extractText(pdf, { mergePages: false }); return text.slice(0, 4).join('\n').slice(0, 20000); } finally { await pdf.destroy?.(); }
}
const inserir = async (q, tabela, o, conflito) => { const c = Object.keys(o); return (await q(`insert into ${tabela} (${c.join(', ')}) values (${c.map((_, i) => `$${i + 1}`).join(', ')}) on conflict ${conflito} returning id`, Object.values(o))).rows[0]?.id; };
/** Marca como lido antes de abrir: um PDF que derrube a execução não trava a fila. Falha passageira do provedor devolve o item para a próxima vez. */
async function lerPdf(q, tabela, id, baixar) {
  await q(`update ${tabela} set lido = true where id = $1`, [id]);
  try { return await textoPdf(await baixar()); } catch (e) { if (e.reconectar || e.status === 429 || e.status >= 500 || e.name === 'TimeoutError') { await q(`update ${tabela} set lido = false where id = $1`, [id]); throw e; } return ''; }
}
/** Os jogos e fornecedores já cadastrados ajudam a reconhecer o que o e-mail cita. */
async function contexto(q, cnpjsProprios) {
  return { cnpjsProprios, ops: (await q("select id, sigla, adversario, competicao, centro_custo, to_char(data_jogo, 'YYYY-MM-DD') as data_jogo from operacoes")).rows, fornecedores: (await q('select distinct fornecedor from notas')).rows.map(r => r.fornecedor) };
}

/** deps: { db, provedores, cofre, cnpjsProprios }. Devolve { novos, lidos, completa, erro } ou null se já houver uma em andamento. */
export async function sincronizarConta(deps, contaId, { origem = 'automatica', prazoMs = 25e3 } = {}) {
  const { db, provedores, cofre, cnpjsProprios = [] } = deps, q = db.consulta, prazo = Date.now() + prazoMs, sobra = (ms = 0) => Date.now() + ms < prazo;
  const conta = (await q("update contas_conectadas c set travada_ate = now() + ($2 || ' milliseconds')::interval where id = $1 and status <> 'desconectada' and segredo is not null and (travada_ate is null or travada_ate < now()) and exists (select 1 from usuarios u where u.id = c.usuario_id and u.ativo) returning *", [contaId, String(prazoMs + 90e3)])).rows[0];
  if (!conta) return null;
  const sid = (await q('insert into sincronizacoes (conta_id, origem) values ($1, $2) returning id', [contaId, origem])).rows[0].id, r = { lidos: 0, novos: 0, completa: false, erro: null, reconectar: false };
  try {
    const prov = provedores[conta.provedor]; if (!prov) throw new ErroProvedor('Esta integração não está configurada no servidor.');
    const dono = `${conta.usuario_id}:${conta.provedor}`, cli = prov.abrir({ autorizacao: cofre.abrir(conta.segredo, dono), guardar: t => q('update contas_conectadas set segredo = $2 where id = $1', [contaId, cofre.fechar(t, dono)]) });
    const ctx = await contexto(q, cnpjsProprios);
    r.completa = await (conta.provedor === 'microsoft' ? correio : drive)({ q, db, conta, cli, ctx, r, prazo, sobra });
    if (sobra()) { await religar(q, conta.id, ctx); await sugerir(q, conta.usuario_id); }
  } catch (e) {
    if (!(e instanceof ErroProvedor)) console.error('sincronização', contaId, e.message);
    r.erro = e instanceof ErroProvedor ? e.message : 'A sincronização parou por uma falha inesperada. Ela continua do mesmo ponto na próxima vez.'; r.reconectar = !!e.reconectar;
  }
  await q('update sincronizacoes set fim = now(), lidos = $2, novos = $3, completa = $4, erro = $5 where id = $1', [sid, r.lidos, r.novos, r.completa, r.erro]);
  await q("update contas_conectadas set travada_ate = null, erro = $2, status = case when status = 'desconectada' then status when $3 then 'reconectar' when $2::text is null then 'ativa' else status end, ultima_sincronizacao = case when $2::text is null then now() else ultima_sincronizacao end where id = $1", [contaId, r.erro, r.reconectar]);
  return r;
}

async function correio({ q, db, conta, cli, ctx, r, prazo, sobra }) {
  const guardar = async m => {
    if (!acharPalavras(m.assunto, m.corpo).length) return;
    if ((await q('select 1 from emails where conta_id = $1 and internet_id = $2', [conta.id, m.internet_id])).rows.length) return;
    const { tem_anexos, rascunho, pasta, ...e } = m, anexos = tem_anexos ? await cli.anexos(m.mensagem_id) : [], { destinatarios, ...resto } = e, lido = lerEmail({ ...e, anexos }, ctx);
    // e-mail e anexos entram juntos: uma queda no meio não deixa e-mail sem os anexos dele
    await db.transacao(async q => {
      const id = await inserir(q, 'emails', { ...resto, corpo: resto.corpo.slice(0, 120000), assunto: resto.assunto.slice(0, 1000), destinatarios: JSON.stringify(destinatarios), conta_id: conta.id, ...lido }, 'on constraint email_unico do nothing'); if (!id) return;
      r.novos++; for (const a of anexos) await inserir(q, 'email_anexos', { email_id: id, ...a, lido: !/pdf/i.test(a.tipo + a.nome) }, '(email_id, anexo_id) do nothing');
    });
  };
  // 1. mensagens novas, da última leitura para cá (com uma hora de folga)
  let emDia = false;
  for await (const p of cli.mensagens({ desde: iso(conta.novos_ate, -36e5), prazo })) {
    for (const m of p.itens) await guardar(m); r.lidos += p.lidos; emDia = p.fim;
    if (p.ultimo) await q('update contas_conectadas set novos_ate = greatest(novos_ate, $2::timestamptz) where id = $1', [conta.id, p.ultimo]); if (!sobra()) break;
  }
  if (!emDia) return false;
  // 2. histórico, de trás para a frente, até a primeira mensagem da caixa
  let fim = conta.historico_fim;
  if (!fim) for await (const p of cli.mensagens({ ate: iso(conta.historico_ate), antigas: true, prazo })) {
    for (const m of p.itens) await guardar(m); r.lidos += p.lidos; fim = p.fim;
    await q('update contas_conectadas set historico_ate = coalesce($2::timestamptz, historico_ate), historico_fim = $3 where id = $1', [conta.id, p.ultimo || null, p.fim]); if (!sobra()) break;
  }
  // 3. leitura dos PDFs anexados
  while (fim && sobra(4e3)) {
    const l = (await q('select a.id, a.anexo_id, a.nome, e.mensagem_id, e.recebido_em from email_anexos a join emails e on e.id = a.email_id where e.conta_id = $1 and not a.lido order by e.recebido_em desc limit 10', [conta.id])).rows; if (!l.length) return true;
    for (const a of l) {
      if (!sobra()) return false;
      const texto = await lerPdf(q, 'email_anexos', a.id, () => cli.baixarAnexo(a.mensagem_id, a.anexo_id)), d = lerDocumento({ nome: a.nome, tipo: 'application/pdf', texto, modificado_em: iso(a.recebido_em) }, ctx);
      await q('update email_anexos set lido = true, notas = $2, cnpj = $3, valor = $4, fornecedor = $5 where id = $1', [a.id, d.notas, d.cnpj, d.valor, d.fornecedor]);
    }
  }
  return false;
}

async function drive({ q, conta, cli, ctx, r, prazo, sobra }) {
  const guardar = async f => {
    const { despesa, valor, notas, cnpj, acps, ...l } = lerDocumento(f, ctx), pdf = /pdf|google-apps\.(document|spreadsheet)/.test(f.tipo);
    // arquivo já conhecido: atualiza só os dados do Drive e preserva o que a pessoa conferiu
    const v = Object.values({ conta_id: conta.id, ...f, categoria: l.categoria, certeza: l.certeza, planilha: l.planilha, despesa, fornecedor: l.fornecedor, valor, notas, cnpj, acps, operacao_id: l.operacao_id, jogo_citado: l.jogo_citado, lido: !pdf });
    const c = ['conta_id', ...Object.keys(f), 'categoria', 'certeza', 'planilha', 'despesa', 'fornecedor', 'valor', 'notas', 'cnpj', 'acps', 'operacao_id', 'jogo_citado', 'lido'];
    const x = (await q(`insert into documentos as d (${c.join(', ')}) values (${c.map((_, i) => `$${i + 1}`).join(', ')}) on conflict on constraint documento_unico do update set nome = excluded.nome, tamanho = excluded.tamanho, assinatura = excluded.assinatura, link = excluded.link, modificado_em = excluded.modificado_em, lido = d.lido and d.assinatura is not distinct from excluded.assinatura and (d.modificado_em = excluded.modificado_em or d.assinatura is not null) returning (xmax = 0) as novo`, v)).rows[0];
    if (x?.novo) r.novos++;
  };
  const ini = new Date().toISOString();
  for await (const p of cli.arquivos({ desde: iso(conta.novos_ate, -36e5), prazo })) { for (const f of p.itens) await guardar(f); r.lidos += p.lidos; if (p.fim) await q('update contas_conectadas set novos_ate = $2 where id = $1', [conta.id, ini]); else if (!sobra()) return false; }
  let fim = conta.historico_fim, marca = conta.historico_marca;
  while (!fim) {
    try {
      for await (const p of cli.arquivos({ ate: iso(conta.historico_ate), marca, prazo })) { for (const f of p.itens) await guardar(f); r.lidos += p.lidos; fim = p.fim; await q('update contas_conectadas set historico_marca = $2, historico_fim = $3 where id = $1', [conta.id, p.marca, p.fim]); if (!fim && !sobra()) return false; }
    } catch (e) { if (!(marca && e.status === 400)) throw e; marca = null; } // a marca de página do Google expira: recomeça, e a chave única evita repetição
  }
  while (sobra(4e3)) {
    const l = (await q('select id, arquivo_id, nome, tipo, tamanho, modificado_em, status from documentos where conta_id = $1 and not lido order by modificado_em desc limit 10', [conta.id])).rows; if (!l.length) return true;
    for (const a of l) {
      if (!sobra()) return false;
      const texto = a.tamanho > LIMITE_PDF ? '' : await lerPdf(q, 'documentos', a.id, () => cli.baixar(a.arquivo_id, a.tipo)), d = lerDocumento({ ...a, texto, modificado_em: iso(a.modificado_em) }, ctx);
      await q("update documentos set lido = true, notas = $2, cnpj = $3, acps = $4, categoria = case when status = 'novo' then $5 else categoria end, certeza = $6, despesa = $7, fornecedor = case when status = 'novo' then $8 else fornecedor end, valor = case when status = 'novo' then $9 else valor end, operacao_id = case when status = 'novo' then $10 else operacao_id end, jogo_citado = $11 where id = $1", [a.id, d.notas, d.cnpj, d.acps, d.categoria, d.certeza, d.despesa, d.fornecedor, d.valor, d.operacao_id, d.jogo_citado]);
    }
  }
  return false;
}

/** Um jogo cadastrado depois do e-mail ainda é reconhecido, enquanto o item não foi conferido. */
async function religar(q, conta, ctx) {
  for (const [t, ler, campos] of [['emails', x => lerEmail({ ...x, remetente_email: '', recebido_em: iso(x.quando) }, ctx), 'assunto, corpo, recebido_em as quando'], ['documentos', x => lerDocumento({ nome: x.nome, tipo: '', modificado_em: iso(x.quando) }, ctx), 'nome, modificado_em as quando']])
    for (const x of (await q(`select id, ${campos} from ${t} where conta_id = $1 and status = 'novo' and operacao_id is null and jogo_citado is not null order by id desc limit 300`, [conta])).rows) { const o = ler(x).operacao_id; if (o) await q(`update ${t} set operacao_id = $2 where id = $1 and status = 'novo'`, [x.id, o]); }
}

/** Sugere pares e-mail ↔ documento e e-mail/documento ↔ registro já lançado, sempre dentro das contas da mesma pessoa. */
export async function sugerir(q, usuarioId) {
  const meu = 'conta_id in (select id from contas_conectadas where usuario_id = $1)';
  const es = (await q(`select e.id, e.categoria, e.fornecedor, e.valor, e.cnpj, e.acps, e.notas, e.operacao_id, coalesce((select json_agg(json_build_object('notas', a.notas, 'cnpj', a.cnpj, 'valor', a.valor, 'fornecedor', a.fornecedor)) from email_anexos a where a.email_id = e.id and a.lido), '[]') as anexos from emails e where e.${meu} and e.status <> 'descartado' and e.categoria <> 'outros' order by e.recebido_em desc limit 3000`, [usuarioId])).rows;
  const ds = (await q(`select id, categoria, fornecedor, valor, cnpj, acps, notas, operacao_id from documentos where ${meu} and status <> 'descartado' order by modificado_em desc limit 3000`, [usuarioId])).rows;
  const ns = (await q('select id, operacao_id, fornecedor, cnpj, valor, numero from notas')).rows.map(n => ({ ...n, notas: [n.numero.replace(/^0+(?=\d)/, '')], acps: [] }));
  const ads = (await q("select a.id, a.operacao_id, a.documento, (select sum(i.quantidade * i.valor_unitario)::bigint from adiantamento_itens i where i.adiantamento_id = a.id) as valor from adiantamentos a where a.status <> 'rascunho'")).rows.map(a => ({ ...a, acps: /(\d{2,7})/.exec(a.documento || '')?.slice(1) || [], notas: [], cnpj: null, fornecedor: null }));
  let n = 0; const por = async (o, c) => { const id = await inserir(q, 'vinculos', { ...o, pontos: c.pontos, motivos: c.motivos }, 'on constraint vinculo_unico do nothing'); if (id) n++; };
  const melhor = (a, l) => { const m = l.map(b => [b, cruzar(a, b)]).filter(x => x[1].sugere).sort((x, y) => y[1].pontos - x[1].pontos); return m.filter(x => x[1].pontos >= m[0][1].pontos - 15).slice(0, 4); };
  const junto = (e, b) => [e, ...e.anexos.map(a => ({ ...e, ...a, acps: e.acps, operacao_id: e.operacao_id, notas: a.notas || [], fornecedor: a.fornecedor || e.fornecedor }))].map(x => cruzar(x, b)).sort((x, y) => y.pontos - x.pontos)[0];
  const melhorE = (e, l) => { const m = l.map(b => [b, junto(e, b)]).filter(x => x[1].sugere).sort((x, y) => y[1].pontos - x[1].pontos); return m.filter(x => x[1].pontos >= m[0][1].pontos - 15).slice(0, 6); };
  for (const e of es) { for (const [d, c] of melhorE(e, ds)) await por({ email_id: e.id, documento_id: d.id }, c); for (const [x, c] of melhorE(e, ns)) await por({ email_id: e.id, nota_id: x.id }, c); if (e.categoria !== 'cartao') for (const [x, c] of melhorE(e, ads)) await por({ email_id: e.id, adiantamento_id: x.id }, c); }
  for (const d of ds) for (const [x, c] of melhor(d, ns)) await por({ documento_id: d.id, nota_id: x.id }, c);
  return n;
}

export async function sincronizarTodas(deps, { prazoMs = 100e3 } = {}) {
  const fim = Date.now() + prazoMs, r = [];
  for (const c of (await deps.db.consulta("select id from contas_conectadas where status = 'ativa' and segredo is not null order by ultima_sincronizacao nulls first")).rows) { const sobra = fim - Date.now(); if (sobra < 5e3) break; const x = await sincronizarConta(deps, c.id, { origem: 'automatica', prazoMs: Math.min(sobra, 60e3) }); if (x) r.push({ conta: c.id, lidos: x.lidos, novos: x.novos, completa: x.completa, falhou: !!x.erro }); }
  return r;
}
