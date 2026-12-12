/* Shared by both pages: smooth scroll, progress bar, active nav, kinetic headings, reveals, magnetic buttons, tilt cards, deferred 3D. */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import type { Layout } from './scene';

gsap.registerPlugin(ScrollTrigger, SplitText);

export const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const fine = matchMedia('(pointer: fine)').matches;
export const mobile = innerWidth < 760 || !fine;
export const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export { gsap, ScrollTrigger };

export let lenis: Lenis | null = null;

export function initCommon(offset = 80) {
  if (!reduce && fine) {
    lenis = new Lenis({ lerp: .1, anchors: { offset: -offset } });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis!.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  /* reading progress + active nav (in-page links only) */
  const bar = document.querySelector<HTMLElement>('.progress span');
  if (bar) gsap.to(bar, { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: reduce ? true : .3 } });
  for (const a of $<HTMLAnchorElement>('.nav nav a')) {
    const h = a.getAttribute('href')!;
    if (!h.startsWith('#')) continue;
    const sec = document.querySelector(h);
    if (sec) ScrollTrigger.create({ trigger: sec, start: 'top 50%', end: 'bottom 50%', onToggle: (s) => a.classList.toggle('active', s.isActive) });
  }

  if (reduce) return;

  document.fonts.ready.then(() => {
    for (const el of $('.split')) {
      const isH1 = el.tagName === 'H1';
      const s = SplitText.create(el, { type: isH1 ? 'lines,chars' : 'lines,words', linesClass: 'line', charsClass: 'char', mask: 'lines' });
      gsap.from(isH1 ? s.chars : s.words, {
        yPercent: 110, rotate: isH1 ? 6 : 3, opacity: 0, duration: isH1 ? 1.1 : .9, ease: 'expo.out', stagger: isH1 ? .035 : .04,
        delay: isH1 ? .15 : 0,
        scrollTrigger: isH1 ? undefined : { trigger: el, start: 'top 85%', once: true },
      });
    }
    ScrollTrigger.refresh();
  });

  for (const el of $('.reveal')) {
    gsap.from(el, { y: 28, opacity: 0, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 90%', once: true }, delay: el.closest('.hero') ? .55 : 0 });
  }

  if (fine) {
    for (const b of $('.magnetic')) {
      const xT = gsap.quickTo(b, 'x', { duration: .5, ease: 'power3' }), yT = gsap.quickTo(b, 'y', { duration: .5, ease: 'power3' });
      b.addEventListener('pointermove', (e) => { const r = b.getBoundingClientRect(); xT((e.clientX - r.left - r.width / 2) * .25); yT((e.clientY - r.top - r.height / 2) * .35); });
      b.addEventListener('pointerleave', () => { xT(0); yT(0); });
    }
    for (const c of $('.tilt')) {
      const rx = gsap.quickTo(c, 'rotationX', { duration: .6, ease: 'power3' }), ry = gsap.quickTo(c, 'rotationY', { duration: .6, ease: 'power3' });
      gsap.set(c, { transformPerspective: 900 });
      c.addEventListener('pointermove', (e) => {
        const r = c.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        rx((.5 - py) * 7); ry((px - .5) * 9);
        c.style.setProperty('--mx', px * 100 + '%'); c.style.setProperty('--my', py * 100 + '%');
      });
      c.addEventListener('pointerleave', () => { rx(0); ry(0); });
    }
  }
}

/* 3D: loaded after the page is interactive, skipped on data saver or without WebGL */
function webgl() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}
function boot3d(seq: number[], layout: (x: number, m: number, wide: boolean) => Layout[]) {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (nav.connection?.saveData || (nav.deviceMemory && nav.deviceMemory < 2) || !webgl()) return;
  const canvas = document.getElementById('gl') as HTMLCanvasElement | null;
  if (!canvas) return;
  import('./scene').then(({ createScene }) => {
    const s = createScene({ canvas, mobile, still: reduce, seq, layout });
    const secs = $('[data-shape]');
    let box: { top: number; h: number }[] = [];
    const measure = () => {
      box = secs.map((e) => {
        const o = e.parentElement?.classList.contains('pin-spacer') ? e.parentElement : e;
        const r = o.getBoundingClientRect();
        return { top: r.top + scrollY, h: r.height || 1 };
      });
    };
    const update = () => {
      const mid = scrollY + innerHeight * .5;
      let i = 0;
      while (i < box.length - 1 && box[i + 1].top <= mid) i++;
      const top = box[i].top, hgt = box[i].h;
      const f = i === secs.length - 1 ? 0 : clamp01((mid - top) / hgt);
      s.setProgress(i + smooth(.55, 1, f), lenis ? lenis.velocity : 0);
    };
    measure();
    update();
    ScrollTrigger.addEventListener('refresh', () => { measure(); update(); });
    if (lenis) lenis.on('scroll', update); else addEventListener('scroll', update, { passive: true });
    s.ready.then(() => { s.start(); s.draw(); requestAnimationFrame(() => canvas.classList.add('on')); });
  });
}

/* Start the 3D on the first sign of a visitor (pointer, touch, scroll, key) or after a short wait,
   so the first paint and the first interaction never compete with WebGL setup. */
export function defer3d(seq: number[], layout: (x: number, m: number, wide: boolean) => Layout[]) {
  let booted = false;
  const evts = mobile ? ['pointerdown', 'touchstart', 'wheel', 'keydown'] : ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown'];
  const go = () => {
    if (booted) return; booted = true;
    evts.forEach((e) => removeEventListener(e, go));
    ('requestIdleCallback' in window ? requestIdleCallback : (cb: () => void) => setTimeout(cb, 50))(() => boot3d(seq, layout));
  };
  const arm = () => { evts.forEach((e) => addEventListener(e, go, { passive: true, once: true })); if (!mobile) setTimeout(go, 2500); };
  if (document.readyState === 'complete') arm(); else addEventListener('load', arm, { once: true });
}
