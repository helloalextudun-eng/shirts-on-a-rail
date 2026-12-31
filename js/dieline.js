import { CUTS } from './garment.js';
// Reads a die line (a flat drawing of a shirt, usually front and back side by side) and lifts the print off it:
// finds the shirts, works out the shirt colour, leaves the drawn outlines, seams and fold marks behind.
// Pictures here are plain { data, width, height } with straight RGBA.

const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b,
  far = (d, i, c) => Math.max(Math.abs(d[i] - c[0]), Math.abs(d[i + 1] - c[1]), Math.abs(d[i + 2] - c[2]));
const median = (a) => {
  const s = Float64Array.from(a).sort();
  return s.length ? s[s.length >> 1] : 0;
};
export const hex = (c) =>
  '#' +
  c
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
// how close a colour is to a darker or lighter shade of the shirt: [shade, distance from it]
export const shade = (c, b) => {
  const bb = b[0] * b[0] + b[1] * b[1] + b[2] * b[2] + 1,
    k = (c[0] * b[0] + c[1] * b[1] + c[2] * b[2]) / bb;
  return [k, Math.max(Math.abs(c[0] - k * b[0]), Math.abs(c[1] - k * b[1]), Math.abs(c[2] - k * b[2]))];
};

// joins touching pixels into pieces. on: Uint8Array. Gives a label per pixel and the size and box of every piece.
export function pieces(on, W, H) {
  const lab = new Int32Array(W * H),
    up = [0],
    find = (a) => {
      while (up[a] !== a) {
        up[a] = up[up[a]];
        a = up[a];
      }
      return a;
    };
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i++) {
      if (!on[i]) continue;
      let best = 0;
      for (const j of [x ? i - 1 : -1, y ? i - W : -1, x && y ? i - W - 1 : -1, y && x < W - 1 ? i - W + 1 : -1])
        if (j >= 0 && lab[j]) {
          const r = find(lab[j]);
          if (!best) best = r;
          else if (r !== best) {
            const a = Math.min(r, best);
            up[Math.max(r, best)] = a;
            best = a;
          }
        }
      if (!best) {
        best = up.length;
        up.push(best);
      }
      lab[i] = best;
    }
  const ids = new Int32Array(up.length),
    list = [null];
  for (let i = 0; i < lab.length; i++) {
    if (!lab[i]) continue;
    const r = find(lab[i]);
    let n = ids[r];
    const x = i % W,
      y = (i / W) | 0;
    if (!n) {
      n = ids[r] = list.length;
      list.push({ n: 0, x0: x, x1: x, y0: y, y1: y, deep: 0 });
    }
    lab[i] = n;
    const p = list[n];
    p.n++;
    if (x < p.x0) p.x0 = x;
    if (x > p.x1) p.x1 = x;
    if (y > p.y1) p.y1 = y;
  }
  return { lab, list };
}
// how many pixels each lit pixel is from the nearest unlit one (rounded city-block and diagonal steps)
export function depth(on, W, H) {
  const d = new Float32Array(W * H),
    B = 1.414;
  for (let i = 0; i < d.length; i++) d[i] = on[i] ? 1e6 : 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!d[i]) continue;
      d[i] = Math.min(d[i], x ? d[i - 1] + 1 : 1, y ? d[i - W] + 1 : 1, x && y ? d[i - W - 1] + B : 1, y && x < W - 1 ? d[i - W + 1] + B : 1);
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      if (!d[i]) continue;
      d[i] = Math.min(
        d[i],
        x < W - 1 ? d[i + 1] + 1 : 1,
        y < H - 1 ? d[i + W] + 1 : 1,
        x < W - 1 && y < H - 1 ? d[i + W + 1] + B : 1,
        x && y < H - 1 ? d[i + W - 1] + B : 1,
      );
    }
  return d;
}
export function shrink(img, w) {
  // to a smaller copy, averaging
  if (img.width <= w) return { ...img, k: 1 };
  const k = img.width / w,
    h = Math.round(img.height / k),
    o = new Uint8ClampedArray(w * h * 4),
    { data, width: W, height: H } = img;
  for (let y = 0; y < h; y++) {
    const a = Math.floor(y * k),
      b = Math.max(a + 1, Math.min(H, Math.floor((y + 1) * k)));
    for (let x = 0; x < w; x++) {
      const c = Math.floor(x * k),
        e = Math.max(c + 1, Math.min(W, Math.floor((x + 1) * k)));
      let r = 0,
        g = 0,
        l = 0,
        t = 0,
        n = 0;
      for (let v = a; v < b; v++)
        for (let u = c; u < e; u++) {
          const i = (v * W + u) * 4,
            q = data[i + 3];
          r += data[i] * q;
          g += data[i + 1] * q;
          l += data[i + 2] * q;
          t += q;
          n++;
        }
      const j = (y * w + x) * 4;
      if (t) {
        o[j] = r / t;
        o[j + 1] = g / t;
        o[j + 2] = l / t;
      }
      o[j + 3] = t / n;
    }
  }
  return { data: o, width: w, height: h, k };
}

// the colour there is most of in a box
const mostly = (d, W, x0, x1, y0, y1) => {
  const m = new Map();
  for (let y = y0; y < y1; y += 2)
    for (let x = x0; x < x1; x += 2) {
      const i = (y * W + x) * 4,
        b = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3),
        e = m.get(b) || [0, 0, 0, 0];
      e[0]++;
      for (let c = 0; c < 3; c++) e[c + 1] += d[i + c];
      m.set(b, e);
    }
  const e = [...m.values()].sort((a, b) => b[0] - a[0])[0] || [1, 0, 0, 0];
  return [e[1] / e[0], e[2] / e[0], e[3] / e[0]];
};
// Where the shirts are. Everything comes back in the big picture's own pixels.
export function findShirts(big) {
  const s = shrink(big, 1100),
    { data: d, width: W, height: H, k } = s,
    edge = [];
  for (let x = 0; x < W; x++) edge.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) edge.push(y * W, y * W + W - 1);
  const clear = median(edge.map((i) => d[i * 4 + 3])) < 40,
    bg = [0, 1, 2].map((c) => median(edge.map((i) => d[i * 4 + c])));
  // everything the page colour cannot reach from the edge is shirt, so a white shirt on white still counts
  const like = (i) => (clear ? d[i * 4 + 3] < 40 : far(d, i * 4, bg) <= 7),
    out = new Uint8Array(W * H),
    q = [];
  for (const i of edge)
    if (!out[i] && like(i)) {
      out[i] = 1;
      q.push(i);
    }
  while (q.length) {
    const i = q.pop(),
      x = i % W;
    for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W])
      if (j >= 0 && j < W * H && !out[j] && like(j)) {
        out[j] = 1;
        q.push(j);
      }
  }
  const on = out.map((v) => 1 - v),
    { lab, list } = pieces(on, W, H),
    found = [];
  list.forEach((p, n) => {
    if (!p) return;
    const w = p.x1 - p.x0 + 1,
      h = p.y1 - p.y0 + 1;
    if (h < H * 0.28 || p.n < W * H * 0.05) return;
    const top = new Int32Array(W).fill(H),
      low = new Int32Array(W).fill(-1);
    for (let y = p.y0; y <= p.y1; y++)
      for (let x = p.x0; x <= p.x1; x++)
        if (lab[y * W + x] === n) {
          if (y < top[x]) top[x] = y;
          low[x] = y;
        }
    const collar = (a, b) => {
      let m = H;
      for (let x = a; x <= b; x++) m = Math.min(m, top[x]);
      let l = -1,
        r = -1;
      for (let x = a; x <= b; x++)
        if (top[x] <= m + h * 0.022) {
          if (l < 0) l = x;
          r = x;
        }
      return { cx: (l + r) / 2, y: m };
    };
    const two = w / h > 1.5,
      parts = two
        ? [
            [p.x0, p.x0 + w * 0.5, 0],
            [p.x0 + w * 0.5, p.x1, 1],
          ]
        : [[p.x0, p.x1, 0]];
    for (const [a, b, right] of parts) {
      const c = collar(Math.round(a), Math.round(b)),
        reach = right ? p.x1 - c.cx : c.cx - p.x0,
        hem = median(Array.from({ length: 21 }, (_, i) => low[Math.round(c.cx + ((i - 10) / 10) * reach * 0.3)] ?? 0));
      const mids = [],
        halves = [];
      for (let y = Math.round(c.y + (hem - c.y) * 0.66); y < c.y + (hem - c.y) * 0.93; y++) {
        let e = -1;
        if (right || !two) {
          for (let x = p.x1; x > c.cx; x--)
            if (lab[y * W + x] === n) {
              e = x - c.cx;
              break;
            }
        }
        if (!right) {
          for (let x = p.x0; x < c.cx; x++)
            if (lab[y * W + x] === n) {
              e = e < 0 ? c.cx - x : (e + c.cx - x) / 2;
              break;
            }
        }
        if (e > 0) halves.push(e);
        let l = Math.round(c.cx),
          z = l;
        while (l > 0 && lab[y * W + l - 1] === n) l--;
        while (z < W - 1 && lab[y * W + z + 1] === n) z++;
        mids.push([(l + z) / 2, (z - l) / 2]);
      }
      let half = median(halves);
      if (!(half > 10)) continue;
      const clean = mids.filter((q) => Math.abs(q[1] / half - 1) < 0.09 && Math.abs(q[0] - c.cx) < half * 0.15);
      if (clean.length > mids.length * 0.4) {
        c.cx = median(clean.map((q) => q[0]));
        half = median(clean.map((q) => q[1]));
      }
      // the front has a deep neck: look for the lowest drawn line down the middle of the collar
      const mid = Math.round(c.cx),
        ref = mostly(
          d,
          W,
          Math.round(c.cx - half * 0.85),
          Math.round(c.cx + half * 0.85),
          Math.round(c.y + (hem - c.y) * 0.06),
          Math.round(c.y + (hem - c.y) * 0.95),
        );
      let neck = 0;
      const span = hem - c.y,
        col = (y) => {
          let m = 0;
          for (let x = mid - 1; x <= mid + 1; x++) m = Math.max(m, far(d, (y * W + x) * 4, ref));
          return m;
        };
      const drawn = (i) => {
          const [k, r] = shade([d[i], d[i + 1], d[i + 2]], ref);
          return k < 0.97 && r < 22;
        },
        arm = Math.round(half * 0.25),
        at = (x, y) => far(d, (y * W + x) * 4, ref) > 14,
        curve = (y) =>
          [-arm, arm].every((o) => {
            for (let v = Math.round(y - span * 0.06); v < y - span * 0.006; v++) if (v > c.y && at(mid + o, v)) return true;
            return false;
          });
      for (let y = Math.round(c.y); y < c.y + span * 0.17; y++)
        if (col(y) > 14 && lab[y * W + mid] === n && drawn((y * W + mid) * 4) && curve(y)) neck = (y - c.y) / span;
      found.push({ cx: c.cx * k, top: c.y * k, hem: hem * k, half: half * k, reach: reach * k, neck });
    }
  });
  if (!found.length) return null;
  found.sort((a, b) => a.cx - b.cx);
  if (found.length > 2) found.length = 2;
  if (found.length === 2) {
    const f = found[0].neck >= found[1].neck ? 0 : 1;
    found[f].side = 'front';
    found[1 - f].side = 'back';
  } else found[0].side = found[0].neck > 0.09 ? 'front' : 'back';
  if (found.length === 2) {
    const [a, b] = found,
      seam = (x) => {
        let m = 0;
        const X = Math.round(x / k);
        for (let y = Math.round((a.top + (a.hem - a.top) * 0.7) / k); y < (a.top + (a.hem - a.top) * 0.92) / k; y++) {
          let q = 0;
          for (let u = X - 3; u <= X + 3; u++)
            if (u > 4 && u < W - 5)
              q = Math.max(
                q,
                Math.min(
                  Math.abs(
                    lum(d[(y * W + u) * 4], d[(y * W + u) * 4 + 1], d[(y * W + u) * 4 + 2]) -
                      lum(d[(y * W + u - 5) * 4], d[(y * W + u - 5) * 4 + 1], d[(y * W + u - 5) * 4 + 2]),
                  ),
                  Math.abs(
                    lum(d[(y * W + u) * 4], d[(y * W + u) * 4 + 1], d[(y * W + u) * 4 + 2]) -
                      lum(d[(y * W + u + 5) * 4], d[(y * W + u + 5) * 4 + 1], d[(y * W + u + 5) * 4 + 2]),
                  ),
                ),
              );
          m += q > 12 ? 1 : 0;
        }
        return m;
      };
    const top = seam(a.cx + a.half) >= seam(b.cx - b.half) ? a : b;
    top.onTop = true;
  }
  // the shirt colour is the one there is most of
  const bins = new Map();
  for (let i = 0; i < W * H; i += 1)
    if (on[i] && d[i * 4 + 3] > 200) {
      const y = ((i / W) | 0) * k,
        x = (i % W) * k;
      if (!found.some((f) => y > f.top && y < f.hem && Math.abs(x - f.cx) < f.reach)) continue;
      const b = ((d[i * 4] >> 2) << 12) | ((d[i * 4 + 1] >> 2) << 6) | (d[i * 4 + 2] >> 2),
        e = bins.get(b) || [0, 0, 0, 0];
      e[0]++;
      e[1] += d[i * 4];
      e[2] += d[i * 4 + 1];
      e[3] += d[i * 4 + 2];
      bins.set(b, e);
    }
  const best = [...bins.values()].sort((a, b) => b[0] - a[0])[0];
  const base = best ? [best[1] / best[0], best[2] / best[0], best[3] / best[0]] : [255, 255, 255];
  // the colour each shirt is outlined in
  for (const f of found) {
    const a = [[], [], []];
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (
          !on[i] ||
          Math.abs(x * k - f.cx) > f.reach ||
          (found.length === 2 && Math.abs(x * k - f.cx) > Math.abs(x * k - found.find((q) => q !== f).cx))
        )
          continue;
        if (!(out[i - 1] || out[i + 1] || out[i - W] || out[i + W])) continue;
        let m = -1,
          v = i;
        for (let q = -2; q <= 2; q++)
          for (let p = -2; p <= 2; p++) {
            const j = i + q * W + p;
            if (j < 0 || j >= W * H || !on[j]) continue;
            const t = far(d, j * 4, base);
            if (t > m && far(d, j * 4, bg) > 25) {
              m = t;
              v = j;
            }
          }
        for (let c = 0; c < 3; c++) a[c].push(d[v * 4 + c]);
      }
    f.line = a.map(median);
    if (Math.max(...f.line.map((v, c) => Math.abs(v - base[c]))) < 24) f.line = [0, 0, 0];
  }
  const f0 = found[0],
    cut = (f0.hem - f0.top) / (2 * f0.half) < 1.36 ? 'boxy' : 'drop';
  return { shirts: found, base, bg, clear, cut, outside: { map: out, W, H, k } };
}

// Does a picture run to both side seams and off the hem? Then: where it starts, and which marks above it are words on their own.
function running(p, full, W, HP, rim) {
  const at = (y, x0, x1) => {
      for (let x = x0; x < x1; x++) if (p[(y * W + x) * 4 + 3] > 60) return true;
      return false;
    },
    near = Math.round(W * 0.02);
  let both = 0,
    rows = 0;
  for (let y = Math.round(HP * 0.86); y < HP * 0.985; y++) {
    rows++;
    if (at(y, rim, rim + near) && at(y, W - rim - near, W - rim)) both++;
  }
  if (both < rows * 0.35) return null;
  let from = 0,
    gap = 0;
  for (let y = Math.round(HP * 0.9); y > HP * 0.12; y--) {
    gap = full[y] <= 1 ? gap + 1 : 0;
    if (gap > HP * 0.012) {
      from = y + (gap >> 1);
      break;
    }
  }
  // marks joined up over 3 mm: a line of words is wide, low, and stands clear of the picture under it
  const k = Math.max(1, Math.round(W / 420)),
    w = Math.ceil(W / k),
    h = Math.ceil(HP / k),
    on = new Uint8Array(w * h);
  for (let y = from; y < HP; y++) for (let x = 0; x < W; x++) if (p[(y * W + x) * 4 + 3] > 60) on[((y / k) | 0) * w + ((x / k) | 0)] = 1;
  const fat = on.slice();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (on[y * w + x]) for (let u = -3; u <= 3; u++) if (x + u >= 0 && x + u < w) fat[y * w + x + u] = 1;
  const P = pieces(fat, w, h),
    words = new Uint8Array(W * HP);
  P.list.forEach((q) => {
    if (!q) return;
    const a = q.x1 - q.x0 + 1,
      b = q.y1 - q.y0 + 1;
    q.words = a > w * 0.06 && b < h * 0.06 && a > b * 2.5 && q.x0 > w * 0.03 && q.x1 < w * 0.97;
  });
  // only the ones over the picture, not marks inside it
  const top = new Int32Array(w).fill(h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const q = P.lab[y * w + x];
      if (q && !P.list[q].words && P.list[q].n > w * h * 0.002 && y < top[x]) top[x] = y;
    }
  P.list.forEach((q) => {
    if (q && q.words)
      for (let x = q.x0; x <= q.x1; x++)
        if (top[x] <= q.y1) {
          q.words = false;
          break;
        }
  });
  for (let y = from; y < HP; y++)
    for (let x = 0; x < W; x++) {
      const q = P.lab[((y / k) | 0) * w + ((x / k) | 0)];
      if (q && P.list[q].words) words[y * W + x] = 1;
    }
  return { from, words };
}

// Lifts one side's print. lines: also look for drawn seams and folds (not needed when they were already left out of the picture).
const PX = 2000,
  TOP = 0.012,
  NECK = 0.016; // pixels per metre; top of the print picture above the neck point; how far down the drawing the neck point sits, as a share of its height
export function liftPrint(big, found, f, { lines = true, base = found.base, cutName = found.cut } = {}) {
  const O = found.outside,
    page = (u, v) => {
      const x = Math.round(u / O.k),
        y = Math.round(v / O.k);
      for (const [a, b] of [
        [0, 0],
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
      ]) {
        const p = x + a,
          q = y + b;
        if (p < 0 || q < 0 || p >= O.W || q >= O.H || O.map[q * O.W + p]) return true;
      }
      return false;
    };
  // the whole drawing, neck to hem, is laid on the shirt at one scale: every print keeps its place between the collar, the hem and the middle
  const C = CUTS[cutName],
    plate = f.hem - f.top,
    s = C.length / (plate * (1 - NECK)),
    W = Math.round(2 * f.half * s * PX),
    HP = Math.round(plate * s * PX),
    { data, width: BW, height: BH } = big;
  // the drawn body, at the real shirt's scale
  const g = new Uint8ClampedArray(W * HP * 4),
    st = 1 / (s * PX);
  for (let y = 0; y < HP; y++) {
    const v = f.top + (y + 0.5) * st - 0.5;
    for (let x = 0; x < W; x++) {
      const u = f.cx + (x + 0.5 - W / 2) * st - 0.5,
        a = Math.floor(u),
        b = Math.floor(v),
        p = u - a,
        r = v - b,
        j = (y * W + x) * 4;
      let w = 0,
        R = 0,
        G = 0,
        B = 0;
      for (const [i, h, m] of [
        [a, b, (1 - p) * (1 - r)],
        [a + 1, b, p * (1 - r)],
        [a, b + 1, (1 - p) * r],
        [a + 1, b + 1, p * r],
      ]) {
        if (i < 0 || h < 0 || i >= BW || h >= BH) continue;
        const q = (h * BW + i) * 4,
          z = (m * data[q + 3]) / 255;
        w += z;
        R += data[q] * z;
        G += data[q + 1] * z;
        B += data[q + 2] * z;
      }
      if (w > 0.002) {
        g[j] = R / w;
        g[j + 1] = G / w;
        g[j + 2] = B / w;
        g[j + 3] = w * 255;
      }
    }
  }
  const N = W * HP,
    ink = new Float32Array(N);
  for (let i = 0; i < N; i++) ink[i] = (Math.max(0, Math.min(1, (far(g, i * 4, base) / 255 - 0.012) / 0.13)) * g[i * 4 + 3]) / 255;
  const gone = new Uint8Array(N),
    rim = Math.round(W * 0.012),
    other = found.shirts.find((q) => q !== f),
    off = new Uint8Array(N);
  // off: page, or hidden behind the other shirt's body
  for (let y = 0; y < HP; y++) {
    const v = f.top + (y + 0.5) * st;
    for (let x = 0; x < W; x++) {
      const u = f.cx + (x + 0.5 - W / 2) * st;
      if (page(u, v) || (other && other.onTop && v > other.top && v < other.hem && Math.abs(u - other.cx) < other.half * 1.015)) {
        off[y * W + x] = gone[y * W + x] = 1;
      }
    }
  }
  if (lines) {
    const thin = W * 0.0075,
      line = f.line;
    const on = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (ink[i] < 0.1 || off[i]) continue;
      const c = [g[i * 4], g[i * 4 + 1], g[i * 4 + 2]],
        [k, r] = shade(c, base),
        l = shade(
          c.map((v, q) => v - base[q]),
          line.map((v, q) => v - base[q]),
        );
      if ((k < 0.975 && r < 15) || (l[0] > 0.2 && l[0] < 1.15 && l[1] < 13)) on[i] = 1;
    }
    // fold marks can be drawn in a paler or darker tint too: faint, slim and long, and away from any strong ink
    const bold = new Uint8Array(N);
    for (let i = 0; i < N; i++) bold[i] = far(g, i * 4, base) > 92 ? 0 : 1;
    const away = depth(bold, W, HP);
    for (let i = 0; i < N; i++) if (!on[i] && !off[i] && ink[i] > 0.06 && bold[i] && away[i] > W * 0.004) on[i] = 1;
    const d0 = depth(on, W, HP),
      core = new Uint8Array(N);
    for (let i = 0; i < N; i++) core[i] = d0[i] > thin ? 0 : 1;
    const dc = depth(core, W, HP),
      slimOn = new Uint8Array(N),
      thick = new Uint8Array(N);
    for (let i = 0; i < N; i++)
      if (on[i]) {
        if (dc[i] > thin * 1.25) slimOn[i] = 1;
        else thick[i] = 1;
      }
    const deep = depth(slimOn, W, HP),
      { lab, list } = pieces(slimOn, W, HP);
    for (let i = 0; i < N; i++)
      if (lab[i]) {
        const p = list[lab[i]];
        if (deep[i] > p.deep) p.deep = deep[i];
        if (deep[i] > thin) p.fat = (p.fat || 0) + 1;
        const x = i % W;
        if ((x && off[i - 1]) || (x < W - 1 && off[i + 1]) || (i >= W && off[i - W]) || (i < N - W && off[i + W])) p.edge = 1;
      }
    const kill = new Uint8Array(list.length);
    list.forEach((p, n) => {
      if (!p) return;
      const w = p.x1 - p.x0 + 1,
        h = p.y1 - p.y0 + 1,
        diag = Math.hypot(w, h),
        touch = p.edge || p.x0 < rim || p.x1 > W - rim || p.y0 < rim || p.y1 > HP - rim,
        slim = (p.fat || 0) < p.n * 0.02,
        run = p.n / Math.max(1.2, Math.min(p.deep, thin) * 1.3) / diag;
      if (slim && diag > W * 0.07 && (touch || (run < 1.7 && Math.min(w, h) > W * 0.012) || (w > W * 0.16 && p.y0 > HP * 0.88))) kill[n] = 1;
    });
    const T = pieces(thick, W, HP);
    T.list.forEach((p, n) => {
      if (p && f.neck > 0.09 && p.y0 < HP * 0.12 && p.y1 < HP * 0.19 && Math.abs((p.x0 + p.x1) / 2 - W / 2) < W * 0.12) p.kill = 1;
    });
    for (let i = 0; i < N; i++) if (T.lab[i] && T.list[T.lab[i]].kill) gone[i] = 1; // the dark inside of the neck
    // stitches: short dashes that run beside a line that is going
    const near = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (lab[i] && kill[lab[i]]) near[i] = 1;
    const nd = depth(
      near.map((v) => 1 - v),
      W,
      HP,
    );
    list.forEach((p, n) => {
      if (!p || kill[n]) return;
      if (p.deep <= thin * 0.7 && Math.hypot(p.x1 - p.x0, p.y1 - p.y0) < W * 0.03) {
        const i = ((p.y0 + p.y1) >> 1) * W + ((p.x0 + p.x1) >> 1);
        if (nd[i] < W * 0.024) kill[n] = 1;
      }
    });
    for (let i = 0; i < N; i++) if (lab[i] && kill[lab[i]]) gone[i] = 1;
    // soft edges of those lines go too
    for (let pass = 0; pass < 3; pass++) {
      const a = gone.slice();
      for (let i = 1; i < N - 1; i++)
        if (!gone[i] && (a[i - 1] || a[i + 1] || a[i - W] || a[i + W])) {
          const c = [g[i * 4], g[i * 4 + 1], g[i * 4 + 2]];
          if (shade(c, base)[1] < 40 || pass < 2) gone[i] = 1;
        }
    }
  }
  {
    const z = Math.round(HP * 0.36),
      left = new Uint8Array(N),
      od = depth(
        off.map((v) => 1 - v),
        W,
        HP,
      );
    for (let i = 0; i < W * z; i++) if (!gone[i] && ink[i] > 0.05) left[i] = 1;
    const P = pieces(left, W, HP);
    for (let i = 0; i < W * z; i++) if (P.lab[i] && od[i] < W * 0.012) P.list[P.lab[i]].by = 1;
    for (let i = 0; i < W * z; i++) {
      const p = P.lab[i] && P.list[P.lab[i]];
      if (p && p.by && Math.min(p.x1 - p.x0, p.y1 - p.y0) < W * 0.02) gone[i] = 1;
    }
  }
  for (let y = 0; y < HP; y++)
    for (let x = 0; x < W; x++) if (x < rim || x >= W - rim || y >= HP - rim * 0.8 || g[(y * W + x) * 4 + 3] < 250) gone[y * W + x] = 1; // the outline itself
  // fill what was under the lines from the nearest clean spot
  const src = new Int32Array(N).fill(-1);
  for (let i = 0; i < N; i++) if (!gone[i]) src[i] = i;
  const dx = (i) => i % W,
    dist = (i, j) => {
      const a = dx(i) - dx(j),
        b = ((i / W) | 0) - ((j / W) | 0);
      return a * a + b * b;
    };
  const pull = (i, j) => {
    if (src[j] >= 0 && (src[i] < 0 || dist(i, src[j]) < dist(i, src[i]))) src[i] = src[j];
  };
  for (let y = 0; y < HP; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!gone[i]) continue;
      if (x) pull(i, i - 1);
      if (y) pull(i, i - W);
      if (x && y) pull(i, i - W - 1);
      if (y && x < W - 1) pull(i, i - W + 1);
    }
  for (let y = HP - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      if (!gone[i]) continue;
      if (x < W - 1) pull(i, i + 1);
      if (y < HP - 1) pull(i, i + W);
      if (x < W - 1 && y < HP - 1) pull(i, i + W + 1);
      if (x && y < HP - 1) pull(i, i + W - 1);
    }
  // take the shirt colour out of the ink
  for (let i = 0; i < W * Math.round(HP * 0.36); i++) if (off[i]) src[i] = -1;
  const p = new Uint8ClampedArray(N * 4),
    full = new Uint32Array(HP);
  for (let i = 0; i < N; i++) {
    const j = src[i] < 0 ? i : src[i],
      t = src[i] < 0 ? 0 : ink[j];
    if (t < 0.015) continue;
    for (let c = 0; c < 3; c++) p[i * 4 + c] = (g[j * 4 + c] - (1 - t) * base[c]) / t;
    p[i * 4 + 3] = t * 255;
    if (t > 0.2) full[(i / W) | 0]++;
  }
  // a crumb of the outline can stay behind in a corner of the hem: small, by the side seam, and on its own
  if (lines) {
    const z = Math.round(HP * 0.9),
      Z = HP - z,
      on = new Uint8Array(W * Z);
    for (let i = 0; i < on.length; i++) on[i] = p[(z * W + i) * 4 + 3] > 4 ? 1 : 0;
    const P = pieces(on, W, Z);
    P.list.forEach((q) => {
      if (q) q.crumb = q.y0 > 1 && q.x1 - q.x0 < W * 0.08 && q.y1 - q.y0 < HP * 0.05 && (q.x0 < W * 0.05 || q.x1 > W * 0.95);
    });
    let near = 0;
    for (let i = 0; i < on.length; i++) if (on[i] && !P.list[P.lab[i]].crumb && (i % W < W * 0.1 || i % W > W * 0.9)) near++;
    if (near < W * Z * 0.004) for (let i = 0; i < on.length; i++) if (on[i] && P.list[P.lab[i]].crumb) p[(z * W + i) * 4 + 3] = 0;
  }
  // Onto the shirt, in the middle, at that one scale. A picture that runs to both side seams is drawn out sideways to reach them there too, since the real shirt is wider than the drawing; words standing over it keep their shape.
  const H = Math.round((C.length + TOP) * PX),
    OW = Math.round(2 * C.half * PX),
    out = new Uint8ClampedArray(OW * H * 4),
    up = H - HP,
    left = Math.round((OW - W) / 2);
  const run = OW > W ? running(p, full, W, HP, rim) : null,
    wx = run ? (W - 2 * rim) / OW : 1;
  for (let v = Math.max(0, up); v < H; v++) {
    const y = v - up;
    if (y >= HP) break;
    if (run && y >= run.from)
      for (let u = 0; u < OW; u++) {
        const x = rim + (u + 0.5) * wx - 0.5,
          x0 = Math.max(0, Math.floor(x)),
          t = x - x0,
          j = (v * OW + u) * 4;
        let A = 0,
          R = 0,
          G = 0,
          B = 0;
        for (const [q, m] of [
          [x0, 1 - t],
          [Math.min(W - 1, x0 + 1), t],
        ]) {
          const n = y * W + q,
            z = run.words[n] ? 0 : p[n * 4 + 3] * m;
          A += z;
          R += p[n * 4] * z;
          G += p[n * 4 + 1] * z;
          B += p[n * 4 + 2] * z;
        }
        if (A > 0.5) {
          out[j] = R / A;
          out[j + 1] = G / A;
          out[j + 2] = B / A;
          out[j + 3] = A;
        }
      }
    for (let u = Math.max(0, left); u < Math.min(OW, left + W); u++) {
      const n = y * W + u - left,
        i = n * 4,
        j = (v * OW + u) * 4;
      if (run && y >= run.from && !run.words[n]) continue;
      if (p[i + 3] > out[j + 3]) for (let c = 0; c < 4; c++) out[j + c] = p[i + c];
    }
  }
  if (lines) {
    // hairlines left close under a shoulder seam are the drawing's; prints don't sit there
    const Z = Math.round(H * 0.25),
      on = new Uint8Array(OW * Z);
    for (let i = 0; i < on.length; i++) on[i] = out[i * 4 + 3] > 8 ? 1 : 0;
    const P = pieces(on, OW, Z),
      d = depth(on, OW, Z),
      tn = Math.tan((20 * Math.PI) / 180);
    for (let i = 0; i < on.length; i++) {
      const q = P.lab[i] && P.list[P.lab[i]];
      if (!q) continue;
      const x = Math.abs((i % OW) - OW / 2) / PX,
        y = TOP - ((i / OW) | 0) / PX;
      if (d[i] > q.deep) q.deep = d[i];
      if (x < C.neckHalf + 0.01 || -(x - C.neckHalf) * tn - y > 0.06) q.keep = 1;
    }
    for (let i = 0; i < on.length; i++) {
      const q = P.lab[i] && P.list[P.lab[i]];
      if (q && !q.keep && q.deep <= W * 0.005) out[i * 4 + 3] = 0;
    }
  }
  return { data: out, width: OW, height: H, some: full.some((v) => v > 2) };
}
// is this a drawing of a whole T-shirt, or only a print on its own? A shirt has shoulders that narrow to the neck, sleeves that reach out past the body, and a straight, solid body below them
export function wholeShirt(found) {
  const { map, W, H, k } = found.outside;
  return found.shirts.every((f) => {
    const tall = f.hem - f.top,
      r = tall / (2 * f.half);
    if (r < 0.8 || r > 2) return false;
    const reach = (v, d) => {
      const y = Math.round((f.top + tall * v) / k);
      let x = Math.round(f.cx / k),
        n = 0,
        gap = 0;
      if (y < 0 || y >= H) return 0;
      for (; x >= 0 && x < W && gap < 4; x += d) {
        n++;
        gap = map[y * W + x] ? gap + 1 : 0;
      }
      return ((n - gap) * k) / f.half;
    };
    const mid = (a, b, d) => {
        const q = [];
        for (let v = a; v <= b; v += 0.02) q.push(reach(v, d));
        return q.sort((x, y) => x - y)[q.length >> 1];
      },
      most = (a, b, d) => {
        let m = 0;
        for (let v = a; v <= b; v += 0.02) m = Math.max(m, reach(v, d));
        return m;
      };
    let solid = 0,
      all = 0;
    for (let v = 0.2; v < 0.95; v += 0.03)
      for (let u = -0.85; u <= 0.86; u += 0.1) {
        const x = Math.round((f.cx + u * f.half) / k),
          y = Math.round((f.top + tall * v) / k);
        all++;
        if (x >= 0 && x < W && y >= 0 && y < H && !map[y * W + x]) solid++;
      }
    return (
      solid > all * 0.97 &&
      [-1, 1].some(
        (d) =>
          most(0.2, 0.55, d) > 1.22 &&
          mid(0.7, 0.9, d) > 0.8 &&
          mid(0.7, 0.9, d) < 1.2 &&
          Math.abs(reach(0.66, d) - reach(0.93, d)) < 0.16 &&
          reach(0.03, d) < 0.8,
      )
    );
  });
}
