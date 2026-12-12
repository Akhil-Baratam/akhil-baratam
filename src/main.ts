import './style.css';
import { initCommon, defer3d, gsap, reduce, $ } from './common';

/* stack marquee: tool logos, loaded as their own small chunk just before the section scrolls into view */
{
  const t = document.querySelector<HTMLElement>('.marquee .track');
  if (t) {
    const load = () => import('./stack-icons').then(({ stackIcons }) => {
      const sprite = `<svg class="sprite" aria-hidden="true" focusable="false">${stackIcons.map((x, i) => `<symbol id="lg${i}" viewBox="${x.viewBox}"><path d="${x.path}"/></symbol>`).join('')}</svg>`;
      const item = (dup: boolean) => (x: (typeof stackIcons)[number], i: number) =>
        `<li${dup ? ' aria-hidden="true"' : ''} style="--c:${x.color}"><svg role="img" aria-label="${x.label}" fill="currentColor"><title>${x.label}</title><use href="#lg${i}"/></svg></li>`;
      t.insertAdjacentHTML('beforebegin', sprite);
      t.innerHTML = stackIcons.map(item(false)).join('') + stackIcons.map(item(true)).join('');
    });
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: '800px 0px' });
      io.observe(t);
    } else load();
  }
}

initCommon();

if (!reduce) {
  /* animated count-ups (numbers are real in the HTML, so no-JS readers see them) */
  for (const b of $('[data-count]')) {
    const n = +b.dataset.count!, suf = b.dataset.suffix || '', o = { v: 0 };
    gsap.to(o, { v: n, duration: 1.6, ease: 'power3.out', delay: .6, scrollTrigger: { trigger: b, start: 'top 92%', once: true }, onUpdate: () => { b.textContent = Math.round(o.v) + suf; } });
  }
  gsap.from('.tldr li', { y: 40, opacity: 0, duration: 1, stagger: .08, ease: 'power3.out', delay: .8 });
  for (const g of ['.jobs .job', '.pcta .pc-card', '.skills > .sk']) {
    gsap.from(g, { y: 60, opacity: 0, duration: 1, stagger: .1, ease: 'power3.out', scrollTrigger: { trigger: g, start: 'top 88%', once: true } });
  }
  /* skills cards: a soft spotlight follows the pointer */
  if (matchMedia('(pointer: fine)').matches) for (const c of $('.sk')) {
    c.addEventListener('pointermove', (e) => { const r = c.getBoundingClientRect(); c.style.setProperty('--mx', e.clientX - r.left + 'px'); c.style.setProperty('--my', e.clientY - r.top + 'px'); });
  }
  /* experience: the git log line draws down as you read */
  const gl = document.querySelector<HTMLElement>('.gitlog');
  if (gl) gsap.fromTo(gl, { '--g': 0 }, { '--g': 1, ease: 'none', scrollTrigger: { trigger: gl, start: 'top 75%', end: 'bottom 55%', scrub: true } });
}

/* 3D formations per section, built from servers, laptops, databases, routers and containers:
   hero helm wheel, about network globe, experience gear pair, projects cloud, stack network topology, contact terminal window */
defer3d([0, 1, 5, 3, 9, 8], (x, m, wide) => {
  const yo = wide ? 0 : -1.1;
  return [
    { x, y: yo, s: m }, { x: -x, y: yo * .2, s: .95 * m }, { x: wide ? x * 1.3 : x * .95, y: 0, s: (wide ? .72 : .9) * m },
    { x: -x * .9, y: 0, s: .8 * m }, { x: wide ? x * .6 : 0, y: -.4, s: m }, { x: x * .8, y: 0, s: m },
  ];
});
