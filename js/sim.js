import { buildShirt, CUTS } from './garment.js';
import { Cloth, HANGER, frameOf, toLocal, toWorld } from './cloth.js';
import { path, poseAt } from './motion.js';
// Runs one shirt through its whole visit and keeps every position. Stored as whole numbers of 0.06 mm to save memory.
export const UNIT = 6e-5,
  FPS = 60;
export const OPT = { cloth: {}, calm: 2.6, rib: 5 }; // calm, rib: how far the last bit of shaking is averaged out, in frames
const shirts = {};
export const shirtFor = (k) => shirts[k] || (shirts[k] = buildShirt(CUTS[k]));

// the shirt hung up and left alone until it stops moving, in hanger space
export function settle(cutName, seconds = 2.6) {
  const g = shirtFor(cutName),
    c = new Cloth(g, OPT.cloth),
    still = { x: 0, y: 0, z: 0, yaw: 0, roll: 0 };
  for (let i = 0; i < g.n; i++) c.x[3 * i + 1] += 0.012 - HANGER.hook;
  c.opt.damp = 6;
  const n = Math.round(seconds * 60);
  for (let f = 0; f < n; f++) {
    if (f === n >> 1) c.opt.damp = 2;
    c.frame(1 / 60, () => still, 0);
  }
  const R = frameOf(still),
    q = [0, 0, 0],
    out = new Float32Array(g.n * 3);
  for (let i = 0; i < g.n; i++) {
    toLocal(R, c.x[3 * i], c.x[3 * i + 1], c.x[3 * i + 2], q);
    out.set(q, 3 * i);
  }
  return out;
}

// The whole visit is known, so each point's path can be evened out over the frames before and after it. Slow movement stays; trembling goes. The ribbed collar is thick, so it is evened out more.
function calm(raw, F, g, pose) {
  const n = g.n,
    n3 = n * 3,
    rib = new Uint8Array(n),
    half = Math.ceil(Math.max(OPT.calm, OPT.rib) * 2.5),
    out = new Int16Array(F * n3),
    o = [0, 0, 0];
  g.tris.forEach((t, j) => {
    if (g.part[j] === 3) for (const i of t) rib[i] = 1;
  });
  const near = new Float32Array(n);
  {
    const d = g.pos,
      ribs = [];
    for (let i = 0; i < n; i++) if (rib[i]) ribs.push(i);
    for (let i = 0; i < n; i++) {
      let b = 1;
      for (const j of ribs) {
        const q = (d[3 * i] - d[3 * j]) ** 2 + (d[3 * i + 1] - d[3 * j + 1]) ** 2 + (d[3 * i + 2] - d[3 * j + 2]) ** 2;
        if (q < b) b = q;
      }
      near[i] = Math.max(0, 1 - Math.sqrt(b) / 0.1);
    }
  }
  const bell = (s) => {
      const k = Array.from({ length: 2 * half + 1 }, (_, i) => Math.exp(-((i - half) ** 2) / (2 * s * s) || 0)),
        t = k.reduce((a, b) => a + b, 0);
      return k.map((v) => v / t);
    },
    A = bell(OPT.calm || 1e-3),
    B = bell(OPT.rib || 1e-3),
    sum = new Float64Array(n3),
    alt = new Float64Array(n3);
  for (let f = 0; f < F; f++) {
    sum.fill(0);
    alt.fill(0);
    for (let d = -half; d <= half; d++) {
      const a = A[d + half],
        b = B[d + half],
        r = Math.max(0, Math.min(F - 1, f + d)) * n3;
      for (let k = 0; k < n3; k++) {
        const v = raw[r + k];
        sum[k] += a * v;
        alt[k] += b * v;
      }
    }
    const P = pose(f),
      R = frameOf(P),
      w = f * n3;
    for (let i = 0; i < n; i++) {
      const k = 3 * i,
        q = near[i];
      toWorld(R, sum[k] + (alt[k] - sum[k]) * q, sum[k + 1] + (alt[k + 1] - sum[k + 1]) * q, sum[k + 2] + (alt[k + 2] - sum[k + 2]) * q, o);
      out[w + k] = Math.round((o[0] - P.x) / UNIT);
      out[w + k + 1] = Math.round(o[1] / UNIT);
      out[w + k + 2] = Math.round(o[2] / UNIT);
    }
  }
  return out;
}

// One visit, a few frames at a time. Yields how far it is (0 to 1) and returns the finished run.
export function* run({ cut, m, spec, rested }) {
  const g = shirtFor(cut),
    c = new Cloth(g, OPT.cloth),
    p = path(m, spec),
    P0 = poseAt(p, p.from),
    R = frameOf(P0),
    o = [0, 0, 0];
  const start = rested || settle(cut);
  for (let i = 0; i < g.n; i++) {
    toWorld(R, start[3 * i], start[3 * i + 1], start[3 * i + 2], o);
    c.x.set(o, 3 * i);
  }
  c.pinShoulders(P0);
  c.opt.trail = m.trail;
  const s = spec.seed || 0,
    N = Math.floor((p.to - p.from) * FPS),
    n3 = g.n * 3,
    raw = new Float32Array((N + 1) * n3);
  const keep = (f) => {
    const F = frameOf(poseAt(p, p.from + f / FPS));
    for (let i = 0, w = f * n3; i < g.n; i++, w += 3) {
      toLocal(F, c.x[3 * i], c.x[3 * i + 1], c.x[3 * i + 2], o);
      raw[w] = o[0];
      raw[w + 1] = o[1];
      raw[w + 2] = o[2];
    }
  }; // seen from the hanger
  keep(0);
  for (let f = 0; f < N; f++) {
    const t = p.from + f / FPS;
    c.wind[2] = 0.1 * Math.sin(t * 1.7 + s * 2.1);
    c.wind[0] = 0.05 * Math.sin(t * 1.1 + s);
    c.frame(1 / FPS, (q) => poseAt(p, q), t);
    keep(f + 1);
    if (f % 5 === 0) yield f / N;
  }
  const buf = calm(raw, N + 1, g, (f) => poseAt(p, p.from + f / FPS));
  return { buf, n: g.n, N, fps: FPS, T0: p.from, T1: p.from + N / FPS };
}
export function simulate(job, progress) {
  const it = run(job);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
    if (progress) progress(r.value);
  }
}

// A stand-in while the cloth is being worked out: the still shirt carried stiffly by its hanger.
export function stiff({ cut, m, spec, rested }) {
  const n = rested.length / 3,
    p = path(m, spec),
    fps = 30,
    N = Math.floor((p.to - p.from) * fps),
    buf = new Int16Array((N + 1) * n * 3),
    o = [0, 0, 0];
  for (let f = 0, w = 0; f <= N; f++) {
    const P = poseAt(p, p.from + f / fps),
      R = frameOf(P);
    for (let i = 0; i < n; i++) {
      toWorld(R, rested[3 * i], rested[3 * i + 1], rested[3 * i + 2], o);
      buf[w++] = (o[0] - P.x) / UNIT;
      buf[w++] = o[1] / UNIT;
      buf[w++] = o[2] / UNIT;
    }
  }
  return { buf, n, N, fps, T0: p.from, T1: p.from + N / fps, stiff: true };
}
