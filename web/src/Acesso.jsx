import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import arena from './marca/arena.webp';
import escudo from './marca/escudo.png';
import { calmo } from './Janela.jsx';
import { Icone } from './ui.jsx';
export const AREAS = {
  financeiro: { nome: 'Financeiro', tema: 'preto', texto: 'Conferir notas, liberar adiantamentos e conciliar cada jogo.' },
  logistica: { nome: 'Logística', tema: 'branco', texto: 'Montar viagens, lançar despesas e enviar a prestação de contas.' },
};
export default function Acesso({ aoLogar, info }) {
  const [area, setArea] = useState(null), ref = useRef(), primeira = useRef(true);
  const vertical = () => matchMedia('(max-width: 760px)').matches;
  const mover = (abrir, extra) => {
    const [a, b] = ref.current.querySelectorAll('.porta'), eixo = vertical() ? 'rotateX' : 'rotateY', s = vertical() ? 1 : -1, d = calmo() ? 0 : 1;
    ref.current.classList.toggle('escolhida', abrir);
    return gsap.timeline(extra).to(a, { [eixo]: abrir ? s * 106 : 0, duration: d * 1.05, ease: 'power3.inOut' }, 0).to(b, { [eixo]: abrir ? -s * 106 : 0, duration: d * 1.05, ease: 'power3.inOut' }, d * .07)
      .to(ref.current.querySelectorAll('.porta .sombra'), { opacity: abrir ? .8 : 0, duration: d * .8 }, 0).fromTo(ref.current.querySelectorAll('.ficha .entra-ficha'), abrir ? { y: 28, opacity: 0 } : { y: 0, opacity: 1 }, abrir ? { y: 0, opacity: 1, duration: d * .6, stagger: .06, ease: 'power3.out' } : { opacity: 0, duration: d * .2 }, abrir ? d * .5 : 0);
  };
  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; }
    if (area) { mover(true).then(() => ref.current?.querySelector('#email')?.focus({ preventScroll: true })); }
  }, [area]);
  const voltar = () => mover(false).then(() => { const id = area; setArea(null); setTimeout(() => ref.current?.querySelector(`#porta-${id}`)?.focus(), 0); });
  return <main className="acesso" ref={ref}>
    {area && <Login key={area} area={area} info={info} voltar={voltar} aoLogar={aoLogar} />}
    <div className="portas" inert={!!area}>
      {Object.entries(AREAS).map(([id, a], i) => <button key={id} id={`porta-${id}`} className={`porta ${i ? 'dir' : 'esq'}`} data-tema={a.tema} onClick={() => setArea(id)}>
        <i className="faixas" /><span className="porta-texto"><strong>{a.nome}</strong><span>{a.texto}</span><em>Entrar <Icone n="seta" /></em></span><i className="sombra" /></button>)}
      <img className="escudo-portas" src={escudo} alt="" />
    </div>
  </main>;
}
function Login({ area, info, voltar, aoLogar }) {
  const [ver, setVer] = useState(false), [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false), form = useRef(), a = AREAS[area];
  const enviar = async e => {
    e.preventDefault(); if (ocupado) return; setErro(''); setOcupado(true);
    const f = new FormData(form.current);
    try { await aoLogar({ email: f.get('email'), senha: f.get('senha'), ambiente: area }); } catch (x) { setErro(x.message); setOcupado(false); }
  };
  const demo = perfil => { form.current.email.value = `${perfil}@demo.galo`; form.current.senha.value = 'demo-galo'; setErro(''); };
  return <div className={`ficha ${area}`} data-tema={a.tema}>
    <div className="ficha-foto"><img src={arena} alt="Arena MRV ao entardecer" /></div>
    <form ref={form} onSubmit={enviar} className="ficha-form">
      <img className="entra-ficha" src={escudo} alt="Escudo do Clube Atlético Mineiro" />
      <h1 className="entra-ficha">{a.nome}</h1>
      <div className="entra-ficha"><label htmlFor="email">E-mail</label><input id="email" name="email" type="email" autoComplete="username" required /></div>
      <div className="entra-ficha"><label htmlFor="senha">Senha</label><div className="com-botao"><input id="senha" name="senha" type={ver ? 'text' : 'password'} autoComplete="current-password" required /><button type="button" onClick={() => setVer(!ver)}>{ver ? 'Ocultar' : 'Mostrar'}</button></div></div>
      <p className="erro-form" role="alert">{erro}</p>
      <div className="entra-ficha ficha-acoes"><button className="botao forte grande" disabled={ocupado}>{ocupado ? 'Entrando…' : `Entrar no ${area === 'logistica' ? 'ambiente da Logística' : 'Financeiro'}`}</button><button type="button" className="botao grande" onClick={voltar}>Trocar de área</button></div>
      {info.demo && <p className="entra-ficha nota-demo">Demonstração: preencher com o acesso <button type="button" className="elo" onClick={() => demo(area)}>{a.nome}</button> ou <button type="button" className="elo" onClick={() => demo('admin')}>Administrador</button>.</p>}
      {!info.demo && <p className="entra-ficha nota-demo">Esqueceu a senha? Peça uma nova ao administrador do sistema.</p>}
    </form>
  </div>;
}
