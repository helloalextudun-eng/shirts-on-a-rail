import { slide } from './motion.js';
// The default sound, made from numbers: metal hooks sliding along a metal rail, a small knock as they stop, and a brush of cloth.
// gain: 0 to 1. It follows the same clock as the picture and wraps round, so the video still loops. Returns [left, right].
const TAU = Math.PI * 2;
export function railSound({ length, at, rests, flips, m, own = null, gain = 1 }, rate = 48000) {
  const N = Math.round(length * rate),
    L = new Float32Array(N),
    R = new Float32Array(N);
  let s = 90210;
  const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647) * 2 - 1;
  const add = (i, l, r) => {
    const k = ((i % N) + N) % N;
    L[k] += l;
    R[k] += r;
  };
  const wide = [Math.SQRT1_2, Math.SQRT1_2];
  // a two-pole ringing filter
  const ring = (f, q) => {
    const w = (TAU * f) / rate,
      r = Math.exp(-w / (2 * q));
    let a = 0,
      b = 0;
    const c1 = 2 * r * Math.cos(w),
      c2 = -r * r,
      g = (1 - r * r) * 0.5;
    return (x) => {
      const y = g * x + c1 * a + c2 * b;
      b = a;
      a = y;
      return y;
    };
  };
  const knock = (when, loud, pan, big) => {
    const f = [1870, 3140, 4720, 7350].map((v) => v * (1 + rnd() * 0.03)),
      d = [0.075, 0.05, 0.032, 0.02].map((v) => v * big),
      n = Math.round(0.35 * rate),
      i0 = Math.round(when * rate);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      let y = 0;
      for (let k = 0; k < 4; k++) y += (Math.sin(TAU * f[k] * t) * Math.exp(-t / d[k])) / (k + 1.4);
      lp += (rnd() - lp) * 0.25;
      y += lp * Math.exp(-t / 0.006) * 1.4;
      y *= loud * Math.min(1, i / 30);
      add(i0 + i, y * (1 - pan), y * (1 + pan));
    }
  };
  const K = at.length;
  for (let j = 0; j < K; j++) {
    const go = at[j] + rests[j],
      T = m.travel,
      n = Math.round(T * rate),
      i0 = Math.round(go * rate);
    if (own) {
      const g = gain;
      for (let i = 0; i < own[0].length; i++) add(i0 + i, own[0][i] * g, (own[1] || own[0])[i] * g);
      continue;
    }
    for (const row of [0, 1]) {
      // each rail has its own hook, a little different in pitch
      const tone = row ? 0.93 : 1.07,
        a = ring(2350 * tone, 5),
        b = ring(4100 * tone, 9),
        c = ring(6900 * tone, 12),
        hum = ring(310 * tone, 14),
        soft1 = ring(620, 0.8),
        dir = row ? 1 : -1;
      let rough = 1,
        aim = 1,
        tick = 0,
        tl = 0,
        p0 = slide(rests[j], m, [rests[j]]),
        vel = 0;
      for (let i = 0; i < n; i++) {
        const t = i / rate;
        let v;
        if (i % 32 === 0) {
          const p1 = slide(rests[j] + t + 32 / rate, m, [rests[j]]);
          vel = (Math.max(0, ((p1 - p0) * rate) / 32) * T) / 2.1;
          p0 = p1;
          aim = 0.55 + 0.45 * Math.abs(rnd());
        }
        v = Math.min(1, vel);
        rough += (aim - rough) * 0.004;
        if (Math.abs(rnd()) > 1 - 0.0016 * v) {
          tick = 1;
          tl = 0.4 + 0.6 * Math.abs(rnd());
        }
        tick *= 0.988; // the hook skips over small marks in the metal
        const x = rnd(),
          drive = x * Math.pow(v, 1.35) * rough + rnd() * tick * tl * v * 1.6;
        let y = a(drive) * 0.95 + b(drive) * 1.15 + c(drive) * 0.75 + hum(drive) * 0.5;
        const w = soft1(rnd()) * Math.pow(v, 1.6) * 0.11;
        y = (y * 0.55 + w) * gain;
        const pan = dir * (p0 - 0.5) * 0.9;
        add(i0 + i, y * (1 - pan) * wide[0], y * (1 + pan) * wide[1]);
      }
      knock(go + T * 0.93 + row * 0.017, 0.05 * gain, dir * 0.12, 1);
      knock(go + 0.05 + row * 0.02, 0.016 * gain, 0, 0.6);
    }
    if (flips[j]) {
      const q = ring(780, 0.7),
        n2 = Math.round(1.5 * rate),
        i1 = Math.round((at[j] - 0.1) * rate);
      for (let i = 0; i < n2; i++) {
        const t = i / rate,
          e = Math.sin(Math.PI * Math.min(1, t / 1.5)) ** 2 * (0.6 + 0.4 * Math.sin(t * 9));
        const y = q(rnd()) * e * 0.14 * gain;
        add(i1 + i, y, y);
      }
      knock(at[j] + 1.2, 0.022 * gain, 0, 0.8);
    }
  }
  // a small room, then an even level
  const e = [
      [0.0113, 0.22],
      [0.0197, 0.17],
      [0.0311, 0.12],
      [0.0457, 0.08],
      [0.0683, 0.05],
    ],
    l0 = L.slice(),
    r0 = R.slice();
  if (!own)
    for (const [d, g] of e) {
      const k = Math.round(d * rate);
      for (let i = 0; i < N; i++) {
        const j = (i - k + N) % N;
        L[i] += r0[j] * g;
        R[i] += l0[j] * g;
      }
    }
  let peak = 0;
  for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const lvl = own ? Math.min(1, 0.95 / (peak || 1)) : (0.9 * gain) / (peak || 1);
  for (let i = 0; i < N; i++) {
    L[i] *= lvl;
    R[i] *= lvl;
  }
  return [L, R];
}
