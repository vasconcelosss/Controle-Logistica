import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './estilo.css';
import { api } from './api.js';
import { montar, pendencias } from '../../shared/regras.js';
import { App as Ctx, useApp, Formulario, Icone, Modal, Vazio } from './ui.jsx';
import { CamadaJanela, atravessar } from './Janela.jsx';
import Abertura from './Abertura.jsx';
import Acesso, { AREAS } from './Acesso.jsx';
import * as P from './paginas.jsx';
import { Documentos, Emails } from './central.jsx';
import escudo from './marca/escudo-p.png';

const memo = { ler: k => { try { return sessionStorage.getItem(k) || localStorage.getItem(k); } catch { return null; } }, por: (k, v) => { try { localStorage.setItem(k, v); } catch { /* modo privado */ } } };
// rota: [nome, ícone, permissão, página]
const CENTRAL = [['emails', 'E-mails', 'carta', 'emails.ver', Emails], ['documentos', 'Documentos', 'pasta', 'documentos.ver', Documentos], ['cartoes', 'Cartão de crédito', 'cartao', 'operacoes.ver']];
const MENU = {
  financeiro: [['', 'Central', 'painel', 'operacoes.ver', P.CentralFinanceiro], ['conciliacao', 'Conciliação', 'balanca', 'operacoes.ver', () => <P.Jogos modo="conciliacao" />], ['adiantamentos', 'Adiantamentos', 'adto', 'operacoes.ver'], ['notas', 'Notas fiscais', 'nota', 'operacoes.ver'], ['devolucoes', 'Devoluções', 'volta', 'operacoes.ver'], ['relatorios', 'Relatórios', 'relatorio', 'relatorios.ver', P.Relatorios], ['pendencias', 'Pendências', 'sino', 'operacoes.ver', P.Pendencias], ...CENTRAL],
  logistica: [['', 'Central', 'painel', 'operacoes.ver', P.CentralLogistica], ['jogos', 'Jogos e viagens', 'jogo', 'operacoes.ver', () => <P.Jogos modo="jogos" />], ['adiantamentos', 'Adiantamentos', 'adto', 'operacoes.ver'], ['notas', 'Notas fiscais', 'nota', 'operacoes.ver'], ['despesas', 'Despesas', 'despesa', 'operacoes.ver'], ['pagamentos', 'Pagamentos', 'pago', 'operacoes.ver'], ['devolucoes', 'Devoluções', 'volta', 'operacoes.ver'], ['prestacoes', 'Prestações de contas', 'envio', 'operacoes.ver', () => <P.Jogos modo="prestacoes" />], ['pendencias', 'Pendências', 'sino', 'operacoes.ver', P.Pendencias], ...CENTRAL],
  admin: [['usuarios', 'Usuários', 'pessoas', 'usuarios.gerenciar', P.Usuarios], ['permissoes', 'Permissões', 'chave', 'usuarios.gerenciar', P.Permissoes], ['atividades', 'Atividades', 'diario', 'usuarios.gerenciar', P.Atividades]],
};
const lerRota = () => decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');

function Raiz() {
  const [fase, setFase] = useState('inicio'), [dados, setDados] = useState(null), [info, setInfo] = useState({}), [ambiente, setAmbiente] = useState(null), [direto, setDireto] = useState(false);
  const [rota, setRota] = useState(lerRota), [avisos, setAvisos] = useState([]), [dialogo, setDialogo] = useState(null);
  const hoje = new Date().toLocaleDateString('sv');
  const recarregar = useCallback(async () => { const d = await api.dados(); setDados(d); return d; }, []);
  const avisar = useCallback((texto, tipo = 'ok') => { const id = Math.random(); setAvisos(a => [...a.slice(-2), { id, texto, tipo }]); setTimeout(() => setAvisos(a => a.filter(x => x.id !== id)), tipo === 'erro' ? 7000 : 3800); }, []);
  const escolher = (d, pref) => { const l = Object.keys(AREAS).filter(a => d.eu.permissoes?.includes(`ambiente.${a}`)); return l.includes(pref) ? pref : l[0] || pref || 'financeiro'; };
  useEffect(() => {
    const f = () => setRota(lerRota()); addEventListener('hashchange', f);
    (async () => {
      const i = await api.info().catch(() => ({})); setInfo(i);
      const d = await recarregar().catch(() => null);
      if (d) await atravessar(async () => { setAmbiente(escolher(d, memo.ler('ambiente'))); setFase('dentro'); }); else setFase('abertura');
    })();
    return () => removeEventListener('hashchange', f);
  }, []);
  useLayoutEffect(() => { document.documentElement.dataset.tema = fase === 'dentro' && ambiente === 'logistica' ? 'branco' : 'preto'; document.title = fase === 'dentro' ? `${AREAS[ambiente].nome} | Prestação de contas` : 'Prestação de contas'; }, [fase, ambiente]);

  const aoEntrar = e => { if (e === 'montar') setFase('partindo'); else setFase('acesso'); };
  const aoLogar = async p => { await api.entrar(p); await atravessar(async () => { const d = await recarregar(); setAmbiente(escolher(d, p.ambiente)); memo.por('ambiente', p.ambiente); location.hash = '#/'; setRota(['']); setFase('dentro'); scrollTo(0, 0); }, `Abrindo ${p.ambiente === 'logistica' ? 'a Logística' : 'o Financeiro'}`); };
  const sair = () => atravessar(async () => { await api.sair().catch(() => {}); setDialogo(null); setDireto(true); setDados(null); location.hash = ''; setFase('abertura'); }, 'Até a próxima');
  const acao = async (nome, p, msg, quieto) => {
    try { const r = await api.acao(nome, p); if (!quieto) await recarregar(); if (msg) avisar(msg); return r; }
    catch (e) { if (e.status === 401) { avisar(e.message, 'erro'); sair(); } throw e; }
  };
  const tentar = (...a) => acao(...a).catch(e => { if (e.status !== 401) avisar(e.message, 'erro'); if (e.status === 409) recarregar().catch(() => {}); });
  const abrir = f => { const k = Math.random(); setDialogo({ k, el: f(() => setDialogo(d => d?.k === k ? null : d)) }); };
  const ops = useMemo(() => dados?.operacoes ? montar(dados, hoje) : [], [dados, hoje]), pend = useMemo(() => pendencias(ops, hoje), [ops, hoje]);
  const ctx = dados && { dados, ops, pend, eu: dados.eu, hoje, ambiente, pode: p => !!dados.eu.permissoes?.includes(p), acao, tentar, recarregar, avisar, abrir, atravessar,
    ir: (r, trocar) => { const h = '#/' + r; if (trocar) { history.replaceState(null, '', h); setRota(lerRota()); } else location.hash = h; } };
  const trocarAmbiente = a => atravessar(async () => { setAmbiente(a); memo.por('ambiente', a); location.hash = '#/'; setRota(['']); scrollTo(0, 0); }, AREAS[a].nome);
  return <>
    {['partindo', 'acesso'].includes(fase) && <Acesso aoLogar={aoLogar} info={info} />}
    {['abertura', 'partindo'].includes(fase) && <Abertura aoEntrar={aoEntrar} direto={direto} info={info} />}
    {fase === 'dentro' && ctx && <Ctx.Provider value={ctx}>{dados.eu.trocar_senha ? <PrimeiraSenha recarregar={recarregar} sair={sair} setAmbiente={d => setAmbiente(escolher(d, ambiente))} /> : <Casca rota={rota} sair={sair} trocarAmbiente={trocarAmbiente} info={info} />}
      {dialogo && <div key={dialogo.k}>{dialogo.el}</div>}</Ctx.Provider>}
    <div className="avisos" role="status" aria-live="polite">{avisos.map(a => <p key={a.id} className={a.tipo}><Icone n={a.tipo === 'erro' ? 'alerta' : 'pago'} />{a.texto}</p>)}</div>
    <CamadaJanela />
  </>;
}
const camposSenha = [{ n: 'atual', r: 'Senha atual', t: 'senha', ob: true, inteiro: true, auto: 'current-password' }, { n: 'nova', r: 'Nova senha', t: 'senha', ob: true, dica: 'Ao menos 10 caracteres.', auto: 'new-password', valida: v => v.length < 10 && 'Use ao menos 10 caracteres.' }, { n: 'repete', r: 'Repita a nova senha', t: 'senha', ob: true, auto: 'new-password', valida: (v, t) => v !== t.nova && 'As senhas não são iguais.' }];
function PrimeiraSenha({ recarregar, sair, setAmbiente }) {
  return <main className="primeira"><img src={escudo} alt="" /><h1>Crie sua senha</h1><p>A senha provisória vale só para a primeira entrada.</p><Formulario campos={camposSenha} botao="Salvar e entrar" fechar={() => {}} salvar={async v => { await api.senha(v); setAmbiente(await recarregar()); }} /><button className="elo" onClick={sair}>Sair</button></main>;
}
function Casca({ rota, sair, trocarAmbiente, info }) {
  const { eu, pode, pend, ambiente, ir, abrir, avisar } = useApp(), [aberto, setAberto] = useState(false), [curto, setCurto] = useState(memo.ler('menu') === 'curto'), marca = useRef(), nav = useRef(), miolo = useRef();
  const [r, a, b] = rota, itens = MENU[ambiente].filter(m => pode(m[3])), adm = MENU.admin.filter(m => pode(m[3])), item = [...itens, ...adm].find(m => m[0] === r), n = pend.filter(p => p.area === ambiente).length;
  const chave = r === 'jogo' ? `jogo/${a}` : r, atual = r === 'jogo' ? (ambiente === 'financeiro' ? 'conciliacao' : 'jogos') : r;
  const Pagina = item?.[4];
  useLayoutEffect(() => { const e = nav.current.querySelector('[aria-current=page]'); marca.current.style.opacity = e ? 1 : 0; if (e) { marca.current.style.transform = `translateY(${e.offsetTop}px)`; marca.current.style.height = e.offsetHeight + 'px'; } });
  useEffect(() => { setAberto(false); }, [chave]);
  const primeira = useRef(true); useLayoutEffect(() => { if (primeira.current) { primeira.current = false; return; } scrollTo(0, 0); miolo.current?.focus({ preventScroll: true }); }, [chave]);
  const pode2 = Object.keys(AREAS).filter(x => pode(`ambiente.${x}`)), outro = pode2.find(x => x !== ambiente);
  const Item = ([id, nome, ic]) => <a key={id} href={`#/${id}`} aria-current={atual === id ? 'page' : undefined} title={nome}><Icone n={ic} /><span>{nome}</span>{id === 'pendencias' && n > 0 && <b>{n}</b>}</a>;
  return <div className={`casca ${curto ? 'curto' : ''} ${aberto ? 'menu-aberto' : ''}`}>
    <a className="pular-link" href="#miolo" onClick={e => { e.preventDefault(); miolo.current.focus(); }}>Ir para o conteúdo</a>
    <header className="barra-topo"><button className="so-icone" onClick={() => setAberto(!aberto)} aria-label={aberto ? 'Fechar menu' : 'Abrir menu'} aria-expanded={aberto}><Icone n={aberto ? 'fechar' : 'menu'} /></button><strong>{AREAS[ambiente].nome}</strong><img src={escudo} alt="" /></header>
    <button className="cortina" tabIndex="-1" aria-hidden="true" onClick={() => setAberto(false)} />
    <aside className="lateral" data-tema="preto"><a className="marca" href="#/"><img src={escudo} alt="Clube Atlético Mineiro" /><span><strong>{AREAS[ambiente].nome}</strong><small>Prestação de contas</small></span></a>
      <nav ref={nav} aria-label="Principal"><i className="marcador" ref={marca} />{itens.map(Item)}{adm.length > 0 && <p>Administração</p>}{adm.map(Item)}</nav>
      <div className="lateral-pe">{outro && <button onClick={() => trocarAmbiente(outro)} title={`Ir para ${AREAS[outro].nome}`}><Icone n="troca" /><span>Ir para {AREAS[outro].nome}</span></button>}
        <button onClick={() => abrir(f => <Modal titulo="Trocar senha" fechar={f}>{s => <Formulario campos={camposSenha} fechar={s} botao="Trocar senha" salvar={async v => { await api.senha(v); avisar('Senha trocada.'); }} />}</Modal>)} title="Trocar senha"><Icone n="pessoa" /><span>{eu.nome}</span></button>
        <button onClick={sair} title="Sair"><Icone n="sair" /><span>Sair</span></button>
        <button className="recolher" onClick={() => { memo.por('menu', curto ? '' : 'curto'); setCurto(!curto); }} aria-label={curto ? 'Expandir menu' : 'Recolher menu'}><Icone n="recolher" /><span>Recolher menu</span></button></div></aside>
    <main className="miolo" id="miolo" ref={miolo} tabIndex="-1">{info.demo && <p className="faixa-demo">{info.previa ? 'Prévia: dados fictícios, que voltam ao início quando a página recarrega.' : 'Demonstração com dados fictícios.'}</p>}
      <Fragment key={`${ambiente}/${chave}`}><i className="led l" /><i className="led r" /><div className="pagina">
        {r === 'jogo' && pode('operacoes.ver') ? <P.Jogo id={a} aba={b} /> : Pagina ? <Pagina /> : item ? <P.PaginaMov tipo={r} /> : <Vazio titulo="Página não disponível" texto="Ela não existe ou seu perfil não tem acesso."><button className="botao" onClick={() => ir('')}>Ir para a central</button></Vazio>}</div></Fragment></main>
  </div>;
}
createRoot(document.getElementById('raiz')).render(<Raiz />);
