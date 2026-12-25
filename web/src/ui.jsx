import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { reais, numero, centavos, limparCnpj, formatarCnpj, cnpjValido } from '../../shared/regras.js';
import { calmo } from './Janela.jsx';

const TR = {
  seta: 'M4 12h15M13 6l6 6-6 6', painel: 'M3 4h8v7H3zM13 4h8v4h-8zM13 10h8v10h-8zM3 13h8v7H3z', jogo: 'M3 5h18v14H3zM12 5v14M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3 9h3v6H3M21 9h-3v6h3',
  nota: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5', adto: 'M3 7h18v11H3zM3 11h18M7 15h4', despesa: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6', pago: 'M4 12l5 5L20 6', volta: 'M9 6L4 11l5 5M4 11h10a6 6 0 0 1 0 12h-2',
  balanca: 'M12 4v16M7 20h10M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z', relatorio: 'M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6', sino: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', envio: 'M4 12l16-8-6 16-3-7z', pessoas: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 20c0-4 3-6 7-6s7 2 7 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14c2.5.8 4 2.7 4 6', chave: 'M8 11a4.5 4.5 0 1 0 0 9 4.500 4.500 0 0 0 0-9zM11.200 12.300L20 3.500M16 7.500l3 3', pessoa: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-4.500 3.500-6.500 8-6.500s8 2 8 6.500',
  menu: 'M4 7h16M4 12h16M4 17h16', fechar: 'M6 6l12 12M18 6L6 18', mais: 'M12 5v14M5 12h14', lapis: 'M4 20l1-4L16 5l3 3L8 19z', lixo: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', sair: 'M10 4H4v16h6M9 12h11M16 8l4 4-4 4', troca: 'M4 8h14l-4-4M20 16H6l4 4', baixar: 'M12 4v11M7 11l5 5 5-5M4 20h16', recolher: 'M14 6l-6 6 6 6', diario: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', alerta: 'M12 4l9 16H3zM12 10v5M12 17.500v.5', carta: 'M3 6h18v13H3zM3 7l9 7 9-7', pasta: 'M3 6h7l2 3h9v11H3z', cartao: 'M3 6h18v13H3zM3 10h18M6.500 15h4', imprimir: 'M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z',
};
export const Icone = ({ n }) => <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d={TR[n]} /></svg>;

export const App = createContext(null);
export const useApp = () => useContext(App);
export const data = (d, ano) => d ? new Date(d.slice(0, 10) + 'T12:00Z').toLocaleDateString('pt-BR', { timeZone: 'UTC', day: '2-digit', month: 'short', ...(ano ? { year: 'numeric' } : {}) }).replace(/ de /g, ' ').replace('.', '') : '';
export const dataHora = d => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(/ de /g, ' ').replace('.', '');
export const compacto = c => Math.abs(c) >= 1e5 ? `${(c / 1e5).toLocaleString('pt-BR', { maximumFractionDigits: Math.abs(c) >= 1e7 ? 0 : 1 })} mil` : (c / 100).toLocaleString('pt-BR', { maximumFractionDigits: 0 });

/** Número que conta até o valor. O texto final está sempre no HTML para leitores de tela. */
export function Contagem({ v, centavos: comCentavos = true }) {
  const ref = useRef(), antes = useRef(0);
  const f = x => comCentavos ? numero(Math.round(x)) : String(Math.round(x));
  useLayoutEffect(() => {
    const o = { v: antes.current }, el = ref.current; antes.current = v;
    if (calmo()) { el.textContent = f(v); return; }
    const t = gsap.to(o, { v, duration: 1.1, ease: 'power3.out', delay: .1, onUpdate: () => { el.textContent = f(o.v); }, onComplete: () => { el.textContent = f(v); } });
    el.textContent = f(o.v); return () => { t.kill(); el.textContent = f(v); };
  }, [v]);
  return <><span aria-hidden="true" ref={ref} /><span className="so-leitor">{f(v)}</span></>;
}

/** Seção que se abre do centro para as bordas quando entra na tela. */
export function Painel({ titulo, acao, children, className = '', i = 0, ...r }) {
  const ref = useRef(), [visto, setVisto] = useState(false), id = useId();
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVisto(true); o.disconnect(); } }, { rootMargin: '0px 0px -4% 0px' });
    o.observe(ref.current); const t = setTimeout(() => setVisto(true), 2500); return () => { o.disconnect(); clearTimeout(t); };
  }, []);
  return <section ref={ref} className={`painel ${visto ? 'visto' : ''} ${className}`} style={{ '--i': i }} aria-labelledby={titulo ? id : undefined} {...r}>
    {titulo && <header><h2 id={id}>{titulo}</h2>{acao}</header>}{children}</section>;
}
const ST = {
  aberta: ['Em lançamento', 'meio'], devolvida: ['Devolvida para ajuste', 'erro'], enviada: ['Em conferência', 'alerta'], aprovada: ['Aprovada', 'cheio'], conciliada: ['Conciliada', 'ok'],
  rascunho: ['Rascunho', 'meio'], solicitado: ['Aguardando aprovação', 'alerta'], aprovado: ['Aprovado, a liberar', 'alerta'], recusado: ['Recusado', 'erro'], liberado: ['Liberado', 'ok'],
  pendente: ['A conferir', 'alerta'], conferida: ['Conferida', 'ok'], rejeitada: ['Rejeitada', 'erro'], registrada: ['A confirmar', 'alerta'], confirmada: ['Confirmada', 'ok'], recusada: ['Recusada', 'erro'],
};
export const nomeStatus = s => ST[s][0];
export const Status = ({ s }) => <span className={`status ${ST[s][1]}`}><i />{ST[s][0]}</span>;
export const Vazio = ({ titulo, texto, children }) => <div className="vazio"><strong>{titulo}</strong><p>{texto}</p>{children}</div>;
export const Placar = ({ op, grande }) => <span className={`placar ${grande ? 'grande' : ''}`} aria-label={`Atlético contra ${op.adversario}`}><b>CAM</b><i>x</i><b>{op.sigla}</b></span>;

/** Adiantado = comprovado + devolvido + em aberto. O trecho em aberto usa as listras do clube. */
export function BarraConta({ op, legenda }) {
  const total = Math.max(op.adiantado, op.comprovado + op.devolvido, 1), ab = Math.max(0, op.saldo);
  const p = [['Comprovado', op.comprovado, 'cheio'], ['Devolvido', op.devolvido, 'meio'], ['Em aberto', ab, 'listra']].filter(x => x[1] > 0);
  return <div className="conta"><div className="conta-barra" role="img" aria-label={p.map(([n, v]) => `${n}: ${reais(v)}`).join('; ') || 'Sem movimento'}>{p.map(([n, v, c]) => <i key={n} className={c} style={{ flexGrow: v / total * 1000 }} title={`${n}: ${reais(v)}`} />)}</div>
    {legenda && <ul className="legenda">{[['Comprovado', op.comprovado, 'cheio'], ['Devolvido', op.devolvido, 'meio'], ['Em aberto', op.saldo, 'listra']].map(([n, v, c]) => <li key={n}><i className={c} />{n}<b>{reais(v)}</b></li>)}</ul>}</div>;
}

/** Tabela que vira fichas no celular. colunas: [título, render, 'num'?] */
export function Tabela({ colunas, linhas, aoClicar, vazio, rotulo, rodape }) {
  if (!linhas.length) return vazio || null;
  return <div className="rolar"><table className="tabela"><caption className="so-leitor">{rotulo}</caption>
    <thead><tr>{colunas.map(([t, , c], i) => <th key={i} className={c} scope="col">{t || <span className="so-leitor">Ações</span>}</th>)}</tr></thead>
    <tbody>{linhas.map((l, n) => <tr key={l.id} style={{ '--n': Math.min(n, 14) }} className={aoClicar ? 'clica' : ''} onClick={aoClicar && (e => { if (!e.target.closest('button,a')) aoClicar(l); })}>{colunas.map(([t, r, c], i) => <td key={i} data-l={t} className={c}>{r(l)}</td>)}</tr>)}</tbody>
    {rodape && <tfoot><tr>{rodape.map((x, i) => <td key={i} data-l={colunas[i][0]} className={colunas[i][2]}>{x}</td>)}</tr></tfoot>}</table></div>;
}
export function Abas({ itens, atual, mudar, rotulo }) {
  const ref = useRef(), marca = useRef();
  useLayoutEffect(() => {
    const por = () => { const b = ref.current.querySelector('[aria-current=true]'); if (b) { marca.current.style.transform = `translateX(${b.offsetLeft}px)`; marca.current.style.width = b.offsetWidth + 'px'; } };
    por(); const b = ref.current.querySelector('[aria-current=true]'); if (b) ref.current.scrollTo({ left: b.offsetLeft - 40, behavior: calmo() ? 'auto' : 'smooth' });
    const o = new ResizeObserver(por); o.observe(ref.current); return () => o.disconnect();
  });
  return <nav className="abas" ref={ref} aria-label={rotulo}><i ref={marca} />{itens.map(([id, nome, n]) => <button key={id} aria-current={id === atual} onClick={() => mudar(id)}>{nome}{n ? <small>{n}</small> : null}</button>)}</nav>;
}

// ───────── Diálogos: abrem como uma janela, do centro para os lados
export function Modal({ titulo, texto, fechar, children, largo }) {
  const ref = useRef(), id = useId();
  useEffect(() => { const d = ref.current; d.showModal(); d.querySelector('input:not([type=hidden]),select,textarea')?.focus(); return () => d.close(); }, []);
  const sair = () => { if (calmo()) return fechar(); ref.current.classList.add('fechando'); setTimeout(fechar, 230); };
  return <dialog ref={ref} className={`modal ${largo ? 'largo' : ''}`} aria-labelledby={id} onCancel={e => { e.preventDefault(); sair(); }}>
    <header><h2 id={id}>{titulo}</h2><button className="so-icone" onClick={sair} aria-label="Fechar"><Icone n="fechar" /></button></header>
    {texto && <p className="modal-texto">{texto}</p>}{typeof children === 'function' ? children(sair) : children}</dialog>;
}
/** campos: {n, r(ótulo), t(ipo), op(ções), ob(rigatório), dica, inteiro, se} */
export function Formulario({ campos, valor = {}, salvar, fechar, botao = 'Salvar', extra, perigo, aoMudar }) {
  const [v, setV] = useState(() => Object.fromEntries(campos.map(c => [c.n, c.t === 'dinheiro' ? (valor[c.n] ? numero(valor[c.n]) : '') : c.t === 'cnpj' ? formatarCnpj(valor[c.n] || '') : valor[c.n] ?? c.padrao ?? '']))), [erros, setErros] = useState({}), [geral, setGeral] = useState(''), [indo, setIndo] = useState(false), base = useId();
  const vis = campos.filter(c => !c.se || c.se(v));
  const por = (n, x) => { setV(a => { const b = { ...a, [n]: x }; return aoMudar?.(b, n) || b; }); setErros(e => ({ ...e, [n]: null })); };
  const enviar = async e => {
    e.preventDefault(); if (indo) return; const er = {}, p = {};
    for (const c of vis) {
      let x = v[c.n]; if (typeof x === 'string') x = x.trim();
      if (c.ob && (x === '' || x == null)) er[c.n] = 'Preencha este campo.';
      else if (c.t === 'dinheiro' && x !== '') { x = centavos(x); if (!x) er[c.n] = 'Use um valor como 1.250,00.'; }
      else if (c.t === 'cnpj' && x) { x = limparCnpj(x); if (!cnpjValido(x)) er[c.n] = 'CNPJ inválido. Confira os números.'; }
      else if (c.t === 'numero' && x !== '') { x = Number(x); if (!Number.isInteger(x) || x < 1) er[c.n] = 'Use um número inteiro.'; }
      else if (c.valida && x) { const m = c.valida(x, v); if (m) er[c.n] = m; }
      p[c.n] = x;
    }
    setErros(er); if (Object.keys(er).length) { document.getElementById(base + Object.keys(er)[0])?.focus(); return; }
    setIndo(true); setGeral('');
    try { await salvar({ ...(valor.id ? { id: valor.id } : {}), ...p }); fechar(); } catch (x) { setGeral(x.message); setIndo(false); }
  };
  return <form className="formulario" onSubmit={enviar} noValidate>{extra}
    <div className="campos">{vis.map(c => {
      const id = base + c.n, com = { id, value: c.t === 'arquivo' ? undefined : v[c.n], onChange: e => por(c.n, c.t === 'arquivo' ? e.target.files[0] : e.target.value), 'aria-invalid': !!erros[c.n], 'aria-describedby': id + 'd', required: c.ob };
      return <div key={c.n} className={`campo ${c.inteiro ? 'inteiro' : ''}`}><label htmlFor={id}>{c.r}{!c.ob && c.t !== 'arquivo' && <small> opcional</small>}</label>
        {c.t === 'lista' ? <select {...com}><option value="">Escolher…</option>{c.op.map(o => Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o}>{o}</option>)}</select>
          : c.t === 'texto' ? <textarea rows="3" {...com} />
          : c.t === 'arquivo' ? <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" {...com} />
          : <input {...com} type={{ data: 'date', numero: 'number', email: 'email', senha: 'password' }[c.t] || 'text'} inputMode={c.t === 'dinheiro' ? 'decimal' : c.t === 'cnpj' ? 'text' : undefined} list={c.sugestoes && id + 'l'} maxLength={c.max} autoComplete={c.auto || 'off'} placeholder={c.t === 'dinheiro' ? '0,00' : undefined} onBlur={c.t === 'dinheiro' ? () => { const x = centavos(v[c.n]); if (x) por(c.n, numero(x)); } : c.t === 'cnpj' ? () => por(c.n, formatarCnpj(limparCnpj(v[c.n]))) : undefined} />}
        {c.sugestoes && <datalist id={id + 'l'}>{c.sugestoes.map(s => <option key={s} value={s} />)}</datalist>}
        <p id={id + 'd'} className={erros[c.n] ? 'erro' : 'dica'}>{erros[c.n] || c.dica}</p></div>;
    })}</div>
    <p className="erro-form" role="alert">{geral}</p>
    <footer><button type="button" className="botao" onClick={fechar}>Cancelar</button><button className={`botao forte ${perigo ? 'perigo' : ''}`} disabled={indo}>{indo ? <><span className="girando" />Salvando…</> : botao}</button></footer>
  </form>;
}
export function Busca({ valor, mudar, rotulo = 'Buscar' }) { return <input className="busca" type="search" value={valor} onChange={e => mudar(e.target.value)} placeholder={rotulo} aria-label={rotulo} />; }
