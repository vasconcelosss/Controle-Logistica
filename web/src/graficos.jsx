import { useEffect, useRef, useState } from 'react';
import { ETAPAS, reais, difDias } from '../../shared/regras.js';
import { compacto, data, useApp, Placar } from './ui.jsx';

/** O campo: cada prestação é um jogador e avança até o gol, que é a conciliação. */
export function Campo({ ops, pend }) {
  const { ir } = useApp();
  return <div className="campo-jogo"><div className="linhas" aria-hidden="true"><i className="area a1" /><i className="area a2" /><i className="meio-campo" /><i className="circulo" /><i className="gol" /></div>
    {ETAPAS.map((e, z) => { const aqui = ops.filter(o => o.etapa === z); return <div key={e} className="zona"><h3>{e}<b>{aqui.length}</b></h3><div className="jogadores">
      {aqui.map((o, i) => { const trava = pend.some(p => p.op.id === o.id && p.nivel === 'erro'); return <button key={o.id} className={`jogador ${trava ? 'trava' : ''} ${z === 4 ? 'feito' : ''}`} style={{ '--n': z * 2 + i }} onClick={() => ir(`jogo/${o.id}`)} aria-label={`${o.adversario}, ${data(o.data_jogo)}, ${e}${trava ? ', com pendência' : ''}`}><b>{o.sigla}</b><small>{data(o.data_jogo)}</small>{trava && <i>!</i>}</button>; })}
    </div></div>; })}</div>;
}

export function BarrasJogos({ ops }) {
  const { ir } = useApp(), [foco, setFoco] = useState(null), [tab, setTab] = useState(false);
  const l = ops.filter(o => o.adiantado || o.comprovado).slice(-9); if (!l.length) return <p className="suave">Os valores aparecem aqui quando o primeiro adiantamento for liberado.</p>;
  const bruto = Math.max(...l.map(o => Math.max(o.adiantado, o.comprovado))) / 100, passo = [1e3, 2500, 5e3, 1e4, 2e4, 25e3, 5e4, 1e5, 2e5, 5e5, 1e6].find(p => bruto / p <= 4) || bruto / 4, max = Math.ceil(bruto / passo) * passo * 100, marcas = Array.from({ length: Math.round(max / passo / 100) + 1 }, (_, i) => i * passo * 100);
  return <figure className="grafico"><figcaption><ul className="legenda"><li><i className="meio" />Adiantado</li><li><i className="cheio" />Comprovado</li></ul><button className="elo" onClick={() => setTab(!tab)}>{tab ? 'Ver gráfico' : 'Ver em tabela'}</button></figcaption>
    {tab ? <div className="rolar"><table className="tabela simples"><thead><tr><th>Jogo</th><th className="num">Adiantado</th><th className="num">Comprovado</th></tr></thead><tbody>{l.map(o => <tr key={o.id}><td data-l="Jogo">{o.titulo}</td><td data-l="Adiantado" className="num">{reais(o.adiantado)}</td><td data-l="Comprovado" className="num">{reais(o.comprovado)}</td></tr>)}</tbody></table></div>
      : <div className="colunas" onMouseLeave={() => setFoco(null)}><div className="eixo" aria-hidden="true">{marcas.map(m => <span key={m} style={{ bottom: m / max * 100 + '%' }}>{m ? compacto(m) : '0'}</span>)}</div>
        <div className="colunas-area">{marcas.map(m => <hr key={m} style={{ bottom: m / max * 100 + '%' }} />)}
          {l.map((o, i) => <button key={o.id} className="par" style={{ '--n': i }} onMouseEnter={() => setFoco(i)} onFocus={() => setFoco(i)} onBlur={() => setFoco(null)} onClick={() => ir(`jogo/${o.id}`)} aria-label={`${o.titulo}: adiantado ${reais(o.adiantado)}, comprovado ${reais(o.comprovado)}`}><i className="meio" style={{ height: o.adiantado / max * 100 + '%' }} /><i className="cheio" style={{ height: o.comprovado / max * 100 + '%' }} /><span>{o.sigla}</span></button>)}
          {foco != null && <div className={`dica-graf ${foco > l.length / 2 ? 'esq' : ''}`} style={{ left: (foco + .5) / l.length * 100 + '%' }}><strong>{l[foco].titulo}, {data(l[foco].data_jogo)}</strong><p>Adiantado <b>{reais(l[foco].adiantado)}</b></p><p>Comprovado <b>{reais(l[foco].comprovado)}</b></p><p>Em aberto <b>{reais(l[foco].saldo)}</b></p></div>}
        </div></div>}</figure>;
}
export function BarrasLista({ itens }) {
  const m = Math.max(1, ...itens.map(i => i[1]));
  return <ul className="barras-lista">{itens.map(([n, v], i) => <li key={n} style={{ '--n': i }}><span>{n}</span><b>{reais(v)}</b><i><i style={{ width: v / m * 100 + '%' }} /></i></li>)}</ul>;
}
export function LinhaTempo({ ops, hoje }) {
  const { ir } = useApp(), ref = useRef(), prox = ops.findIndex(o => o.data_jogo >= hoje);
  useEffect(() => { const e = ref.current, h = e.querySelector('.hoje'); if (h) e.scrollLeft = h.offsetLeft - e.clientWidth * .55; }, []);
  const marca = <li className="hoje" key="hoje"><b>Hoje</b><span>{data(hoje)}</span></li>;
  return <ol className="tempo" ref={ref} tabIndex="0" aria-label="Linha do tempo das operações">{ops.flatMap((o, i) => [i === prox ? marca : null, <li key={o.id} style={{ '--n': i }} className={o.jogado ? 'passou' : ''}><button onClick={() => ir(`jogo/${o.id}`)}><time>{data(o.data_jogo)}</time><Placar op={o} /><span>{o.cidade}</span><Etapas op={o} /></button></li>])}{prox < 0 && marca}</ol>;
}
/** Progresso da prestação em quatro lances. */
export const Etapas = ({ op, nomes }) => <span className={`etapas ${nomes ? 'com-nomes' : ''} ${op.status === 'devolvida' ? 'trava' : ''}`} role="img" aria-label={`Etapa: ${ETAPAS[op.etapa]}, ${op.etapa} de 4`}>{ETAPAS.slice(1).map((e, i) => <span key={e} className={op.etapa > i ? 'feita' : ''} style={{ '--n': i }}><i />{nomes && <em>{e}</em>}</span>)}</span>;
export const quando = (d, hoje) => { const n = difDias(hoje, d); return n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : n > 1 ? `Em ${n} dias` : n === -1 ? 'Ontem' : `Há ${-n} dias`; };
