import { makeGrain } from './cotton.js';
// Cotton jersey, made from noise. Two tiles that repeat without a seam:
//  fine: 4.8 cm across. R,G = tiny bumps of the knit and loose fibres, B = yarn colour unevenness, A = print crackle
//  mid:  45 cm across. R,G = small soft creases, B = dye unevenness, A = washed (faded) patches
function noise(seed) {
  const g = new Float32Array(512);
  const p = new Uint8Array(512);
  let s = seed * 7919 + 1;
  const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const a = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = (r() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  for (let i = 0; i < 512; i++) p[i] = a[i & 255];
  for (let i = 0; i < 256; i++) {
    const t = r() * Math.PI * 2;
    g[2 * i] = Math.cos(t);
    g[2 * i + 1] = Math.sin(t);
  }
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y, px, py) => {
    // px, py: whole-number period
    const xi = Math.floor(x),
      yi = Math.floor(y),
      u = x - xi,
      v = y - yi,
      m = (a, b) => ((a % b) + b) % b;
    const x0 = m(xi, px),
      x1 = m(xi + 1, px),
      y0 = m(yi, py),
      y1 = m(yi + 1, py);
    const d = (a, b, c, e) => {
      const h = p[p[a & 255] + (b & 255)];
      return g[2 * h] * c + g[2 * h + 1] * e;
    };
    const fu = f(u),
      fv = f(v),
      A = d(x0, y0, u, v),
      B = d(x1, y0, u - 1, v),
      C = d(x0, y1, u, v - 1),
      D = d(x1, y1, u - 1, v - 1);
    return (A + (B - A) * fu + (C - A) * fv + (A - B - C + D) * fu * fv) * 1.5;
  };
}
export function makeFabric(size = 512) {
  const S = size,
    n1 = noise(3),
    n2 = noise(11),
    n3 = noise(29),
    n4 = noise(47);
  const slopes = (h, k) => {
    const o = new Float32Array(S * S * 2);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        o[2 * i] = (h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)]) * k;
        o[2 * i + 1] = (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * k;
      }
    return o;
  };
  const pack = (v) => Math.max(0, Math.min(255, Math.round(128 + 127 * v)));
  const fine = new Uint8Array(S * S * 4),
    mid = new Uint8Array(S * S * 4);
  let h = new Float32Array(S * S),
    tone = new Float32Array(S * S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S,
        v = y / S;
      // the face of a jersey knit: upright columns of little V stitches, 48 columns and 60 rows in 4.8 cm, the yarn a touch uneven from place to place
      const wob = n1(u * 5, v * 7, 5, 7) * 0.1,
        wx = u * 48 + wob,
        wy = v * 60 + n3(u * 6, v * 5, 6, 5) * 0.12,
        a = Math.abs(wx - Math.floor(wx) - 0.5) * 2,
        b = wy + a * 0.55,
        c = b - Math.floor(b);
      const leg = Math.exp(-(((a - 0.52) / 0.34) ** 2)),
        stitch = 0.5 - 0.5 * Math.cos(2 * Math.PI * c),
        yarn = 0.6 * n2(u * 48, v * 11, 48, 11) + 0.5 * n1(u * 24, v * 5, 24, 5) + 0.35 * n4(u * 96, v * 40, 96, 40);
      const fluff = n2(u * 120, v * 120, 120, 120) + 0.7 * n3(u * 200, v * 190, 200, 190);
      h[y * S + x] = leg * (0.62 + 0.38 * stitch) * (1 + 0.35 * yarn) + 0.13 * fluff;
      tone[y * S + x] = 0.55 * (leg * (0.7 + 0.3 * stitch) - 0.52) + 0.62 * yarn + 0.2 * fluff;
    }
  let s = slopes(h, 1.5);
  for (let i = 0; i < S * S; i++) {
    fine[4 * i] = pack(s[2 * i]);
    fine[4 * i + 1] = pack(s[2 * i + 1]);
    fine[4 * i + 2] = pack(tone[i] * 0.8);
    fine[4 * i + 3] = pack(0);
  }
  h = new Float32Array(S * S);
  const grain = new Float32Array(S * S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S,
        v = y / S;
      // only what a pressed cotton shirt keeps: long, faint, rounded undulations, and a little puckering
      const wx = n4(u * 3, v * 3, 3, 3) * 0.1,
        wy = n3(u * 3, v * 3, 3, 3) * 0.1;
      h[y * S + x] = 0.75 * n2((u + wx) * 7, (v + wy) * 4, 7, 4) + 0.3 * n1((u + wy) * 15, (v + wx) * 9, 15, 9) + 0.1 * n3(u * 34, v * 24, 34, 24);
      // the grain you can still see from across the room: short upright streaks of uneven yarn
      const gr = 0.75 * n4(u * 190, v * 84, 190, 84) + 0.55 * n1(u * 120, v * 210, 120, 210) + 0.35 * n2(u * 236, v * 236, 236, 236);
      grain[y * S + x] = gr;
      const dye = 0.6 * n2(u * 6, v * 5, 6, 5) + 0.35 * n3(u * 17, v * 15, 17, 15) + 0.25 * n1(u * 48, v * 40, 48, 40);
      // washed cotton: cloudy light patches with ragged edges, scratched through by the twill
      const qx = u + n1(u * 9, v * 9, 9, 9) * 0.05,
        qy = v + n2(u * 9, v * 9, 9, 9) * 0.05;
      let w =
        0.62 * n3(qx * 8, qy * 7, 8, 7) +
        0.42 * n4(qx * 19, qy * 16, 19, 16) +
        0.3 * n1(qx * 43, qy * 37, 43, 37) +
        0.24 * n2(u * 110, v * 90, 110, 90);
      w = w * 1.15 + 0.02;
      mid[4 * (y * S + x) + 2] = pack(dye * 0.42 + gr * 0.55);
      mid[4 * (y * S + x) + 3] = Math.max(0, Math.min(255, Math.round(255 * (0.5 + 0.62 * w))));
    }
  s = slopes(h, 7.5);
  const s2 = slopes(grain, 0.42);
  for (let i = 0; i < S * S; i++) {
    mid[4 * i] = pack(s[2 * i] + s2[2 * i]);
    mid[4 * i + 1] = pack(s[2 * i + 1] + s2[2 * i + 1]);
  }
  return { size: S, fine, mid, grain: makeGrain() };
}
