import {
  WebGLRenderer, Scene, PerspectiveCamera, FogExp2, Color, BoxGeometry, CylinderGeometry, InstancedMesh,
  MeshStandardMaterial, Object3D, HemisphereLight, DirectionalLight, PointLight, Group, BufferGeometry,
  BufferAttribute, LineSegments, LineBasicMaterial, Points, PointsMaterial, AdditiveBlending,
  ACESFilmicToneMapping, DynamicDrawUsage, Vector2, CanvasTexture,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Layout = { x: number; y: number; s: number };
/* seq: which formation each [data-shape] section uses. layout: where it sits, given the side offset x, a size factor m and whether the screen is wide. */
type Opts = { canvas: HTMLCanvasElement; mobile: boolean; still: boolean; seq: number[]; layout: (x: number, m: number, wide: boolean) => Layout[] };

const TAU = Math.PI * 2;
const rand = mulberry(7);
function mulberry(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const ease = (t: number) => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/* ---------- the devices: small low-poly models, each part with a shade and a glow ---------- */
const SERVER = 0, LAPTOP = 1, DB = 2, ROUTER = 3, BOX = 4;
type Part = [BufferGeometry, number, number]; // geometry, shade, glow
function model(parts: Part[]) {
  for (const [g, shade, glow] of parts) {
    const n = g.attributes.position.count;
    g.setAttribute('color', new BufferAttribute(new Float32Array(n * 3).fill(shade), 3));
    g.setAttribute('glow', new BufferAttribute(new Float32Array(n).fill(glow), 1));
  }
  return mergeGeometries(parts.map((p) => p[0]))!;
}
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r: number, h: number, y = 0, seg = 16) => new CylinderGeometry(r, r, h, seg, 1).translate(0, y, 0);
function devices(): BufferGeometry[] {
  // rack server: a tower with three lit drive bays and status lights
  const server: Part[] = [[box(.8, 1, .62), .42, 0]];
  for (const y of [.3, 0, -.3]) { server.push([box(.5, .06, .03, -.06, y, .31), 1, 1]); server.push([box(.07, .07, .03, .29, y, .31), 1, 1.4]); }
  // laptop: base, keyboard, and a lit screen tilted back from the hinge
  const screen = (w: number, h: number, d: number, z: number) => new BoxGeometry(w, h, d).translate(0, h / 2, z).rotateX(-.28).translate(0, -.27, -.27);
  const laptop: Part[] = [[box(.95, .05, .62, 0, -.3, 0), .55, 0], [box(.7, .012, .3, 0, -.27, .08), .35, 0], [screen(.95, .64, .04, 0), .5, 0], [screen(.82, .52, .01, .025).translate(0, .02, 0), 1, 1]];
  // database: three stacked disks with lit seams
  const db: Part[] = [];
  for (const y of [.34, 0, -.34]) { db.push([cyl(.4, .28, y), .45, 0]); db.push([cyl(.405, .03, y + .155), 1, 1]); }
  // router: flat box, a row of port lights, two antennas
  const router: Part[] = [[box(1, .22, .6, 0, -.1, 0), .45, 0]];
  for (let k = 0; k < 5; k++) router.push([box(.07, .05, .03, -.3 + k * .15, -.1, .3), 1, 1.4]);
  for (const x of [-.36, .36]) router.push([new CylinderGeometry(.03, .03, .55, 6).translate(0, .27, 0).rotateZ(x > 0 ? -.2 : .2).translate(x, 0, -.2), .7, 0]);
  // container: a ribbed shipping box with a lit label
  const cont: Part[] = [[box(1, .46, .46), .5, 0]];
  for (let k = 0; k < 7; k++) cont.push([box(.035, .4, .5, -.42 + k * .14, 0, 0), .8, 0]);
  cont.push([box(.3, .07, .01, .28, .14, .235), 1, 1]);
  return [model(server), model(laptop), model(db), model(router), model(cont)];
}

/* ---------- formations, each with the cables between its devices ---------- */
type Shape = { p: Float32Array; links: Uint16Array; spin?: Float32Array; blink?: Uint8Array }; // spin: per device, the centre it turns around (x, y) and its speed
function shapes(n: number, kind: Uint8Array, k: number): Shape[] {
  const make = (f: (i: number, out: number[]) => void) => {
    const a = new Float32Array(n * 3); const o = [0, 0, 0];
    for (let i = 0; i < n; i++) { f(i, o); a[i * 3] = o[0]; a[i * 3 + 1] = o[1]; a[i * 3 + 2] = o[2]; }
    return a;
  };
  const ga = Math.PI * (3 - Math.sqrt(5));
  // shapes drawn as lines: devices are spread evenly along each line, and each cables to the next one on it
  type Line = { pts: number[][]; closed?: boolean; w?: number; g?: number; b?: number };
  const along = (lines: Line[]) => {
    const len = lines.map((l) => { let L = 0; const m = l.pts.length; for (let q = 0; q < (l.closed ? m : m - 1); q++) { const a = l.pts[q], b = l.pts[(q + 1) % m]; L += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); } return L; });
    const wt = lines.map((l, q) => len[q] * (l.w ?? 1)), tot = wt.reduce((x, y) => x + y, 0);
    const cnt = wt.map((x) => Math.max(2, Math.floor((x / tot) * n)));
    let left = n - cnt.reduce((x, y) => x + y, 0);
    for (let q = 0; left > 0; q = (q + 1) % cnt.length, left--) cnt[q]++;
    for (let q = cnt.length - 1; left < 0; q = (q - 1 + cnt.length) % cnt.length) if (cnt[q] > 2) { cnt[q]--; left++; }
    const p = new Float32Array(n * 3), own = new Uint16Array(n), ls: number[] = [];
    let i = 0;
    lines.forEach((l, q) => {
      const m = l.pts.length, c = cnt[q], first = i;
      for (let j = 0; j < c; j++, i++) {
        let d = (l.closed ? j / c : j / (c - 1)) * len[q];
        for (let s = 0; s < (l.closed ? m : m - 1); s++) {
          const a = l.pts[s], b = l.pts[(s + 1) % m], sl = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
          if (d <= sl || s === (l.closed ? m : m - 1) - 1) { const u = sl ? Math.min(1, d / sl) : 0; p[i * 3] = a[0] + (b[0] - a[0]) * u; p[i * 3 + 1] = a[1] + (b[1] - a[1]) * u; p[i * 3 + 2] = a[2] + (b[2] - a[2]) * u; break; }
          d -= sl;
        }
        own[i] = q;
        if (j) ls.push(i - 1, i);
      }
      if (l.closed && c > 2) ls.push(i - 1, first);
    });
    return { p, links: Uint16Array.from(ls), own };
  };
  const circle = (f: (a: number) => number[], seg = 48) => [...Array(seg).keys()].map((k) => f((k / seg) * TAU));

  // network globe: a wireframe earth, a lit ring at each region, and traffic arcing between regions like a CDN
  const ll = (lat: number, lon: number) => { const la = lat * Math.PI / 180, lo = lon * Math.PI / 180; return [Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo)]; };
  const regions = [ll(40, -100), ll(-15, -60), ll(50, 10), ll(20, 78), ll(35, 120), ll(-25, 135), ll(5, 20)];
  const routes = [[0, 2], [2, 3], [3, 4], [4, 5], [0, 1], [0, 4], [2, 6], [6, 3], [1, 6]];
  const GR = 2.05, gl: Line[] = [];
  for (let k = 0; k < 4; k++) { const lo = (k * Math.PI) / 4; gl.push({ closed: true, pts: circle((a) => [Math.cos(a) * Math.cos(lo) * GR, Math.sin(a) * GR, Math.cos(a) * Math.sin(lo) * GR]) }); }
  for (const lat of [-60, -30, 0, 30, 60]) { const la = lat * Math.PI / 180, r = Math.cos(la) * GR; gl.push({ closed: true, pts: circle((a) => [Math.cos(a) * r, Math.sin(la) * GR, Math.sin(a) * r]) }); }
  for (const [x, y] of routes) {
    const A = regions[x], B = regions[y], om = Math.acos(Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])), so = Math.sin(om) || 1;
    gl.push({ w: 1.5, pts: [...Array(25).keys()].map((q) => { const t = q / 24, ka = Math.sin((1 - t) * om) / so, kb = Math.sin(t * om) / so, R = GR * (1.04 + .22 * Math.sin(Math.PI * t)); return [0, 1, 2].map((c) => (A[c] * ka + B[c] * kb) * R); }) });
  }
  for (const v of regions) {
    const u = Math.abs(v[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
    const e1 = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]], l1 = Math.hypot(...e1); e1.forEach((_, c) => (e1[c] /= l1));
    const e2 = [v[1] * e1[2] - v[2] * e1[1], v[2] * e1[0] - v[0] * e1[2], v[0] * e1[1] - v[1] * e1[0]];
    gl.push({ closed: true, w: 2.2, pts: circle((a) => [0, 1, 2].map((c) => v[c] * GR * 1.04 + (e1[c] * Math.cos(a) + e2[c] * Math.sin(a)) * .2), 12) });
  }
  const globe = along(gl);

  // two meshing gears: toothed rim, hub, axle and spokes, each turning around its own centre
  const G = [{ T: 12, R: 1.42, x: 0, w: .32, off: 0, sp: 6 }, { T: 8, R: .95, x: 0, w: 0, off: 0, sp: 5 }];
  const TH = .3;
  G[1].x = G[0].R + G[1].R + TH; G[1].w = -G[0].w * G[0].T / G[1].T; G[1].off = Math.PI / G[1].T;
  const shift = (G[0].x - G[0].R - TH + G[1].x + G[1].R + TH) / 2;
  G.forEach((g) => (g.x -= shift));
  const gearLines: Line[] = [];
  G.forEach((g, gi) => {
    const P = TAU / g.T, rim: number[][] = [], at = (a: number, r: number) => [g.x + Math.cos(a) * r, Math.sin(a) * r, 0];
    for (let k = 0; k < g.T; k++) { const c = g.off + k * P; rim.push(at(c - .3 * P, g.R), at(c - .17 * P, g.R + TH), at(c + .17 * P, g.R + TH), at(c + .3 * P, g.R)); }
    gearLines.push({ closed: true, g: gi, pts: rim, w: 1.2 });
    gearLines.push({ closed: true, g: gi, w: 1.4, pts: circle((a) => at(a, g.R * .32), 24) });
    gearLines.push({ closed: true, g: gi, w: 1.4, pts: circle((a) => at(a, g.R * .12), 12) });
    for (let k = 0; k < g.sp; k++) { const a = g.off + (k / g.sp) * TAU + P / 2; gearLines.push({ g: gi, pts: [at(a, g.R * .32), at(a, g.R * .97)] }); }
  });
  const gearShape = along(gearLines);
  // terminal window: frame, title bar with three dots, prompt lines of "text", and a blinking cursor on the last line
  const TW = 2.3, THt = 1.55, tl: Line[] = [];
  const rr = (x0: number, y0: number, x1: number, y1: number, c: number) => { const pts: number[][] = []; const cs = [[x1 - c, y1 - c, 0], [x0 + c, y1 - c, Math.PI / 2], [x0 + c, y0 + c, Math.PI], [x1 - c, y0 + c, Math.PI * 1.5]]; for (const [cx, cy, a0] of cs) for (let k = 0; k <= 4; k++) { const a = a0 + (k / 4) * Math.PI / 2; pts.push([cx + Math.cos(a) * c, cy + Math.sin(a) * c, 0]); } return pts; };
  tl.push({ closed: true, pts: rr(-TW, -THt, TW, THt, .22) });
  tl.push({ w: .8, pts: [[-TW, THt - .45, 0], [TW, THt - .45, 0]] });
  for (let k = 0; k < 3; k++) tl.push({ closed: true, w: 2.4, pts: circle((a) => [-TW + .38 + k * .32 + Math.cos(a) * .09, THt - .23 + Math.sin(a) * .09, 0], 10) });
  const rows = [[1.1, .5, .7], [.8, 1.3], [.55, .9, .6], []], rx = -TW + .35;
  rows.forEach((words, r) => {
    const y = .7 - r * .62;
    tl.push({ w: 1.6, pts: [[rx, y + .14, 0], [rx + .16, y, 0], [rx, y - .14, 0]] });
    let x = rx + .42;
    for (const wd of words) { tl.push({ w: 1.25, pts: [[x, y, 0], [x + wd, y, 0]] }); x += wd + .2; }
    if (!words.length) { tl.push({ closed: true, w: 1.8, b: 1, pts: [[x, y - .2, 0], [x + .26, y - .2, 0], [x + .26, y + .2, 0], [x, y + .2, 0]] }); tl.push({ w: 1.8, b: 1, pts: [[x + .13, y - .2, 0], [x + .13, y + .2, 0]] }); }
  });
  const termShape = along(tl);
  const blink = new Uint8Array(n);
  for (let i = 0; i < n; i++) blink[i] = tl[termShape.own[i]].b ? 1 : 0;

  const gspin = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const g = G[gearLines[gearShape.own[i]].g!]; gspin[i * 3] = g.x; gspin[i * 3 + 2] = g.w; }
  const helix = make((i, o) => {
    const strand = i % 3, t = i / n, a = t * TAU * 3.5 + (strand * TAU) / 3;
    const R = strand === 2 ? .3 : 1.05;
    o[0] = (t - .5) * 7.4; o[1] = Math.cos(a) * R; o[2] = Math.sin(a) * R;
  });
  const rings = make((i, o) => {
    const ring = i % 3, a = (i / n) * TAU * 3 + rand() * .02, R = 1.6, tube = (rand() - .5) * .5;
    const x = Math.cos(a) * (R + tube), y = Math.sin(a) * (R + tube), z = (rand() - .5) * .4;
    if (ring === 0) { o[0] = x - 1.1; o[1] = y; o[2] = z; }
    else if (ring === 1) { o[0] = x + 1.1; o[1] = z; o[2] = y; }
    else { o[0] = z; o[1] = x * .9 + .2; o[2] = y * .9; }
  });
  const cube = make((i, o) => {
    const s = 1.75, face = i % 6, u = (rand() * 2 - 1) * s, v = (rand() * 2 - 1) * s, w = face % 2 ? s : -s;
    const ax = Math.floor(face / 2);
    const p = ax === 0 ? [w, u, v] : ax === 1 ? [u, w, v] : [u, v, w];
    o[0] = p[0]; o[1] = p[1]; o[2] = p[2];
  });
  const galaxy = make((i, o) => {
    const arm = i % 3, t = rand() ** .7, a = t * 7 + (arm * TAU) / 3 + (rand() - .5) * .5, R = .3 + t * 3.4;
    o[0] = Math.cos(a) * R; o[1] = (rand() - .5) * .3 * (1.4 - t); o[2] = Math.sin(a) * R;
  });
  // ship's helm: rim, hub, seven spokes with handles
  const wheel = make((i, o) => {
    const r = rand(), q = Math.floor(rand() * 7), a0 = (q / 7) * TAU - Math.PI / 2;
    let x = 0, y = 0;
    if (r < .42) { const a = rand() * TAU, R = 1.8 + (rand() - .5) * .38; x = Math.cos(a) * R; y = Math.sin(a) * R; }
    else if (r < .52) { const a = rand() * TAU, R = .45 + (rand() - .5) * .2; x = Math.cos(a) * R; y = Math.sin(a) * R; }
    else if (r < .84) { const t = .55 + rand() * 1.15; x = Math.cos(a0) * t; y = Math.sin(a0) * t; }
    else { const t = 2.05 + rand() * .5, w = 1 + (t - 2.05) * .9; x = Math.cos(a0) * t + (rand() - .5) * .2 * w; y = Math.sin(a0) * t + (rand() - .5) * .2 * w; }
    o[0] = x; o[1] = y; o[2] = (rand() - .5) * .34;
  });
  // a cloud: four puffs, flat base
  const puffs = [[-1.3, -.2, 0, 1.05], [0, .35, 0, 1.4], [1.3, -.15, 0, 1.1], [.55, -.35, .5, .95]];
  const cloud = make((i, o) => {
    for (let tries = 0; tries < 40; tries++) {
      const p = puffs[Math.floor(rand() * puffs.length)], u = rand() * 2 - 1, a = rand() * TAU, q = Math.sqrt(1 - u * u);
      const x = p[0] + Math.cos(a) * q * p[3], y = p[1] + u * p[3], z = p[2] + Math.sin(a) * q * p[3] * .7;
      if (y < -.75) continue;
      if (puffs.some((b) => b !== p && (x - b[0]) ** 2 + (y - b[1]) ** 2 + ((z - b[2]) / .7) ** 2 < b[3] * b[3] * .92)) continue;
      o[0] = x; o[1] = y; o[2] = z; return;
    }
    o[0] = (rand() - .5) * 3.6; o[1] = -.75; o[2] = (rand() - .5) * 1.2;
  });

  // network topology: core routers on top, a spine ring, a ring of server racks, then laptops, databases and containers at the edge
  const ids = (t: number[]) => [...Array(n).keys()].filter((i) => t.includes(kind[i]));
  const allR = ids([ROUTER]), routers = allR.slice(0, 5 + Math.min(40, Math.round(n / 12))), servers = ids([SERVER]);
  const edge = [...ids([LAPTOP, DB, BOX]), ...allR.slice(routers.length)].sort((p, q) => p - q);
  const tier = new Uint8Array(n), topo = new Float32Array(n * 3);
  const put = (i: number, x: number, y: number, z: number, t: number) => { topo[i * 3] = x; topo[i * 3 + 1] = y; topo[i * 3 + 2] = z; tier[i] = t; };
  const core = Math.min(5, routers.length), H = n > 300 ? 5 : 4, nr = Math.ceil(servers.length / H);
  routers.forEach((i, q) => {
    if (q < core) { const a = (q / core) * TAU; put(i, Math.cos(a) * .6, 2, Math.sin(a) * .6, 0); }
    else { const a = ((q - core) / (routers.length - core)) * TAU + .3; put(i, Math.cos(a) * 1.45, 1.05, Math.sin(a) * 1.45, 1); }
  });
  servers.forEach((i, q) => { const a = (Math.floor(q / H) / nr) * TAU, y = .3 - (q % H) * .23; put(i, Math.cos(a) * 2.3, y, Math.sin(a) * 2.3, 2); });
  edge.forEach((i, q) => { const a = (q / edge.length) * TAU * 2 + (q % 3) * .07, R = 2.9 + (q % 3) * .3; put(i, Math.cos(a) * R, -1.4 - (q % 3) * .3, Math.sin(a) * R, 3); });

  const d2 = (P: Float32Array, i: number, j: number) => (P[i * 3] - P[j * 3]) ** 2 + (P[i * 3 + 1] - P[j * 3 + 1]) ** 2 + (P[i * 3 + 2] - P[j * 3 + 2]) ** 2;
  const nearest = (P: Float32Array, i: number, ok: (j: number) => boolean) => {
    let best = -1, bd = 1e9;
    for (let j = 0; j < n; j++) if (j !== i && ok(j)) { const d = d2(P, i, j); if (d < bd) { bd = d; best = j; } }
    return best;
  };
  const link = (P: Float32Array, topoTiers = false) => {
    const seen = new Set<number>(), out: number[] = [];
    const add = (i: number, j: number) => { if (j < 0) return; const key = i < j ? i * n + j : j * n + i; if (!seen.has(key)) { seen.add(key); out.push(i, j); } };
    for (let i = 0; i < n; i++) {
      if (topoTiers) {
        // routers ring each other, the top server of each rack goes to the spine, the rest stack under it, edge devices plug into the nearest rack
        if (tier[i] === 0) add(i, routers[(routers.indexOf(i) + 1) % core]);
        else if (tier[i] === 1) add(i, nearest(P, i, (j) => tier[j] === 0));
        else if (tier[i] === 2) { const q = servers.indexOf(i); add(i, q % H ? servers[q - 1] : nearest(P, i, (j) => tier[j] === 1)); }
        else add(i, nearest(P, i, (j) => tier[j] === 2));
        continue;
      }
      // anywhere else: each device cables to its k nearest neighbours
      const near: number[] = [], nd: number[] = [];
      for (let j = 0; j < n; j++) {
        if (j === i) continue; const d = d2(P, i, j);
        if (near.length < k) { near.push(j); nd.push(d); continue; }
        let w = 0; for (let q = 1; q < k; q++) if (nd[q] > nd[w]) w = q;
        if (d < nd[w]) { near[w] = j; nd[w] = d; }
      }
      near.forEach((j, q) => { if (nd[q] < 1.4) add(i, j); });
    }
    return Uint16Array.from(out);
  };
  const list = [wheel, globe.p, helix, cloud, rings, gearShape.p, cube, galaxy, termShape.p];
  const out: Shape[] = [...list.map((p, q) => ({ p, links: q === 1 ? globe.links : q === 5 ? gearShape.links : q === 8 ? termShape.links : link(p) })), { p: topo, links: link(topo, true) }];
  out[5].spin = gspin;
  out[8].blink = blink;
  return out;
}

function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, '#fff'); gr.addColorStop(.35, 'rgba(255,255,255,.65)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  return new CanvasTexture(c);
}

export function createScene({ canvas, mobile, still, seq, layout }: Opts) {
  const N = mobile ? 240 : 520;
  const renderer = new WebGLRenderer({ canvas, antialias: !mobile, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 1.75));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  scene.fog = new FogExp2(0x050b1c, .07);
  const camera = new PerspectiveCamera(42, 1, .1, 60);
  camera.position.set(0, 0, 9);

  scene.add(new HemisphereLight(0xd6e6ff, 0x070f2a, 1.5));
  const sun = new DirectionalLight(0xffffff, 1.7); sun.position.set(3, 5, 6); scene.add(sun);
  const violet = new PointLight(0x9b8cff, 40, 14); scene.add(violet);
  const cyan = new PointLight(0x5cc8ff, 36, 14); scene.add(cyan);

  const world = new Group(); scene.add(world);

  /* which device each slot holds, in a fixed shuffled order: servers, laptops, databases, routers, containers */
  const kind = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const r = rand(); kind[i] = r < .3 ? SERVER : r < .55 ? LAPTOP : r < .68 ? DB : r < .84 ? ROUTER : BOX; }
  const geos = devices();
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .35 });
  // lit parts (screens, drive bays, port lights) glow in the device's own colour
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * 1.5;');
  };
  const palette = [new Color(0x5cc8ff), new Color(0x7b9bff), new Color(0xdbe7ff), new Color(0x9b8cff), new Color(0x3fa9ff)];
  const slot = new Uint16Array(N), meshes: InstancedMesh[] = [];
  for (let t = 0; t < 5; t++) {
    const count = kind.reduce((s, q) => s + (q === t ? 1 : 0), 0);
    const m = new InstancedMesh(geos[t], mat, Math.max(1, count)); m.count = count;
    m.instanceMatrix.setUsage(DynamicDrawUsage); m.frustumCulled = false;
    meshes.push(m); world.add(m);
  }
  const fill = [0, 0, 0, 0, 0];
  const meta = new Float32Array(N * 4); // delay, phase, size, spin direction
  for (let i = 0; i < N; i++) {
    const r = rand();
    slot[i] = fill[kind[i]]++;
    meshes[kind[i]].setColorAt(slot[i], palette[r < .42 ? 0 : r < .64 ? 1 : r < .8 ? 2 : r < .94 ? 3 : 4]);
    meta[i * 4] = rand() * .35; meta[i * 4 + 1] = rand() * TAU;
    meta[i * 4 + 2] = (mobile ? .165 : .145) * (.8 + rand() * .4); meta[i * 4 + 3] = rand() < .5 ? -1 : 1;
  }

  const all = shapes(N, kind, mobile ? 1 : 2);
  const S = seq.map((q) => all[q]);
  const cur = new Float32Array(N * 3);

  // cables: the links of the formation being left fade out as the next one's fade in
  const maxL = Math.max(...S.map((s) => s.links.length / 2)) * 2;
  const lgeo = new BufferGeometry();
  const lpos = new BufferAttribute(new Float32Array(maxL * 6), 3).setUsage(DynamicDrawUsage);
  const lcol = new BufferAttribute(new Float32Array(maxL * 6), 3).setUsage(DynamicDrawUsage);
  lgeo.setAttribute('position', lpos); lgeo.setAttribute('color', lcol);
  const lines = new LineSegments(lgeo, new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: mobile ? .5 : .6, blending: AdditiveBlending, depthWrite: false, fog: false }));
  lines.frustumCulled = false; world.add(lines);

  // packets of traffic running along the cables
  const dot = dotTexture();
  const PK = mobile ? 44 : 120, pk = new Float32Array(PK * 3); // link index, progress, speed
  for (let q = 0; q < PK; q++) { pk[q * 3] = -1; pk[q * 3 + 1] = rand(); pk[q * 3 + 2] = .5 + rand() * .9; }
  const pgeo = new BufferGeometry();
  const ppos = new BufferAttribute(new Float32Array(PK * 3), 3).setUsage(DynamicDrawUsage);
  const pcol = new BufferAttribute(new Float32Array(PK * 3), 3).setUsage(DynamicDrawUsage);
  pgeo.setAttribute('position', ppos); pgeo.setAttribute('color', pcol);
  const packets = new Points(pgeo, new PointsMaterial({ size: mobile ? .16 : .13, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }));
  packets.frustumCulled = false; world.add(packets);

  // dust field
  const D = mobile ? 260 : 800, dp = new Float32Array(D * 3);
  for (let i = 0; i < D; i++) { dp[i * 3] = (rand() - .5) * 26; dp[i * 3 + 1] = (rand() - .5) * 16; dp[i * 3 + 2] = (rand() - .5) * 14 - 3; }
  const dg = new BufferGeometry(); dg.setAttribute('position', new BufferAttribute(dp, 3));
  const dust = new Points(dg, new PointsMaterial({ color: 0x9fd0ff, size: .05, map: dot, transparent: true, opacity: .7, sizeAttenuation: true, depthWrite: false, blending: AdditiveBlending }));
  scene.add(dust);

  const dummy = new Object3D();
  const pointer = new Vector2(), pSmooth = new Vector2();
  let yaw = 0, target = 0, prog = 0, vel = 0, layouts: Layout[] = [], w = 1, h = 1, running = false, last = performance.now(), time = 0;

  function resize() {
    w = canvas.clientWidth; h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    const wide = w > 900, x = wide ? Math.min(2.9, (w / h) * 1.35) : 0, m = wide ? 1 : .72;
    layouts = layout(x, m, wide);
  }

  // flat formations (galaxy, topology) lean toward the viewer; flat upright ones (helm, gears, terminal) turn to face it
  const tilt = (s: number) => (s === 7 ? .45 : s === 9 ? .32 : 0);
  const faces = (s: number) => (s === 0 || s === 5 || s === 8 ? 1 : 0);
  const wrap = (v: number) => v - TAU * Math.round(v / TAU);
  // where device i sits in a formation right now: gears turn around their centres
  const at = (sh: Shape, i: number, out: number[]) => {
    const i3 = i * 3, sp = sh.spin;
    if (!sp) { out[0] = sh.p[i3]; out[1] = sh.p[i3 + 1]; out[2] = sh.p[i3 + 2]; return; }
    const cx = sp[i3], cy = sp[i3 + 1], an = time * sp[i3 + 2], c = Math.cos(an), s = Math.sin(an);
    const dx = sh.p[i3] - cx, dy = sh.p[i3 + 1] - cy;
    out[0] = cx + dx * c - dy * s; out[1] = cy + dx * s + dy * c; out[2] = sh.p[i3 + 2];
  };
  const pa = [0, 0, 0], pb = [0, 0, 0];

  function frame(now: number) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (!still) time += dt;
    prog += still ? target - prog : (target - prog) * Math.min(1, dt * 3.2);
    const a = clamp(Math.floor(prog), 0, S.length - 1), b = clamp(a + 1, 0, S.length - 1), f = prog - a;
    const SA = S[a], SB = S[b], lt = ease(clamp(f)), on = still || time % 1.1 < .6 ? 1 : .08;
    pSmooth.lerp(pointer, still ? 1 : Math.min(1, dt * 2.5));
    vel *= .92;

    // layout follows the section
    const la = layouts[a], lb = layouts[b];
    world.position.x = la.x + (lb.x - la.x) * lt;
    world.position.y = la.y + (lb.y - la.y) * lt;
    world.scale.setScalar(la.s + (lb.s - la.s) * lt);
    const face = faces(seq[a]) * (1 - lt) + faces(seq[b]) * lt;
    const base = time * .09 + prog * .9, want = base + face * wrap(Math.sin(time * .25) * .3 - base);
    yaw = still ? want : yaw + wrap(want - yaw) * Math.min(1, dt * 5);
    world.rotation.y = yaw + pSmooth.x * .35 + vel * .002;
    world.rotation.x = -pSmooth.y * .2 + Math.sin(time * .2) * .08 + tilt(seq[a]) * (1 - lt) + tilt(seq[b]) * lt;

    // devices keep facing the viewer while the formation turns, and tumble only while they fly to the next one
    for (let i = 0; i < N; i++) {
      const i3 = i * 3, i4 = i * 4, d = meta[i4];
      const t = ease(clamp((f - d) / .65)), fly = Math.sin(t * Math.PI), sp = meta[i4 + 3];
      const wob = still ? 0 : Math.sin(time * 1.3 + meta[i4 + 1]) * .04;
      at(SA, i, pa); at(SB, i, pb);
      const x = pa[0] + (pb[0] - pa[0]) * t, y = pa[1] + (pb[1] - pa[1]) * t, z = pa[2] + (pb[2] - pa[2]) * t;
      cur[i3] = x + wob; cur[i3 + 1] = y + wob * .6; cur[i3 + 2] = z;
      dummy.position.set(cur[i3], cur[i3 + 1], cur[i3 + 2]);
      const sway = still ? 0 : Math.sin(time * .7 + meta[i4 + 1]) * .35;
      dummy.rotation.set(-world.rotation.x * .6 + .22 + fly * sp * 1.4, -world.rotation.y + sway + .35 + fly * sp * Math.PI, fly * .4 * sp);
      const bl = (SA.blink?.[i] ? (1 - t) * (1 - on) : 0) + (SB.blink?.[i] ? t * (1 - on) : 0);
      dummy.scale.setScalar(meta[i4 + 2] * (1 + fly * .25) * (1 - bl));
      dummy.updateMatrix(); meshes[kind[i]].setMatrixAt(slot[i], dummy.matrix);
    }
    for (const m of meshes) m.instanceMatrix.needsUpdate = true;

    const P = lpos.array as Float32Array, C = lcol.array as Float32Array;
    let seg = 0;
    const cables = (ls: Uint16Array, wgt: number) => {
      if (wgt < .02) return;
      for (let q = 0; q < ls.length; q += 2) {
        const i = ls[q] * 3, j = ls[q + 1] * 3, o = seg * 6;
        P[o] = cur[i]; P[o + 1] = cur[i + 1]; P[o + 2] = cur[i + 2]; P[o + 3] = cur[j]; P[o + 4] = cur[j + 1]; P[o + 5] = cur[j + 2];
        const dx = cur[i] - cur[j], dy = cur[i + 1] - cur[j + 1], dz = cur[i + 2] - cur[j + 2];
        const al = clamp(1.25 - Math.sqrt(dx * dx + dy * dy + dz * dz) / 1.6) * wgt, v = q % 14 === 0;
        C[o] = C[o + 3] = (v ? .61 : .36) * al; C[o + 1] = C[o + 4] = (v ? .55 : .78) * al; C[o + 2] = C[o + 5] = al;
        seg++;
      }
    };
    cables(S[a].links, 1 - lt);
    if (b !== a) cables(S[b].links, lt);
    lgeo.setDrawRange(0, seg * 2);
    lpos.needsUpdate = true; lcol.needsUpdate = true;

    // packets ride the cables of whichever formation is closer
    const live = lt < .5 ? S[a].links : S[b].links, wl = Math.abs(lt - .5) * 2, nl = live.length / 2;
    const PP = ppos.array as Float32Array, PC = pcol.array as Float32Array;
    for (let q = 0; q < PK; q++) {
      const q3 = q * 3;
      if (!nl) { PC[q3] = PC[q3 + 1] = PC[q3 + 2] = 0; continue; }
      if (!still) pk[q3 + 1] += dt * pk[q3 + 2];
      if (pk[q3] < 0 || pk[q3] >= nl || pk[q3 + 1] > 1) { pk[q3] = Math.floor(rand() * nl); pk[q3 + 1] = still ? rand() : 0; }
      const L = pk[q3] * 2, i = live[L] * 3, j = live[L + 1] * 3, u = pk[q3 + 1];
      const s = q % 2 ? 1 - u : u;
      PP[q3] = cur[i] + (cur[j] - cur[i]) * s; PP[q3 + 1] = cur[i + 1] + (cur[j + 1] - cur[i + 1]) * s; PP[q3 + 2] = cur[i + 2] + (cur[j + 2] - cur[i + 2]) * s;
      const al = Math.sin(u * Math.PI) * wl, v = q % 5 === 0;
      PC[q3] = (v ? .75 : .6) * al; PC[q3 + 1] = (v ? .65 : .9) * al; PC[q3 + 2] = al;
    }
    ppos.needsUpdate = true; pcol.needsUpdate = true;

    dust.rotation.y = time * .01; dust.position.y = -prog * .5;
    violet.position.set(Math.cos(time * .5) * 4 + world.position.x, 2, Math.sin(time * .5) * 4);
    cyan.position.set(Math.cos(time * .4 + 3) * 4 + world.position.x, -2, Math.sin(time * .4 + 3) * 4 + 2);

    renderer.render(scene, camera);
    if (running) requestAnimationFrame(frame);
  }

  function start() { if (running || still) return; running = true; last = performance.now(); requestAnimationFrame(frame); }
  function stop() { running = false; }
  function draw() { if (still || !running) requestAnimationFrame(frame); }

  resize();
  addEventListener('resize', () => { resize(); draw(); });
  addEventListener('pointermove', (e) => { pointer.set(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1); }, { passive: true });
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));

  return {
    setProgress(p: number, v = 0) { target = clamp(p, 0, S.length - 1); vel += v; if (still) draw(); },
    start, draw,
    ready: renderer.compileAsync(scene, camera).catch(() => undefined),
  };
}
