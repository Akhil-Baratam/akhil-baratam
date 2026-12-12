import {
  WebGLRenderer, Scene, PerspectiveCamera, FogExp2, Color, BoxGeometry, InstancedMesh,
  MeshStandardMaterial, Object3D, HemisphereLight, DirectionalLight, PointLight, Group,
  BufferGeometry, BufferAttribute, LineSegments, LineBasicMaterial, Points, PointsMaterial,
  AdditiveBlending, ACESFilmicToneMapping, DynamicDrawUsage, Vector2,
} from 'three';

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

/* Nine formations, one per section: helm wheel, cluster, pipeline helix, cloud, sync rings, racks, container, galaxy, knot */
function shapes(n: number): Float32Array[] {
  const make = (f: (i: number, out: number[]) => void) => {
    const a = new Float32Array(n * 3); const o = [0, 0, 0];
    for (let i = 0; i < n; i++) { f(i, o); a[i * 3] = o[0]; a[i * 3 + 1] = o[1]; a[i * 3 + 2] = o[2]; }
    return a;
  };
  const ga = Math.PI * (3 - Math.sqrt(5));
  const sphere = make((i, o) => {
    const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), t = ga * i, R = 2 + (rand() - .5) * .25;
    o[0] = Math.cos(t) * r * R; o[1] = y * R; o[2] = Math.sin(t) * r * R;
  });
  const racks = make((i, o) => {
    const perRack = Math.ceil(n / 5), rack = Math.floor(i / perRack), k = i % perRack;
    const cols = 4, rows = Math.ceil(perRack / (cols * 3));
    const c = k % cols, r = Math.floor(k / cols) % rows, d = Math.floor(k / (cols * rows));
    o[0] = (rack - 2) * 1.15 + (c - 1.5) * .18; o[1] = (r / Math.max(1, rows - 1) - .5) * 3.4; o[2] = (d - 1) * .22;
  });
  const helix = make((i, o) => {
    const strand = i % 3, t = i / n, a = t * TAU * 4 + (strand * TAU) / 3;
    const R = strand === 2 ? .25 : .95;
    o[0] = (t - .5) * 7.2; o[1] = Math.cos(a) * R; o[2] = Math.sin(a) * R;
  });
  const rings = make((i, o) => {
    const ring = i % 3, a = (i / n) * TAU * 3 + rand() * .02, R = 1.55, tube = (rand() - .5) * .22;
    const x = Math.cos(a) * (R + tube), y = Math.sin(a) * (R + tube), z = (rand() - .5) * .2;
    if (ring === 0) { o[0] = x - 1.1; o[1] = y; o[2] = z; }
    else if (ring === 1) { o[0] = x + 1.1; o[1] = z; o[2] = y; }
    else { o[0] = z; o[1] = x * .9 + .2; o[2] = y * .9; }
  });
  const cube = make((i, o) => {
    const s = 1.7, face = i % 6, u = (rand() * 2 - 1) * s, v = (rand() * 2 - 1) * s, w = face % 2 ? s : -s;
    const ax = Math.floor(face / 2);
    const p = ax === 0 ? [w, u, v] : ax === 1 ? [u, w, v] : [u, v, w];
    o[0] = p[0]; o[1] = p[1]; o[2] = p[2];
  });
  const galaxy = make((i, o) => {
    const arm = i % 3, t = rand() ** .7, a = t * 7 + (arm * TAU) / 3 + (rand() - .5) * .5, R = .25 + t * 3.4;
    o[0] = Math.cos(a) * R; o[1] = (rand() - .5) * .25 * (1.4 - t); o[2] = Math.sin(a) * R;
  });
  const knot = make((i, o) => {
    const t = (i / n) * TAU, p = 2, q = 3, r = Math.cos(q * t) + 2.2, j = (rand() - .5) * .18;
    o[0] = r * Math.cos(p * t) * .75 + j; o[1] = r * Math.sin(p * t) * .75 + j; o[2] = -Math.sin(q * t) * .75 + j;
  });
  // ship's helm: rim, hub, seven spokes with handles
  const wheel = make((i, o) => {
    const r = rand(), k = Math.floor(rand() * 7), a0 = (k / 7) * TAU - Math.PI / 2;
    let x = 0, y = 0;
    if (r < .42) { const a = rand() * TAU, R = 1.75 + (rand() - .5) * .22; x = Math.cos(a) * R; y = Math.sin(a) * R; }
    else if (r < .52) { const a = rand() * TAU, R = .42 + (rand() - .5) * .16; x = Math.cos(a) * R; y = Math.sin(a) * R; }
    else if (r < .84) { const t = .5 + rand() * 1.2; x = Math.cos(a0) * t; y = Math.sin(a0) * t; }
    else { const t = 1.95 + rand() * .5, w = 1 + (t - 1.95) * .9; x = Math.cos(a0) * t + (rand() - .5) * .14 * w; y = Math.sin(a0) * t + (rand() - .5) * .14 * w; }
    o[0] = x; o[1] = y; o[2] = (rand() - .5) * .28;
  });
  // a cloud: four puffs, flat base
  const puffs = [[-1.3, -.2, 0, 1], [0, .35, 0, 1.35], [1.3, -.15, 0, 1.05], [.55, -.35, .5, .9]];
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
  return [wheel, sphere, helix, cloud, rings, racks, cube, galaxy, knot];
}

export function createScene({ canvas, mobile, still, seq, layout }: Opts) {
  const N = mobile ? 420 : 1100;
  const renderer = new WebGLRenderer({ canvas, antialias: !mobile, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 1.75));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  scene.fog = new FogExp2(0x04161a, .075);
  const camera = new PerspectiveCamera(42, 1, .1, 60);
  camera.position.set(0, 0, 9);

  scene.add(new HemisphereLight(0xb8fff0, 0x061a20, 1.3));
  const sun = new DirectionalLight(0xffffff, 1.6); sun.position.set(3, 5, 6); scene.add(sun);
  const coral = new PointLight(0xff5d73, 40, 14); scene.add(coral);
  const mint = new PointLight(0x7cf2cf, 34, 14); scene.add(mint);

  const world = new Group(); scene.add(world);
  const geo = new BoxGeometry(1, 1, 1);
  const mat = new MeshStandardMaterial({ roughness: .32, metalness: .15 });
  const mesh = new InstancedMesh(geo, mat, N);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  const palette = [new Color(0x7cf2cf), new Color(0x5fd8c0), new Color(0xd8fff5), new Color(0xff5d73), new Color(0x8ab8ff)];
  const meta = new Float32Array(N * 4); // delay, phase, size, spin
  for (let i = 0; i < N; i++) {
    const r = rand();
    mesh.setColorAt(i, palette[r < .5 ? 0 : r < .68 ? 1 : r < .8 ? 2 : r < .94 ? 3 : 4]);
    meta[i * 4] = rand() * .35; meta[i * 4 + 1] = rand() * TAU;
    meta[i * 4 + 2] = (mobile ? .085 : .065) * (.6 + rand() * .9); meta[i * 4 + 3] = (rand() - .5) * 2;
  }
  world.add(mesh);

  const all = shapes(N);
  const S = seq.map((k) => all[k]);
  const cur = new Float32Array(N * 3);

  // network links: fade with distance so only near neighbours glow
  const L = mobile ? 0 : 520;
  const pairs = new Uint16Array(L * 2);
  for (let k = 0; k < L; k++) { const i = Math.floor(rand() * N); pairs[k * 2] = i; pairs[k * 2 + 1] = (i + [1, 8, 13, 21][k % 4]) % N; }
  const lgeo = new BufferGeometry();
  const lpos = new BufferAttribute(new Float32Array(L * 6), 3).setUsage(DynamicDrawUsage);
  const lcol = new BufferAttribute(new Float32Array(L * 6), 3).setUsage(DynamicDrawUsage);
  lgeo.setAttribute('position', lpos); lgeo.setAttribute('color', lcol);
  const lines = new LineSegments(lgeo, new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .55, blending: AdditiveBlending, depthWrite: false, fog: false }));
  if (L) world.add(lines);

  // dust field
  const D = mobile ? 300 : 900, dp = new Float32Array(D * 3);
  for (let i = 0; i < D; i++) { dp[i * 3] = (rand() - .5) * 26; dp[i * 3 + 1] = (rand() - .5) * 16; dp[i * 3 + 2] = (rand() - .5) * 14 - 3; }
  const dg = new BufferGeometry(); dg.setAttribute('position', new BufferAttribute(dp, 3));
  const dust = new Points(dg, new PointsMaterial({ color: 0x9ef5dc, size: .035, transparent: true, opacity: .7, sizeAttenuation: true, depthWrite: false, blending: AdditiveBlending }));
  scene.add(dust);

  const dummy = new Object3D();
  const pointer = new Vector2(), pSmooth = new Vector2();
  let target = 0, prog = 0, vel = 0, layouts: Layout[] = [], w = 1, h = 1, running = false, last = performance.now(), time = 0;

  function resize() {
    w = canvas.clientWidth; h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    const wide = w > 900, x = wide ? Math.min(2.9, (w / h) * 1.35) : 0, m = wide ? 1 : .72;
    layouts = layout(x, m, wide);
  }

  function frame(now: number) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (!still) time += dt;
    prog += still ? target - prog : (target - prog) * Math.min(1, dt * 3.2);
    const a = clamp(Math.floor(prog), 0, S.length - 1), b = clamp(a + 1, 0, S.length - 1), f = prog - a;
    const A = S[a], B = S[b];
    pSmooth.lerp(pointer, still ? 1 : Math.min(1, dt * 2.5));
    vel *= .92;

    for (let i = 0; i < N; i++) {
      const i3 = i * 3, i4 = i * 4, d = meta[i4];
      const t = ease(clamp((f - d) / .65));
      const wob = still ? 0 : Math.sin(time * 1.3 + meta[i4 + 1]) * .04;
      const x = A[i3] + (B[i3] - A[i3]) * t, y = A[i3 + 1] + (B[i3 + 1] - A[i3 + 1]) * t, z = A[i3 + 2] + (B[i3 + 2] - A[i3 + 2]) * t;
      cur[i3] = x + wob; cur[i3 + 1] = y + wob * .6; cur[i3 + 2] = z;
      dummy.position.set(cur[i3], cur[i3 + 1], cur[i3 + 2]);
      const sp = meta[i4 + 3];
      dummy.rotation.set(time * sp + meta[i4 + 1], time * sp * .7, 0);
      const pulse = 1 + Math.sin(t * Math.PI) * .6;
      dummy.scale.setScalar(meta[i4 + 2] * pulse);
      dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;

    if (L) {
      const P = lpos.array as Float32Array, C = lcol.array as Float32Array;
      for (let k = 0; k < L; k++) {
        const i = pairs[k * 2] * 3, j = pairs[k * 2 + 1] * 3, o = k * 6;
        P[o] = cur[i]; P[o + 1] = cur[i + 1]; P[o + 2] = cur[i + 2]; P[o + 3] = cur[j]; P[o + 4] = cur[j + 1]; P[o + 5] = cur[j + 2];
        const dx = cur[i] - cur[j], dy = cur[i + 1] - cur[j + 1], dz = cur[i + 2] - cur[j + 2];
        const al = clamp(1 - Math.sqrt(dx * dx + dy * dy + dz * dz) / .75), c = k % 9 === 0;
        C[o] = C[o + 3] = (c ? 1 : .49) * al; C[o + 1] = C[o + 4] = (c ? .36 : .95) * al; C[o + 2] = C[o + 5] = (c ? .45 : .81) * al;
      }
      lpos.needsUpdate = true; lcol.needsUpdate = true;
    }

    // layout follows the section
    const la = layouts[a], lb = layouts[b], lt = ease(clamp(f));
    world.position.x = la.x + (lb.x - la.x) * lt;
    world.position.y = la.y + (lb.y - la.y) * lt;
    world.scale.setScalar(la.s + (lb.s - la.s) * lt);
    world.rotation.y = time * .09 + pSmooth.x * .35 + prog * .9 + vel * .002;
    world.rotation.x = -pSmooth.y * .2 + Math.sin(time * .2) * .08 + (seq[a] === 7 ? .45 : 0) * (1 - lt) + (seq[b] === 7 ? .45 : 0) * lt;
    dust.rotation.y = time * .01; dust.position.y = -prog * .5;

    coral.position.set(Math.cos(time * .5) * 4 + world.position.x, 2, Math.sin(time * .5) * 4);
    mint.position.set(Math.cos(time * .4 + 3) * 4 + world.position.x, -2, Math.sin(time * .4 + 3) * 4 + 2);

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
