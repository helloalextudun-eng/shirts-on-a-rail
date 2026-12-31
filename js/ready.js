import { UNIT, FPS } from './sim.js';
import { STANDARD, moveOf } from './motion.js';
import { links, loosen } from './tight.js';
import LIST from './cloth-list.js';
// Cloth worked out ahead of time for the standard movement, so the page is ready at once. One small file for each movement, in the cloth folder:
// an average shape, a few dozen ways the shirt moves away from it, and how much of each there is in every frame.
// Any movement that is not in cloth-list.js is worked out in the browser instead. That looks the same and takes longer.
export const runName = ({ cut, m, spec }) =>
  JSON.stringify(m) === JSON.stringify(moveOf(STANDARD, m.gap))
    ? `${cut}_${Math.round(m.gap * 100)}_${spec.dir > 0 ? 'r' : 'l'}${spec.side ? 'b' : 'f'}_${spec.flip ? 't' : spec.seed}_${spec.rests.map((v) => (v === m.rest ? 's' : 'l')).join('')}`
    : null;
const COARSE = 0.7e-3,
  have = new Set(LIST.runs),
  nets = {};
const get = async (name) => {
  const r = await fetch(new URL(`../cloth/${name}.bin`, import.meta.url));
  if (!r.ok) throw new Error(name + ' ' + r.status);
  return new Uint8Array(await r.arrayBuffer());
};
const net = (cut) =>
  nets[cut] ||
  (nets[cut] = get('shirt_' + cut)
    .then((b) => links(new Uint16Array(b.buffer, b.byteOffset, b.length / 2), LIST.points[cut]))
    .catch((e) => {
      delete nets[cut];
      throw e;
    }));
function spell({ n, N, K, T0, rows, amount }) {
  const n3 = n * 3,
    row = (q, step) => Float32Array.from(q, (v) => (v * step) / UNIT),
    mean = row(rows[0], UNIT),
    ways = rows.slice(1).map((q) => row(q, COARSE)),
    am = amount.map((a) => Float32Array.from(a, (v) => v / 32000));
  const buf = new Int16Array((N + 1) * n3),
    one = new Float32Array(n3);
  for (let f = 0; f <= N; f++) {
    one.set(mean);
    for (let j = 0; j < K; j++) {
      const a = am[j][f],
        w = ways[j];
      for (let k = 0; k < n3; k++) one[k] += a * w[k];
    }
    for (let k = 0, i = f * n3; k < n3; k++) buf[i + k] = Math.round(one[k]);
  }
  return { buf, n, N, fps: FPS, T0, T1: T0 + N / FPS };
}
// the finished movement for a job, or null when it has to be worked out here
export async function readyRun(job) {
  const name = runName(job);
  if (!name || !have.has(name)) return null;
  try {
    const [b, near] = await Promise.all([get(name), net(name.slice(0, name.indexOf('_')))]);
    return spell(loosen(b, near));
  } catch (e) {
    console.warn(name, e);
    return null;
  }
}
