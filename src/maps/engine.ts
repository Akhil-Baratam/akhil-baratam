/* A small engine for animated architecture maps.
   Each map is data: zones, nodes and edges, each tagged with the build step it appears in,
   plus "flows" (routes that packets travel). The map assembles itself as you scroll,
   then carries traffic for the chosen flow. Nodes are buttons that explain themselves. */

export type Kind = 'edge' | 'net' | 'app' | 'data' | 'ops' | 'ci' | 'ext' | 'plan';
export type Side = 'l' | 'r' | 't' | 'b';
export type Box = { id: string; x: number; y: number; w: number; h: number; step: number };
export type Zone = Box & { t: string; k: 'cloud' | 'vpc' | 'pub' | 'prv' | 'iso' | 'k8s' | 'ns' | 'plan' | 'ci' };
export type Node = Box & { t: string; s: string; k: Kind; info: string };
export type Edge = {
  id: string; step: number; a?: string; b?: string; as?: Side; bs?: Side; ao?: number; bo?: number;
  via?: [number, number][]; d?: string; dash?: boolean; arrow?: boolean; label?: string;
};
export type Flow = { id: string; label: string; c: 'mint' | 'coral' | 'sky' | 'amber'; routes: string[][]; caption: string };
export type MapDef = { id: string; vb: [number, number]; zones: Zone[]; nodes: Node[]; edges: Edge[]; flows: Flow[]; log: string[][]; unit: string };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
type P = [number, number];

function anchor(b: Box, s: Side, o = 0): P {
  switch (s) {
    case 'l': return [b.x, b.y + b.h / 2 + o];
    case 'r': return [b.x + b.w, b.y + b.h / 2 + o];
    case 't': return [b.x + b.w / 2 + o, b.y];
    default: return [b.x + b.w / 2 + o, b.y + b.h];
  }
}
function sides(a: Box, b: Box): [Side, Side] {
  if (b.x >= a.x + a.w) return ['r', 'l'];
  if (b.x + b.w <= a.x) return ['l', 'r'];
  return b.y >= a.y + a.h ? ['b', 't'] : ['t', 'b'];
}
const horiz = (s: Side) => s === 'l' || s === 'r';

/* orthogonal route with rounded corners */
function route(a: Box, b: Box, e: Edge): { d: string; pts: P[] } {
  const [ds, dt] = sides(a, b);
  const as = e.as ?? ds, bs = e.bs ?? dt;
  const p1 = anchor(a, as, e.ao), p2 = anchor(b, bs, e.bo);
  let pts: P[];
  if (e.via) pts = [p1, ...e.via, p2];
  else if (horiz(as) && horiz(bs)) { const mx = Math.round((p1[0] + p2[0]) / 2); pts = p1[1] === p2[1] ? [p1, p2] : [p1, [mx, p1[1]], [mx, p2[1]], p2]; }
  else if (!horiz(as) && !horiz(bs)) { const my = Math.round((p1[1] + p2[1]) / 2); pts = p1[0] === p2[0] ? [p1, p2] : [p1, [p1[0], my], [p2[0], my], p2]; }
  else if (horiz(as)) pts = [p1, [p2[0], p1[1]], p2];
  else pts = [p1, [p1[0], p2[1]], p2];
  let d = `M${p1[0]} ${p1[1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1], [cx, cy] = pts[i], [nx, ny] = pts[i + 1];
    const l1 = Math.hypot(cx - px, cy - py), l2 = Math.hypot(nx - cx, ny - cy);
    const r = Math.min(12, l1 / 2, l2 / 2);
    if (!r) { d += ` L${cx} ${cy}`; continue; }
    const ax = cx - ((cx - px) / l1) * r, ay = cy - ((cy - py) / l1) * r;
    const bx = cx + ((nx - cx) / l2) * r, by = cy + ((ny - cy) / l2) * r;
    d += ` L${ax.toFixed(1)} ${ay.toFixed(1)} Q${cx} ${cy} ${bx.toFixed(1)} ${by.toFixed(1)}`;
  }
  d += ` L${p2[0]} ${p2[1]}`;
  return { d, pts };
}

export function mountMap(root: HTMLElement, def: MapDef, opts: { reduce: boolean }) {
  const svg = root.querySelector<SVGSVGElement>('.map-svg')!;
  const info = root.querySelector<HTMLElement>('.map-info')!;
  const logEl = root.querySelector<HTMLElement>('.map-log-body');
  const flowsEl = root.querySelector<HTMLElement>('.map-flows')!;
  const meter = root.querySelector<HTMLElement>('.map-meter');
  const boxes = new Map<string, Box>();
  def.zones.forEach((z) => boxes.set(z.id, z));
  def.nodes.forEach((n) => boxes.set(n.id, n));
  const S = 1 + Math.max(...[...def.zones, ...def.nodes, ...def.edges].map((p) => p.step));

  /* edge geometry */
  const geo = new Map<string, string>();
  const labels: string[] = [];
  for (const e of def.edges) {
    if (e.d) { geo.set(e.id, e.d); continue; }
    const a = boxes.get(e.a!), b = boxes.get(e.b!);
    if (!a || !b) throw new Error(`map ${def.id}: edge ${e.id} has an unknown end`);
    const r = route(a, b, e);
    geo.set(e.id, r.d);
    if (e.label) {
      // put the label on the longest straight run
      let best = 0, at: P = r.pts[0], vert = false;
      for (let i = 1; i < r.pts.length; i++) {
        const [x1, y1] = r.pts[i - 1], [x2, y2] = r.pts[i], l = Math.hypot(x2 - x1, y2 - y1);
        if (l > best) { best = l; at = [(x1 + x2) / 2, (y1 + y2) / 2]; vert = x1 === x2; }
      }
      labels.push(`<text class="el pc" data-step="${e.step}" x="${at[0] + (vert ? 8 : 0)}" y="${at[1] + (vert ? 4 : -7)}" text-anchor="${vert ? 'start' : 'middle'}">${esc(e.label)}</text>`);
    }
  }

  const [W, H] = def.vb;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.style.setProperty('--ar', `${W} / ${H}`);
  svg.innerHTML = `
    <defs><marker id="ah-${def.id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#5cc8ff"/></marker></defs>
    ${def.zones.map((z) => `<g class="zone z-${z.k} pc" data-id="${z.id}" data-step="${z.step}"><rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="16"/><text x="${z.x + 14}" y="${z.y + 22}">${esc(z.t)}</text></g>`).join('')}
    ${def.edges.map((e) => `<path class="edge pc${e.dash ? ' dash' : ''}" data-id="${e.id}" data-step="${e.step}" d="${geo.get(e.id)}" pathLength="1"${e.arrow === false || e.dash ? '' : ` marker-end="url(#ah-${def.id})"`}/>`).join('')}
    ${labels.join('')}
    <g class="packets"></g>
    ${def.nodes.map((n) => `<g class="node k-${n.k} pc" data-id="${n.id}" data-step="${n.step}" tabindex="0" role="button" aria-label="${esc(n.t + ', ' + n.s)}" transform="translate(${n.x} ${n.y})"><g class="nb"><rect class="bg" width="${n.w}" height="${n.h}" rx="12"/><rect class="acc" x="0" y="${n.h / 2 - 12}" width="4" height="24" rx="2"/><text class="rt" x="16" y="${n.h / 2 - 3}">${esc(n.t)}</text><text class="rs" x="16" y="${n.h / 2 + 16}">${esc(n.s)}</text>${n.k === 'plan' ? `<text class="tagp" x="${n.w - 12}" y="18" text-anchor="end">PLANNED</text>` : ''}</g></g>`).join('')}`;

  const pcs = [...svg.querySelectorAll<SVGElement>('.pc')];
  const packets = svg.querySelector('.packets')!;
  const nodeEls = new Map([...svg.querySelectorAll<SVGGElement>('.node')].map((g) => [g.dataset.id!, g]));
  const edgeEls = new Map([...svg.querySelectorAll<SVGPathElement>('.edge')].map((p) => [p.dataset.id!, p]));

  /* console replay */
  if (logEl) logEl.innerHTML = def.log.map((ls, i) => ls.map((l) => `<div class="tl" data-step="${i}">${esc(l)}</div>`).join('')).join('');
  const lines = logEl ? [...logEl.querySelectorAll<HTMLElement>('.tl')] : [];

  /* flows */
  flowsEl.innerHTML = def.flows.map((f) => `<button type="button" class="fl fl-${f.c}" data-flow="${f.id}" aria-pressed="false">${esc(f.label)}</button>`).join('');
  const btns = [...flowsEl.querySelectorAll<HTMLButtonElement>('.fl')];

  let count = -1, built = false, locked = false, flow: Flow | null = null, sel: string | null = null;

  const caption = () => {
    if (!built && !locked) return `<p class="mi-k">Building</p><p>Keep scrolling and the map assembles piece by piece. Tap any box to see what it does.</p>`;
    return flow ? `<p class="mi-k">${esc(flow.label)}</p><p>${esc(flow.caption)}</p>` : '';
  };
  const showInfo = (id: string | null) => {
    const n = id ? def.nodes.find((x) => x.id === id) : null;
    info.innerHTML = n ? `<p class="mi-k">${esc(n.t)} <span>${esc(n.s)}</span></p><p>${esc(n.info)}</p>` : caption();
  };

  const lengthOf = (d: string) => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
    const l = p.getTotalLength();
    p.remove();
    return l;
  };

  function setFlow(f: Flow | null) {
    flow = f;
    btns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.flow === f?.id)));
    root.classList.toggle('flowing', !!f);
    const hotE = new Set(f ? f.routes.flat() : []);
    const hotN = new Set<string>();
    if (f) for (const id of hotE) { const e = def.edges.find((x) => x.id === id); if (e?.a) hotN.add(e.a); if (e?.b) hotN.add(e.b); }
    edgeEls.forEach((el, id) => { el.classList.toggle('hot', hotE.has(id)); el.dataset.c = hotE.has(id) ? f!.c : ''; });
    nodeEls.forEach((el, id) => { el.classList.toggle('hot', hotN.has(id)); el.dataset.c = hotN.has(id) ? f!.c : ''; });
    let html = '';
    if (f && !opts.reduce) {
      f.routes.forEach((r, ri) => {
        const d = r.map((id) => geo.get(id)!).join(' ').replace(/ M/g, ' L');
        const dur = Math.max(1.6, lengthOf(d) / 230);
        for (let k = 0; k < 3; k++) {
          html += `<circle r="5" class="pk pk-${f.c}"><animateMotion dur="${dur.toFixed(2)}s" begin="${((k * dur) / 3 + ri * .35).toFixed(2)}s" repeatCount="indefinite" path="${d}" rotate="auto"/></circle>`;
        }
      });
    }
    packets.innerHTML = html;
    if (!sel) showInfo(null);
  }

  function setCount(n: number) {
    if (n === count) return;
    count = n;
    for (const p of pcs) p.classList.toggle('on', +p.dataset.step! < n);
    for (const l of lines) l.classList.toggle('on', +l.dataset.step! < n);
    if (logEl && lines.length) {
      const vis = lines.filter((l) => l.classList.contains('on'));
      const last = vis[vis.length - 1];
      const view = logEl.parentElement!;
      logEl.style.transform = last ? `translateY(${Math.min(0, view.clientHeight - 12 - (last.offsetTop + last.offsetHeight))}px)` : '';
    }
    const done = n >= S;
    if (meter) meter.textContent = `${Math.min(n, S) < 0 ? 0 : Math.min(n, S)}/${S} ${def.unit}`;
    if (done !== built) {
      built = done;
      root.classList.toggle('built', built);
      if (built && !flow) setFlow(def.flows[0]);
      else if (!sel) showInfo(null);
    }
  }

  /* interaction */
  btns.forEach((b) => b.addEventListener('click', () => {
    if (!built) { locked = true; setCount(S); }
    sel = null; nodeEls.forEach((g) => g.classList.remove('sel'));
    setFlow(def.flows.find((f) => f.id === b.dataset.flow)!);
  }));
  nodeEls.forEach((g, id) => {
    const pick = () => {
      sel = sel === id ? null : id;
      nodeEls.forEach((x, k) => x.classList.toggle('sel', k === sel));
      showInfo(sel);
    };
    g.addEventListener('click', pick);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    g.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') showInfo(id); });
    g.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') showInfo(sel); });
    g.addEventListener('focus', () => showInfo(id));
    g.addEventListener('blur', () => showInfo(sel));
  });

  /* save battery: SMIL packets only run while the map is on screen */
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([en]) => { en.isIntersecting ? svg.unpauseAnimations() : svg.pauseAnimations(); }).observe(root);
  }

  setCount(0);
  showInfo(null);
  return {
    steps: S,
    setBuild(p: number) { if (!locked) setCount(Math.max(0, Math.min(S, Math.floor(p * (S + .999))))); },
    finish() { locked = true; setCount(S); },
  };
}
