// Central de e-mails e documentos: consulta, conferência e preparo de registros. Usa só componentes e estilos que já existiam.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CATEGORIAS, reais, numero } from '../../shared/regras.js';
import { CATEGORIAS_DOC, CATEGORIAS_EMAIL } from '../../shared/leitura.js';
import { Abas, Busca, Formulario, Icone, Modal, Placar, Tabela, Vazio, data, dataHora, useApp } from './ui.jsx';
import { useMovimentos } from './movimentos.jsx';
import { Cabeca } from './paginas.jsx';
import { api } from './api.js';

const TIPO = {
  emails: { cat: CATEGORIAS_EMAIL, prov: 'microsoft', acao: 'email', titulo: 'E-mails', conta: 'E-mail', conectar: 'Conectar e-mail', texto: 'Mensagens sobre adiantamentos, cartão e prestações de contas.', vazio: 'Nenhum e-mail aqui' },
  documentos: { cat: CATEGORIAS_DOC, prov: 'google', acao: 'documento', titulo: 'Documentos', conta: 'Google Drive', conectar: 'Conectar Google Drive', texto: 'Notas, comprovantes e planilhas encontrados no Google Drive.', vazio: 'Nenhum documento aqui' },
};
const SIT = { novo: ['A conferir', 'alerta'], conferido: ['Conferido', 'ok'], descartado: ['Descartado', 'meio'] };
const Sit = ({ s }) => <span className={`status ${SIT[s][1]}`}><i />{SIT[s][0]}</span>;
const nomeCat = (tipo, c) => TIPO[tipo].cat.find(k => k[0] === c)?.[1];
const tamanho = n => !n ? '' : n > 1048576 ? `${(n / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
const Jogo = ({ x }) => { const o = useApp().ops.find(k => k.id === x.operacao_id); return o ? <span className="cel-jogo"><Placar op={o} /><small>{data(o.data_jogo)}</small></span> : x.jogo_citado ? <small className="motivo">{x.jogo_citado}, sem jogo definido</small> : '–'; };
const RETORNO = { conectado: ['Conta conectada. A primeira busca já começou.', 'ok'], negado: ['A conexão foi cancelada. Nada foi conectado.', 'erro'], falhou: ['Não foi possível conectar a conta. Tente de novo ou fale com o TI.', 'erro'] };

export const Emails = () => <Central tipo="emails" />;
export const Documentos = () => <Central tipo="documentos" />;

function Central({ tipo }) {
  const app = useApp(), { dados, pode, avisar, abrir, ops } = app, T = TIPO[tipo], demo = dados.integracoes?.demo, conta = demo ? null : dados.contas?.find(c => c.provedor === T.prov), podeConectar = pode('integracoes.conectar');
  const [f, setF] = useState({ texto: '', fornecedor: '', de: '', ate: '', status: '', jogo: '', categoria: '' }), [r, setR] = useState(null), [pag, setPag] = useState(0), [indo, setIndo] = useState(false), vivo = useRef(true), pedido = useRef(0);
  const por = (k, v) => { setPag(0); setF(a => ({ ...a, [k]: v })); };
  const carregar = useCallback(async () => {
    const n = ++pedido.current, partes = []; try { for (let i = 0; i <= pag; i++) partes.push(await api.consultar(tipo, { ...f, pagina: i })); } catch (e) { if (n === pedido.current) { avisar(e.message, 'erro'); setR(a => a || { itens: [], contagem: {}, total: 0 }); } return; }
    if (n === pedido.current) setR({ ...partes[0], itens: partes.flatMap(p => p.itens) });
  }, [tipo, f, pag]);
  useEffect(() => { const t = setTimeout(carregar, r ? 250 : 0); return () => clearTimeout(t); }, [carregar]);
  const sincronizar = async () => {
    if (indo) return; setIndo(true); let novos = 0;
    // cada chamada lê um trecho; continua enquanto a página estiver aberta e houver histórico
    try { for (;;) { const x = await api.integrar(T.prov, 'sincronizar'); novos += x.novos; await app.recarregar(); if (!vivo.current) return; await carregar(); if (x.completa) break; } avisar(novos ? `${novos} ${novos === 1 ? 'item novo' : 'itens novos'} para conferir.` : 'Tudo atualizado. Nada novo.'); }
    catch (e) { avisar(e.message, 'erro'); app.recarregar().catch(() => {}); } finally { if (vivo.current) setIndo(false); }
  };
  useEffect(() => {
    vivo.current = true; const v = RETORNO[location.hash.split('/')[2]]; if (v) { app.ir(tipo, true); avisar(...v); if (v[1] === 'ok') sincronizar(); }
    return () => { vivo.current = false; };
  }, []);
  const conectar = () => api.integrar(T.prov, 'conectar').then(x => { location.href = x.url; }, e => avisar(e.message, 'erro'));
  const desconectar = () => abrir(k => <Modal titulo={`Desconectar ${T.conta}?`} fechar={k} texto="A busca para e a autorização é apagada do sistema. O que já foi encontrado continua aqui, sem abrir os arquivos originais.">{s => <Formulario campos={[]} perigo botao="Desconectar" fechar={s} salvar={async () => { await api.integrar(T.prov, 'desconectar'); await app.recarregar(); avisar('Conta desconectada.'); }} />}</Modal>);
  const ver = x => api.item(tipo, x.id).then(i => abrir(k => <Item {...{ tipo, x: i, carregar }} fechar={k} />), e => avisar(e.message, 'erro'));
  const sub = demo ? `${T.texto} Aqui são exemplos: nenhuma conta está ligada.` : !conta ? T.texto : conta.status === 'reconectar' ? `A autorização de ${conta.endereco} venceu. Conecte de novo.` : `${conta.endereco}, ${conta.ultima_sincronizacao ? `atualizado em ${dataHora(conta.ultima_sincronizacao)}` : 'ainda sem busca'}. ${conta.erro || (conta.historico_fim ? 'Histórico completo.' : tipo === 'emails' ? `Histórico lido até ${data(conta.historico_ate, 1)}.` : 'Histórico em leitura.')} ${conta.ultima_automatica ? `Última busca automática em ${dataHora(conta.ultima_automatica)}.` : 'A busca automática ainda não rodou.'}`;
  const total = r ? Object.values(r.contagem).reduce((a, b) => a + b, 0) : 0, filtrado = Object.values(f).some(Boolean);
  const acoes = ['', x => <button className={`botao ${x.status === 'novo' ? 'forte' : ''}`} onClick={() => ver(x)}>{x.status === 'novo' ? 'Conferir' : 'Ver'}</button>, 'acoes'], sug = x => x.sugestoes > 0 && <small className="motivo">{x.sugestoes} {x.sugestoes === 1 ? 'sugestão' : 'sugestões'} de vínculo</small>;
  const col = tipo === 'emails' ? [['Recebido', x => dataHora(x.recebido_em)], ['Remetente', x => <>{x.remetente_nome || x.remetente_email}<small>{x.remetente_email}</small></>], ['Assunto', x => <>{x.assunto || 'Sem assunto'}<small>{[x.fornecedor, x.pedido_sap && `pedido SAP ${x.pedido_sap}`, x.acps?.length && `ACP ${x.acps.join(', ')}`, x.anexos && `${x.anexos} ${x.anexos === 1 ? 'anexo' : 'anexos'}`].filter(Boolean).join(', ')}</small></>], ['Categoria', x => nomeCat(tipo, x.categoria)], ['Jogo', x => <Jogo x={x} />], ['Situação', x => <><Sit s={x.status} />{sug(x)}</>], ['Valor', x => x.valor ? <b>{reais(x.valor)}</b> : '–', 'num'], acoes]
    : [['Arquivo', x => <>{x.nome}<small>{x.copia_de ? `Cópia de ${x.copia_de}` : [x.proprietario, tamanho(x.tamanho)].filter(Boolean).join(', ')}</small></>], ['Categoria', x => <>{nomeCat(tipo, x.categoria)}{x.despesa && <small>{x.despesa}</small>}</>], ['Fornecedor', x => x.fornecedor || '–'], ['Jogo', x => <Jogo x={x} />], ['Modificado', x => data(x.modificado_em, 1)], ['Situação', x => <><Sit s={x.status} />{sug(x)}</>], ['Valor', x => x.valor ? <b>{reais(x.valor)}</b> : '–', 'num'], acoes];
  return <><Cabeca titulo={T.titulo} texto={sub}>{podeConectar && (conta && conta.status !== 'reconectar' ? <><button className="botao" onClick={desconectar}>Desconectar</button><button className="botao forte" disabled={indo} onClick={sincronizar}>{indo ? <><span className="girando" />Buscando…</> : 'Sincronizar agora'}</button></> : <button className="botao forte" onClick={conectar}>{T.conectar}</button>)}</Cabeca>
    <div className="filtros"><Abas rotulo="Categoria" atual={f.categoria} mudar={v => por('categoria', v)} itens={[['', 'Todos', total], ...T.cat.filter(([k]) => r?.contagem[k] || k === f.categoria).map(([k, n]) => [k, n, r?.contagem[k]])]} /><Busca valor={f.texto} mudar={v => por('texto', v)} rotulo={tipo === 'emails' ? 'Buscar assunto ou texto' : 'Buscar arquivo'} /></div>
    <div className="filtros form-filtro"><label>De<input type="date" value={f.de} onChange={e => por('de', e.target.value)} /></label><label>Até<input type="date" value={f.ate} onChange={e => por('ate', e.target.value)} /></label><label>Fornecedor<input value={f.fornecedor} onChange={e => por('fornecedor', e.target.value)} /></label><label>Jogo<select value={f.jogo} onChange={e => por('jogo', e.target.value)}><option value="">Todos</option>{ops.map(o => <option key={o.id} value={o.id}>{o.titulo}, {data(o.data_jogo)}</option>)}</select></label><label>Situação<select value={f.status} onChange={e => por('status', e.target.value)}><option value="">A conferir e conferidos</option><option value="novo">A conferir</option><option value="conferido">Conferidos</option><option value="descartado">Descartados</option></select></label></div>
    {r && <Tabela rotulo={T.titulo} colunas={col} linhas={r.itens} aoClicar={ver} vazio={<Vazio titulo={T.vazio} texto={filtrado ? 'Mude o filtro ou a busca para ver outros itens.' : conta ? 'Sincronize para buscar de novo.' : podeConectar ? `${T.conectar} para começar. Os colegas só veem o que você conferir.` : 'Aparecem aqui os itens conferidos por quem conectou a conta.'} />} />}
    {r && r.itens.length < r.total && <footer className="modal-rodape"><button className="botao" onClick={() => setPag(pag + 1)}>Mostrar mais, faltam {r.total - r.itens.length}</button></footer>}</>;
}

const Dado = ({ r, children, tudo }) => children ? <div className={tudo ? 'tudo' : ''}><dt>{r}</dt><dd>{children}</dd></div> : null;
function Item({ tipo, x: inicial, fechar, carregar }) {
  const app = useApp(), { ops, acao, pode, dados } = app, m = useMovimentos(), [x, setX] = useState(inicial), em = tipo === 'emails', T = TIPO[tipo], original = dados.integracoes?.[T.prov], op = ops.find(o => o.id === x.operacao_id);
  const topo = useRef(null);
  useEffect(() => { const t = setTimeout(() => { for (let e = topo.current; e; e = e.parentElement) if (e.scrollTop) e.scrollTop = 0; }, 60); return () => clearTimeout(t); }, []); // abre na mensagem, não no primeiro campo
  const reler = async () => { setX(await api.item(tipo, x.id)); carregar(); };
  const decidir = (v, ok) => app.tentar('vinculo.decidir', { id: v.id, ok }, ok ? 'Vínculo confirmado.' : 'Sugestão recusada.', true).then(reler);
  const mudar = (status, msg) => app.tentar(`${T.acao}.conferir`, { id: x.id, status, categoria: x.categoria, operacao_id: x.operacao_id, fornecedor: x.fornecedor, valor: x.valor, pedido_sap: x.pedido_sap }, msg).then(() => { carregar(); fechar(); });
  const dia = em ? x.recebido_em.slice(0, 10) : x.modificado_em.slice(0, 10), pdf = em ? x.anexos.find(a => /\.(pdf|png|jpe?g|webp)$/i.test(a.nome) && (!a.notas?.length || a.notas.some(n => x.notas.includes(n)))) || x.anexos.find(a => /\.pdf$/i.test(a.nome)) : /pdf|image/.test(x.tipo) ? x : null;
  const url = a => original && api.urlArquivo(tipo, x.id, em ? `anexos/${a.id}` : 'arquivo');
  // o registro nasce num formulário preenchido: só existe depois que a pessoa confere e salva
  const registrar = t => {
    const livre = o => o && (['devolucao', 'cartao'].includes(t) ? o.status !== 'conciliada' : ['aberta', 'devolvida'].includes(o.status)), forma = (x.forma || '').split(' ou ')[0], a = x.anexos?.find(k => k.cnpj), nome = x.fornecedor || a?.fornecedor || '';
    const v = { operacao_id: livre(op) ? op.id : '', valor: x.valor || 0, data: dia, documento: '' };
    const valor = { nota: { ...v, fornecedor: nome, cnpj: x.cnpj || a?.cnpj || '', numero: x.notas[0] || '', emissao: '', categoria: x.despesa || '' }, pagamento: { ...v, favorecido: nome, forma }, devolucao: { ...v, forma: ['PIX', 'TED'].includes(forma) ? forma : '' }, cartao: { ...v, estabelecimento: nome, final: x.final_cartao || '', categoria: x.despesa || '' }, adiantamento: { ...v, descricao: (em ? x.assunto : x.nome).slice(0, 160) } }[t];
    m[t](null, { valor, item: { categoria: CATEGORIAS.includes(x.despesa) ? x.despesa : '', descricao: nome, valor: x.valor ? numero(x.valor) : '' },
      anexo: t === 'nota' && pdf && url(pdf) ? { nome: pdf.nome, baixar: async () => { const b = await (await fetch(url(pdf))).blob(); return b.size > 8388608 ? null : new File([b], pdf.nome, { type: b.type }); } } : null,
      aoSalvar: async id => { await acao('vinculo.registrar', { [em ? 'email_id' : 'documento_id']: x.id, tipo: t, registro_id: id }, null, true).catch(e => app.avisar(`Registro salvo, mas sem o vínculo: ${e.message}`, 'erro')); carregar(); } });
  };
  const REG = [['adiantamento', 'Adiantamento', 'adiantamentos.compor'], ['nota', 'Nota fiscal', 'notas.cadastrar'], ['pagamento', 'Pagamento', 'pagamentos.registrar'], ['devolucao', 'Devolução', 'devolucoes.registrar'], ['cartao', 'Cartão de crédito', 'cartoes.lancar']].filter(k => pode(k[2]));
  const sugeridos = x.vinculos.filter(v => v.status === 'sugerido'), certos = x.vinculos.filter(v => v.status === 'confirmado'), jaTem = x.vinculos.some(v => v.nota_id);
  return <Modal largo titulo={em ? x.assunto || 'Sem assunto' : x.nome} texto={em ? `De ${x.remetente_nome || x.remetente_email}, ${dataHora(x.recebido_em)}` : `Modificado em ${data(x.modificado_em, 1)}`} fechar={fechar}>{sair => <div className="conferencia" ref={topo}>
    <div className="espelho"><dl>
      {em ? <><Dado r="Remetente" tudo>{x.remetente_email}</Dado><Dado r="Destinatários" tudo>{x.destinatarios.slice(0, 6).map(d => d.nome || d.email).join(', ') + (x.destinatarios.length > 6 ? ` e mais ${x.destinatarios.length - 6}` : '')}</Dado></> : <><Dado r="Proprietário">{x.proprietario}</Dado><Dado r="Tamanho">{tamanho(x.tamanho)}</Dado><Dado r="Conteúdo igual a" tudo>{x.copia_de}</Dado></>}
      <Dado r="Fornecedor" tudo>{x.fornecedor}</Dado><Dado r={x.valor_certo === false ? 'Valor, a confirmar' : 'Valor'} tudo>{x.valor ? <span className="valor">{reais(x.valor)}</span> : null}</Dado>
      <Dado r="Pedido SAP">{x.pedido_sap}</Dado><Dado r="ACP">{x.acps.join(', ')}</Dado><Dado r="Notas citadas" tudo>{x.notas.join(', ')}</Dado><Dado r="Forma de pagamento">{x.forma}</Dado><Dado r="Categoria da despesa">{x.despesa}</Dado><Dado r="Jogo">{op ? `${op.titulo}, ${data(op.data_jogo)}` : x.jogo_citado}</Dado>
      <Dado r="Sobre o adiantamento" tudo>{x.info_adiantamento}</Dado><Dado r="Sobre o cartão" tudo>{x.info_cartao}</Dado></dl>
      {em && <div><h3>Mensagem</h3><p tabIndex="0" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 280, overflow: 'auto', fontSize: 15, marginTop: 8 }}>{x.corpo}</p></div>}
      {em && original && <a className="botao" href={api.urlArquivo(tipo, x.id, 'original')} target="_blank" rel="noreferrer"><Icone n="carta" /> Ver e-mail original</a>}
      {!em && original && <a className="botao" href={url(x)} target="_blank" rel="noreferrer"><Icone n="nota" /> Abrir documento</a>}</div>
    <div>
      {x.meu && x.status === 'novo' ? <Formulario key={x.id} fechar={sair} botao="Concluir conferência" valor={{ id: x.id, categoria: x.categoria === 'revisar' ? '' : x.categoria, operacao_id: x.operacao_id || '', fornecedor: x.fornecedor || '', valor: x.valor || 0, pedido_sap: x.pedido_sap || '' }}
        campos={[{ n: 'categoria', r: 'Categoria', t: 'lista', ob: true, inteiro: true, op: T.cat.filter(k => k[0] !== 'revisar'), dica: x.categoria === 'revisar' ? 'Não deu para classificar com segurança. Escolha você.' : 'Sugerida pelo sistema. Troque se precisar.' }, { n: 'operacao_id', r: 'Jogo', t: 'lista', inteiro: true, op: ops.map(o => [o.id, `${o.titulo}, ${data(o.data_jogo, 1)}, ${o.cidade}`]), dica: !op && x.jogo_citado ? `O texto cita ${x.jogo_citado}.` : undefined }, { n: 'fornecedor', r: 'Fornecedor', inteiro: true, max: 160 }, { n: 'valor', r: 'Valor', t: 'dinheiro' }, ...(em ? [{ n: 'pedido_sap', r: 'Pedido SAP', max: 40 }] : [])]}
        salvar={async v => { await acao(`${T.acao}.conferir`, { ...v, operacao_id: Number(v.operacao_id) || null, valor: v.valor || null, status: 'conferido' }, em ? 'E-mail conferido.' : 'Documento conferido.'); carregar(); }} />
        : <ul className="checagem"><li className={x.status === 'conferido' ? 'ok' : 'nao'}><Icone n={x.status === 'conferido' ? 'pago' : 'alerta'} />{SIT[x.status][0]}{x.conferido_por && ` por ${x.conferido_por}`}, {nomeCat(tipo, x.categoria).toLowerCase()}</li></ul>}
      {em && x.anexos.length > 0 && <><h3>Anexos</h3><ul className="vinculos">{x.anexos.map(a => <li key={a.id}><span>{original ? <a className="elo" href={url(a)} target="_blank" rel="noreferrer">{a.nome}</a> : a.nome}<small>{[tamanho(a.tamanho), a.fornecedor, a.notas?.length && `nota ${a.notas.join(', ')}`].filter(Boolean).join(', ')}</small></span>{a.valor ? <b>{reais(a.valor)}</b> : null}</li>)}</ul></>}
      {certos.length > 0 && <><h3>Vinculado a</h3><ul className="vinculos">{certos.map(v => <li key={v.id}><span>{v.titulo}<small>{v.motivos.join(', ')}</small></span>{v.valor ? <b>{reais(v.valor)}</b> : null}</li>)}</ul></>}
      {sugeridos.length > 0 && <><h3>Parece ter relação com</h3><ul className="vinculos">{sugeridos.map(v => <li key={v.id}><span>{v.titulo}<small>{v.motivos.join(', ')}{v.nota_id && '. Esta nota já está no sistema.'}</small></span>{x.meu && <span className="cabeca-acoes"><button className="elo" onClick={() => decidir(v, false)}>Não</button><button className="elo" onClick={() => decidir(v, true)}>Confirmar</button></span>}</li>)}</ul></>}
      {x.meu && x.status !== 'descartado' && REG.length > 0 && <><h3>Preparar registro</h3><p className="suave" style={{ fontSize: 14, marginBottom: 10 }}>{jaTem ? 'Confira os vínculos antes, para não lançar duas vezes.' : 'Abre o formulário já preenchido. Nada é lançado sem você salvar.'}</p><div className="cabeca-acoes">{REG.map(([t, n]) => <button key={t} className="botao" onClick={() => registrar(t)}>{n}</button>)}</div></>}
      {x.meu && <p style={{ marginTop: 18 }}>{x.status === 'novo' ? <button className="elo" onClick={() => mudar('descartado', 'Item descartado. Nada muda na conta original.')}>Descartar, não tem relação</button> : <button className="elo" onClick={() => mudar('novo', 'Item de volta para conferência.')}>Reabrir conferência</button>}</p>}
    </div></div>}</Modal>;
}
