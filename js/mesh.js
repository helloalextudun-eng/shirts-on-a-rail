// Turns the coarse simulated shirt into a smooth, thick one that can be drawn.
import { neckField } from './cotton.js';

export function buildSkin(shirt) {
  const n = shirt.n,
    T = shirt.tris,
    nt = T.length;
  // one round of Loop subdivision; every new point is a fixed blend of old ones
  const E = new Map(),
    key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a);
  for (const t of T)
    for (let e = 0; e < 3; e++) {
      const a = t[e],
        b = t[(e + 1) % 3],
        c = t[(e + 2) % 3],
        k = key(a, b);
      if (!E.has(k)) E.set(k, { a, b, o: [], id: n + E.size });
      E.get(k).o.push(c);
    }
  const nb = Array.from({ length: n }, () => []),
    rim = Array.from({ length: n }, () => []);
  for (const e of E.values()) {
    nb[e.a].push(e.b);
    nb[e.b].push(e.a);
    if (e.o.length === 1) {
      rim[e.a].push(e.b);
      rim[e.b].push(e.a);
    }
  }
  const idx = [],
    wt = [],
    start = [0];
  const push = (l) => {
    for (const [i, w] of l) {
      idx.push(i);
      wt.push(w);
    }
    start.push(idx.length);
  };
  for (let i = 0; i < n; i++) {
    if (rim[i].length === 2)
      push([
        [i, 0.75],
        [rim[i][0], 0.125],
        [rim[i][1], 0.125],
      ]);
    else if (rim[i].length) push([[i, 1]]);
    else {
      const k = nb[i].length,
        c = Math.cos((2 * Math.PI) / k),
        b = (0.625 - (0.375 + 0.25 * c) ** 2) / k;
      push([[i, 1 - k * b], ...nb[i].map((j) => [j, b])]);
    }
  }
  for (const e of E.values())
    push(
      e.o.length === 2
        ? [
            [e.a, 0.375],
            [e.b, 0.375],
            [e.o[0], 0.125],
            [e.o[1], 0.125],
          ]
        : [
            [e.a, 0.5],
            [e.b, 0.5],
          ],
    );
  const N = start.length - 1;

  // triangles of the smooth mesh, with a separate drawing vertex wherever the flat pattern position differs
  const V = new Map(),
    vid = [],
    vuv = [],
    vpart = [],
    varm = [],
    tri = [],
    ptri = [];
  let arm = 0; // arm: which sleeve a point belongs to, -1 or 1
  const vert = (p, u, part) => {
    const k = p + '|' + part + '|' + u[0].toFixed(5) + '|' + u[1].toFixed(5);
    let i = V.get(k);
    if (i === undefined) {
      i = vid.length;
      V.set(k, i);
      vid.push(p);
      vuv.push(u[0], u[1]);
      vpart.push(part);
      varm.push(arm);
    }
    return i;
  };
  const edgeOut = [];
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = T[t],
      [A, B, C] = shirt.uv[t],
      q = shirt.part[t];
    arm = q === 2 ? Math.sign(shirt.pos[3 * a] + shirt.pos[3 * b] + shirt.pos[3 * c]) : 0;
    const ab = E.get(key(a, b)),
      bc = E.get(key(b, c)),
      ca = E.get(key(c, a)),
      h = (P, Q) => [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2];
    const AB = h(A, B),
      BC = h(B, C),
      CA = h(C, A);
    for (const [i, j, k, I, J, K] of [
      [a, ab.id, ca.id, A, AB, CA],
      [ab.id, b, bc.id, AB, B, BC],
      [ca.id, bc.id, c, CA, BC, C],
      [ab.id, bc.id, ca.id, AB, BC, CA],
    ]) {
      tri.push(vert(i, I, q), vert(j, J, q), vert(k, K, q));
      ptri.push(i, j, k);
    }
    for (const [e, i, j, I, J, M] of [
      [ab, a, b, A, B, AB],
      [bc, b, c, B, C, BC],
      [ca, c, a, C, A, CA],
    ])
      if (e.o.length === 1) edgeOut.push([i, e.id, I, M, q], [e.id, j, M, J, q]);
  }
  const nv = vid.length;
  // two shells (outside, inside) and a strip that closes the open edges
  const attr = new Float32Array((nv * 2 + edgeOut.length * 4) * 7),
    near = neckField(shirt);
  // the smoothing above moves every point a little; its place on the flat piece moves the same way, or straight lines of a print would wobble
  const flat = new Map();
  T.forEach((t, k) =>
    t.forEach((i, c) => {
      const q = shirt.part[k],
        id = q * 1e6 + i,
        u = shirt.uv[k][c],
        o = flat.get(id);
      if (o === undefined) flat.set(id, u);
      else if (o && Math.abs(o[0] - u[0]) + Math.abs(o[1] - u[1]) > 1e-6) flat.set(id, null);
    }),
  );
  for (let i = 0; i < nv; i++) {
    if (vpart[i] === 3) continue;
    let a = 0,
      b = 0,
      ok = true;
    for (let k = start[vid[i]]; k < start[vid[i] + 1] && ok; k++) {
      const u = flat.get(vpart[i] * 1e6 + idx[k]);
      if (!u) ok = false;
      else {
        a += u[0] * wt[k];
        b += u[1] * wt[k];
      }
    }
    if (ok && Math.hypot(a - vuv[2 * i], b - vuv[2 * i + 1]) < 0.006) {
      vuv[2 * i] = a;
      vuv[2 * i + 1] = b;
    }
  }
  const put = (i, p, u, v, part, shell, arm = 0) => attr.set([p, u, v, part, shell, ...(part === 2 ? [1, arm] : near(part, u, v))], i * 7);
  for (let i = 0; i < nv; i++) {
    put(i, vid[i], vuv[2 * i], vuv[2 * i + 1], vpart[i], 1, varm[i]);
    put(nv + i, vid[i], vuv[2 * i], vuv[2 * i + 1], vpart[i], -1, varm[i]);
  }
  const index = [];
  for (let i = 0; i < tri.length; i += 3) index.push(tri[i], tri[i + 1], tri[i + 2]);
  for (let i = 0; i < tri.length; i += 3) index.push(nv + tri[i], nv + tri[i + 2], nv + tri[i + 1]);
  let m = nv * 2;
  for (const [i, j, I, J, q] of edgeOut) {
    put(m, i, I[0], I[1], q, 2);
    put(m + 1, j, J[0], J[1], q, 2);
    put(m + 2, i, I[0], I[1], q, -2);
    put(m + 3, j, J[0], J[1], q, -2); // 2: the edge itself
    index.push(m, m + 2, m + 1, m + 1, m + 2, m + 3);
    m += 4;
  }
  return {
    N,
    coarse: n,
    start: Uint32Array.from(start),
    idx: Uint32Array.from(idx),
    wt: Float32Array.from(wt),
    ptri: Uint32Array.from(ptri),
    attr,
    index: Uint32Array.from(index),
  };
}

const W = 256; // data texture width
export const rowsFor = (N) => Math.ceil(N / W);
// smooth positions and normals for one moment, written into out (4 floats per point; positions first, then normals)
export function skinFrame(skin, x, out, offset) {
  const { N, start, idx, wt, ptri } = skin,
    P = skin.tmpP || (skin.tmpP = new Float32Array(N * 3)),
    Q = skin.tmpQ || (skin.tmpQ = new Float32Array(N * 3));
  for (let i = 0; i < N; i++) {
    let a = 0,
      b = 0,
      c = 0;
    for (let k = start[i]; k < start[i + 1]; k++) {
      const j = 3 * idx[k],
        w = wt[k];
      a += x[j] * w;
      b += x[j + 1] * w;
      c += x[j + 2] * w;
    }
    P[3 * i] = a;
    P[3 * i + 1] = b;
    P[3 * i + 2] = c;
  }
  Q.fill(0);
  for (let t = 0; t < ptri.length; t += 3) {
    const a = 3 * ptri[t],
      b = 3 * ptri[t + 1],
      c = 3 * ptri[t + 2];
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    Q[a] += nx;
    Q[a + 1] += ny;
    Q[a + 2] += nz;
    Q[b] += nx;
    Q[b + 1] += ny;
    Q[b + 2] += nz;
    Q[c] += nx;
    Q[c + 1] += ny;
    Q[c + 2] += nz;
  }
  const rows = rowsFor(N),
    base2 = offset + rows * W * 4;
  for (let i = 0; i < N; i++) {
    const l = 1 / (Math.sqrt(Q[3 * i] ** 2 + Q[3 * i + 1] ** 2 + Q[3 * i + 2] ** 2) || 1),
      o = offset + 4 * i,
      q = base2 + 4 * i;
    out[o] = P[3 * i];
    out[o + 1] = P[3 * i + 1];
    out[o + 2] = P[3 * i + 2];
    out[q] = Q[3 * i] * l;
    out[q + 1] = Q[3 * i + 1] * l;
    out[q + 2] = Q[3 * i + 2] * l;
  }
}
export const TEX_W = W;
