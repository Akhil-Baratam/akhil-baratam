import './style.css';
import { initCommon, defer3d, gsap, ScrollTrigger, reduce, $ } from './common';
import { mountMap } from './maps/engine';
import { maps } from './maps/defs';

initCommon(140);

/* each map assembles while it travels from the bottom of the screen to the middle */
for (const el of $('[data-map]')) {
  const def = maps[el.dataset.map!];
  if (!def) continue;
  const m = mountMap(el, def, { reduce });
  if (reduce) { m.finish(); continue; }
  ScrollTrigger.create({
    trigger: el.querySelector('.map-scroll'), start: 'top 88%', end: 'center 55%',
    onUpdate: (s) => m.setBuild(s.progress),
    onLeave: () => m.setBuild(1),
  });
}

/* project index: highlight the project in view */
const idx = $<HTMLAnchorElement>('.pidx a');
for (const a of idx) {
  const sec = document.querySelector(a.getAttribute('href')!);
  if (sec) ScrollTrigger.create({ trigger: sec, start: 'top 45%', end: 'bottom 45%', onToggle: (s) => {
    a.classList.toggle('active', s.isActive);
    // keep the active project visible in the (horizontally scrolling) index without moving the page
    const bar = a.parentElement!;
    if (s.isActive && bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: a.offsetLeft - (bar.clientWidth - a.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' });
  } });
}

if (!reduce) {
  for (const f of $('.facts')) {
    gsap.from(f.children, { y: 30, opacity: 0, duration: .9, stagger: .07, ease: 'power3.out', scrollTrigger: { trigger: f, start: 'top 90%', once: true } });
  }
  for (const m of $('.map')) {
    gsap.from(m, { y: 60, opacity: 0, duration: 1.1, ease: 'power3.out', scrollTrigger: { trigger: m, start: 'top 95%', once: true } });
  }
}

/* quieter 3D here, pushed to the edges: hero rings, then one formation per project */
defer3d([4, 3, 2, 6, 5, 1, 8], (x, m, wide) => {
  const e = wide ? x * 1.25 : 0, y = wide ? 0 : -1.6;
  return [
    { x: x, y: wide ? 0 : -1.1, s: m }, { x: e, y, s: .7 * m }, { x: -e, y, s: .7 * m }, { x: e, y, s: .7 * m },
    { x: -e, y, s: .7 * m }, { x: e, y, s: .7 * m }, { x: x * .8, y: 0, s: m },
  ];
});
