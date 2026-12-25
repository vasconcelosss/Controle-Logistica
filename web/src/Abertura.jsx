import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import arena from './marca/arena.webp';
import frente from './marca/arena-frente.webp';
import escudo from './marca/escudo.png';
import { abrirFolhas, calmo } from './Janela.jsx';
import { Icone } from './ui.jsx';

/** A foto da Arena em planos: céu e cidade, letreiro, estádio. O letreiro nasce atrás da cobertura. */
export const Cena = () => <div className="cena">
  <img className="plano fundo" src={arena} alt="" draggable="false" /><i className="veu-ceu" />
  <div className="letreiro" aria-hidden="true"><span>ATLÉTICO</span></div>
  <img className="plano estadio" src={frente} alt="" draggable="false" />
</div>;

/** Janela de avião em vetor: vão de 100 × 140, moldura por fora. Fica nítida em qualquer escala. */
const Aro = () => <svg className="aro" viewBox="-26 -26 152 192" aria-hidden="true">
  <defs><linearGradient id="metal" x1="0" y1="0" x2=".7" y2="1"><stop stopColor="#8d8c93" /><stop offset=".45" stopColor="#4b4a51" /><stop offset="1" stopColor="#26262b" /></linearGradient>
    <linearGradient id="borda" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#141417" /><stop offset="1" stopColor="#6c6b72" /></linearGradient>
    <linearGradient id="trilho" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#3a3a40" /><stop offset="1" stopColor="#141417" /></linearGradient></defs>
  {[[21, 7, 'url(#trilho)'], [16.4, 2.6, '#050506'], [8.8, 12.8, 'url(#metal)'], [1.6, 3.6, 'url(#borda)']].map(([d, t, c]) => <rect key={d} x={-d} y={-d} width={100 + 2 * d} height={140 + 2 * d} rx={42 + d} fill="none" stroke={c} strokeWidth={t} />)}
  <rect x="-.2" y="-.2" width="100.4" height="140.4" rx="42.2" fill="none" stroke="#ffe3a6" strokeOpacity=".7" strokeWidth=".5" />
</svg>;

export default function Abertura({ aoEntrar, direto, info }) {
  const ref = useRef(), pular = useRef(() => {}), [pronta, setPronta] = useState(false), saindo = useRef(false);
  useEffect(() => {
    const el = ref.current, q = s => el.querySelector(s), qs = s => el.querySelectorAll(s);
    if (direto || calmo()) { el.classList.add('aberta'); setPronta(true); if (!direto) gsap.from(el, { opacity: 0, duration: .4 }); }
    let vivo = true, ctx, soltar = () => {};
    if (!direto && !calmo()) Promise.race([Promise.all([q('.heroi img'), ...qs('.vista .plano')].map(i => i.decode().catch(() => {}))), new Promise(r => setTimeout(r, 6000))]).then(() => {
      if (!vivo) return;
      ctx = gsap.context(() => {
        const W = innerWidth, H = innerHeight, h0 = Math.min(H * .64, W * .72 * 1.4), w0 = h0 / 1.4, S = Math.max(W / w0, H / h0) * 1.34, alturaCena = Math.max(H, W * .5625) * 1.03;
        const vista = q('.vista'), mold = q('.moldura'), brasao = q('.heroi .brasao'), parede = q('.parede'), cena = q('.vista .cena'), passo = { p: 0 };
        gsap.set(mold, { width: w0 * 2, height: h0 * 2, xPercent: -50, yPercent: -50 });
        // caminhar em velocidade constante em direção à janela = crescimento exponencial
        const quadro = () => {
          const s = S ** passo.p, w = w0 * s, h = h0 * s;
          vista.style.clipPath = passo.p === 1 ? 'none' : `inset(${(H - h) / 2}px ${(W - w) / 2}px round ${w * .42}px)`;
          gsap.set(mold, { scale: s / 2 }); gsap.set(parede, { scale: s ** 1.12, opacity: Math.min(1, Math.max(0, 3.4 - s)) });
        };
        quadro();
        const c = brasao.getBoundingClientRect(), alvo = h0 * .5 / c.height, meio = { x: W / 2 - c.left - c.width / 2, y: H / 2 - c.top - c.height / 2 };
        el.classList.add('rodando');

        // 1. chegada: o escudo acende sobre a persiana listrada, que sobe
        const chega = gsap.timeline({ defaults: { ease: 'power2.out' } });
        chega.set(brasao, { ...meio, force3D: false }).set(vista, { visibility: 'hidden' })
          .fromTo(brasao, { opacity: 0, scale: alvo * 1.2 }, { force3D: false, opacity: 1, scale: alvo, duration: 1.1, ease: 'power3.out' }, .15)
          .fromTo(q('.reflexo'), { backgroundPositionX: '140%' }, { backgroundPositionX: '-60%', duration: 1.1, ease: 'power1.inOut' }, .5)
          .fromTo([mold, q('.halo')], { opacity: 0 }, { opacity: 1, duration: .8 }, .75)
          .fromTo(q('.persiana'), { '--led-y': 0 }, { '--led-y': 1, duration: .8, ease: 'power2.inOut' }, .9)
          .set(vista, { visibility: 'inherit' }, 1.7)
          .to(q('.persiana'), { yPercent: -101, duration: 1.25, ease: 'power3.inOut' }, 1.75)
          .fromTo(qs('.parede .sobe > *'), { yPercent: 110 }, { yPercent: 0, duration: .8, stagger: .08, ease: 'power3.out' }, 2.1)
          .fromTo(q('.role'), { opacity: 0 }, { opacity: 1, duration: .5 }, 2.75);

        // 2. travessia: comandada pela rolagem, nos dois sentidos
        const travessia = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
        travessia.to(passo, { p: 1, duration: 6, onUpdate: quadro }, 0)
          .to(q('.role'), { opacity: 0, duration: .5 }, 0)
          .fromTo(cena, { scale: 2.1, y: alturaCena * .53 }, { scale: 1, y: 0, duration: 7.6, ease: 'sine.inOut' }, 0)
          .fromTo(q('.vista .veu-ceu'), { opacity: 0 }, { opacity: 1, duration: 3 }, 4)
          .fromTo(brasao, { ...meio, scale: alvo }, { force3D: false, x: 0, y: 0, scale: 1, duration: 4, ease: 'power2.inOut', immediateRender: false }, 1)
          .fromTo(q('.vista .letreiro span'), { yPercent: 135, fontStretch: '62%' }, { yPercent: 0, fontStretch: '125%', duration: 2.6, ease: 'power2.out' }, 6)
          .fromTo(q('.vista .sombra-base'), { opacity: 0 }, { opacity: 1, duration: 2 }, 5.6)
          .fromTo(qs('.heroi .sobe > *'), { yPercent: 110 }, { yPercent: 0, duration: 1.3, stagger: .22, ease: 'power2.out' }, 7);

        const alvoP = { v: 0 }; let auto, fechou = false;
        const aplicar = () => { travessia.progress(alvoP.v); const f = alvoP.v > .9995; if (f !== fechou) { fechou = f; el.classList.toggle('aberta', f); setPronta(f); } };
        const ate = (v, d, ease = 'power3.out') => gsap.to(alvoP, { v, duration: d, ease, overwrite: true, onUpdate: aplicar });
        const esperar = t => { auto?.kill(); auto = gsap.delayedCall(t, () => alvoP.v < 1 && ate(1, 5.2 * (1 - alvoP.v) + .5, 'sine.inOut')); };
        chega.eventCallback('onComplete', () => esperar(1.7)); // quem não rola também atravessa
        let destino = 0, y0 = null;
        const rolar = dy => {
          if (saindo.current) return;
          if (chega.progress() < 1) { chega.timeScale(2.4); return; }
          if (!gsap.isTweening(alvoP) || auto?.progress() === 1) destino = alvoP.v;
          destino = Math.min(1, Math.max(0, destino + dy / (H * 2.6))); ate(destino, .9);
          if (destino > 0 && destino < 1) esperar(1.9); else auto?.kill();
        };
        const roda = e => { e.preventDefault(); rolar(e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY); };
        const toque = e => { const y = e.touches[0].clientY; if (y0 !== null) rolar((y0 - y) * 2.2); y0 = y; }, fimToque = () => { y0 = null; };
        const tecla = e => { if (e.target.closest?.('button')) return e.key === 'Escape' && pular.current(); const d = { ArrowDown: 260, PageDown: 700, ' ': 700, ArrowUp: -260, PageUp: -700 }[e.key]; if (d) rolar(d); else if (e.key === 'Escape') pular.current(); };
        pular.current = () => { auto?.kill(); chega.progress(1); ate(1, .9, 'power2.inOut'); };
        el.addEventListener('wheel', roda, { passive: false }); el.addEventListener('touchmove', toque, { passive: true }); el.addEventListener('touchend', fimToque); addEventListener('keydown', tecla);
        // a medida da janela depende da tela: se ela mudar no meio, vai direto para o fim
        const mudou = () => { if (innerWidth !== W || Math.abs(innerHeight - H) > 120) { auto?.kill(); chega.progress(1); gsap.killTweensOf(alvoP); alvoP.v = 1; aplicar(); soltar(); } }; addEventListener('resize', mudou);
        soltar = () => { auto?.kill(); gsap.killTweensOf(alvoP); el.removeEventListener('wheel', roda); el.removeEventListener('touchmove', toque); removeEventListener('keydown', tecla); removeEventListener('resize', mudou); };
      }, el);
    });
    // profundidade: cada plano responde ao ponteiro em uma velocidade
    let mover;
    if (!calmo() && matchMedia('(pointer: fine)').matches) {
      const p = [['.fundo', -9], ['.letreiro', -20], ['.estadio', 16]].map(([s, k]) => [k, gsap.quickTo(q('.vista ' + s), 'x', { duration: 1.1, ease: 'power3' }), gsap.quickTo(q('.vista ' + s), 'y', { duration: 1.1, ease: 'power3' })]);
      mover = e => { const x = e.clientX / innerWidth - .5, y = e.clientY / innerHeight - .5; for (const [k, fx, fy] of p) { fx(x * k); fy(y * k * .5); } };
      addEventListener('pointermove', mover);
    }
    return () => { vivo = false; soltar(); ctx?.revert(); if (mover) removeEventListener('pointermove', mover); };
  }, []);
  // a própria foto vira a janela: parte ao meio e abre para o acesso
  const entrar = async () => {
    if (saindo.current) return; saindo.current = true; 
    const el = ref.current; aoEntrar('montar');
    if (calmo()) await gsap.to(el, { opacity: 0, duration: .25 });
    else {
      el.classList.add('partida');
      const t = gsap.timeline().to(el.querySelectorAll('.heroi, .topo-abertura'), { opacity: 0, duration: .25 }).to(el.querySelectorAll('.meia-luz'), { opacity: 1, duration: .2 }, .1);
      abrirFolhas(el.querySelector('.metades'), t, .22, 1.35, 104, 'power3.inOut');
      await t;
    }
    aoEntrar('fim');
  };
  return <section className="abertura" ref={ref} aria-label="Abertura">
    <div className="vista"><Cena /><i className="sombra-base" /></div>
    <div className="metades" aria-hidden="true">
      <div className="folha esq foto"><div className="lona"><Cena /><i className="sombra-base" /></div><i className="sombra" /><i className="meia-luz" /></div>
      <div className="folha dir foto"><div className="lona"><Cena /><i className="sombra-base" /></div><i className="sombra" /><i className="meia-luz" /></div>
    </div>
    <i className="halo" aria-hidden="true" />
    <div className="moldura" aria-hidden="true"><div className="vao"><div className="persiana"><i /></div></div><Aro /></div>
    <div className="parede" aria-hidden="true"><p className="alto"><span className="sobe"><span>Do embarque</span></span></p><p className="baixo"><span className="sobe"><span>ao saldo</span></span><span className="sobe"><span>zerado</span></span></p></div>
    <p className="role" aria-hidden="true">Role para atravessar<i /></p>
    <div className="topo-abertura">{!pronta && <button className="pular" onClick={() => pular.current()}>Pular abertura</button>}</div>
    <div className="heroi">
      <div className="brasao"><img src={escudo} alt="Escudo do Clube Atlético Mineiro" /><i className="reflexo" style={{ WebkitMaskImage: `url(${escudo})`, maskImage: `url(${escudo})` }} /></div>
      <div className="dizeres">
        <h1><span className="sobe"><span>Prestação de contas</span></span><span className="sobe"><span>dos jogos e viagens</span></span></h1>
        <div className="sobe"><p>Adiantamentos, notas fiscais e conciliação em um só lugar.{info.demo && ' Demonstração com dados fictícios.'}</p></div>
      </div>
      <div className="sobe chamada" inert={!pronta}><button className="botao forte grande" onClick={entrar}>Entrar <Icone n="seta" /></button></div>
    </div>
  </section>;
}
