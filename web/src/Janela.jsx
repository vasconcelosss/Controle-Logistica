// A janela: duas folhas alvinegras com dobradiça nas laterais. Fecha, troca o conteúdo por trás e abre.
import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import escudo from './marca/escudo-p.png';
export const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const Folhas = ({ className = '' }) => <>
  <div className={`folha esq ${className}`}><i className="sombra" /></div>
  <div className={`folha dir ${className}`}><i className="sombra" /></div></>;

/** Movimento comum a todas as aberturas em 3D. */
export function abrirFolhas(raiz, tl, em, dur, ang = 112, ease = 'power2.inOut') {
  const q = s => raiz.querySelectorAll(s);
  return tl.to(q('.folha.esq'), { rotateY: -ang, duration: dur, ease }, em).to(q('.folha.dir'), { rotateY: ang, duration: dur, ease }, em)
    .to(q('.folha .sombra'), { opacity: .6, duration: dur * .8, ease: 'power1.in' }, em);
}
let pedido = null, ocupado = false;
/** Fecha a janela, executa troca() com a tela coberta e abre de novo. Se troca() falhar, abre e devolve o erro. */
export const atravessar = async (troca, texto = '') => {
  if (ocupado || !pedido) return troca();
  ocupado = true; try { return await pedido(troca, texto); } finally { ocupado = false; }
};
export function CamadaJanela() {
  const ref = useRef(), [texto, setTexto] = useState('');
  useEffect(() => {
    const el = ref.current, q = s => el.querySelectorAll(s);
    pedido = async (troca, t) => {
      setTexto(t); el.hidden = false; let erro, r;
      const roda = async () => { try { r = await troca(); } catch (e) { erro = e; } await new Promise(f => setTimeout(f, 60)); };
      if (calmo()) {
        gsap.set(q('.folha'), { rotateY: 0 }); gsap.set(q('.sombra'), { opacity: 0 }); gsap.set(q('.miolo'), { opacity: 1, scale: 1 });
        await gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: .15 }); await roda(); await gsap.to(el, { opacity: 0, duration: .2 }); gsap.set(el, { opacity: 1 });
      } else {
        gsap.set(q('.folha.esq'), { rotateY: -98 }); gsap.set(q('.folha.dir'), { rotateY: 98 }); gsap.set(q('.sombra'), { opacity: .6 }); gsap.set(q('.miolo'), { opacity: 0, scale: .86 }); gsap.set(q('.fresta'), { scaleX: 0, opacity: 0 }); gsap.set(q('.barra b'), { scaleX: 0 });
        await gsap.timeline().to(q('.folha'), { rotateY: 0, duration: .58, ease: 'power3.in' }).to(q('.sombra'), { opacity: 0, duration: .5 }, .1)
          .to(q('.miolo'), { opacity: 1, scale: 1, duration: .32, ease: 'power2.out' }, .5).to(q('.barra b'), { scaleX: .7, duration: .4, ease: 'power1.out' }, .55);
        await roda();
        const tl = gsap.timeline().to(q('.barra b'), { scaleX: 1, duration: .16 }).to(q('.fresta'), { scaleX: 1, opacity: 1, duration: .24, ease: 'power2.in' }, .1)
          .to(q('.miolo'), { scale: 1.35, opacity: 0, duration: .5, ease: 'power2.in' }, .22).to(q('.fresta'), { opacity: 0, duration: .3 }, .45);
        await abrirFolhas(el, tl, .3, .95, 100);
      }
      el.hidden = true; if (erro) throw erro; return r;
    };
    return () => { pedido = null; };
  }, []);
  return <div className="janela" ref={ref} hidden role="status"><Folhas /><i className="fresta" /><div className="miolo"><img src={escudo} alt="" /><span className="barra"><b /></span><p>{texto}</p></div></div>;
}
