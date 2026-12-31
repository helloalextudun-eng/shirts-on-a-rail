import { HANGER, hangerY } from './cloth.js';
// Wooden hanger, wire hook and rail as plain meshes: position, normal, material (0 wood, 1 wire, 2 rail)
function sweep(path, ring, out, mat, close) {
  const base = out.v.length / 7,
    m = ring(0).length;
  path.forEach((p, i) => {
    for (const [q, nn] of ring(i)) out.v.push(p[0] + q[0], p[1] + q[1], p[2] + q[2], nn[0], nn[1], nn[2], mat);
  });
  for (let i = 0; i < path.length - 1; i++)
    for (let j = 0; j < m; j++) {
      const a = base + i * m + j,
        b = base + i * m + ((j + 1) % m);
      out.i.push(a, a + m, b, b, a + m, b + m);
    }
  if (close)
    for (const [i, s] of [
      [0, 1],
      [path.length - 1, -1],
    ]) {
      const c = out.v.length / 7,
        p = path[i],
        d = i ? [p[0] - path[i - 1][0], p[1] - path[i - 1][1]] : [p[0] - path[1][0], p[1] - path[1][1]],
        l = Math.hypot(...d);
      out.v.push(p[0], p[1], p[2], d[0] / l, d[1] / l, 0, mat);
      for (let j = 0; j < m; j++) {
        const a = base + i * m + j,
          b = base + i * m + ((j + 1) % m);
        s > 0 ? out.i.push(c, a, b) : out.i.push(c, b, a);
      }
    }
}
function tube(path, r, out, mat, k = 10) {
  sweep(
    path,
    (i) => {
      const a = path[Math.max(0, i - 1)],
        b = path[Math.min(path.length - 1, i + 1)],
        d = [b[0] - a[0], b[1] - a[1]],
        l = Math.hypot(...d) || 1,
        nx = -d[1] / l,
        ny = d[0] / l;
      return Array.from({ length: k }, (_, j) => {
        const t = (2 * Math.PI * j) / k,
          c = Math.cos(t),
          s = Math.sin(t),
          n = [nx * c, ny * c, s];
        return [n.map((v) => v * r), n];
      });
    },
    out,
    mat,
    true,
  );
}
export function buildHanger(railR) {
  const out = { v: [], i: [] },
    H = HANGER,
    K = 44;
  const xs = Array.from({ length: K + 1 }, (_, i) => -H.half + (2 * H.half * i) / K);
  const path = xs.map((x) => {
    const tall = 0.04 - (0.016 * Math.abs(x)) / H.half;
    return [x, hangerY(x) - tall / 2, 0];
  });
  sweep(
    path,
    (i) => {
      const t = Math.abs(xs[i]) / H.half,
        tall = 0.04 - 0.016 * t,
        end = Math.min(1, (1 - t) * 14 + 0.35),
        hh = (tall / 2) * end,
        dd = H.r * end,
        pw = 2.6;
      return Array.from({ length: 20 }, (_, j) => {
        const a = (2 * Math.PI * j) / 20,
          c = Math.cos(a),
          s = Math.sin(a),
          f = Math.pow(Math.abs(c) ** pw + Math.abs(s) ** pw, -1 / pw);
        let ny = (Math.sign(s) * Math.abs(s * f) ** (pw - 1)) / hh,
          nz = (Math.sign(c) * Math.abs(c * f) ** (pw - 1)) / dd;
        const l = Math.hypot(ny, nz);
        return [
          [0, s * f * hh, -c * f * dd],
          [0, ny / l, -nz / l],
        ];
      });
    },
    out,
    0,
    true,
  );
  // hook: straight stem, a lazy S, then over the rail
  const R = railR + 0.0022,
    h = [];
  h.push([0, -H.hook - 0.004, 0], [0, -H.hook + 0.012, 0]);
  const a0 = -0.8 * Math.PI,
    bez = (t, a, b, c, d) => (1 - t) ** 3 * a + 3 * t * (1 - t) ** 2 * b + 3 * t * t * (1 - t) * c + t ** 3 * d;
  const ex = R * Math.cos(a0),
    ey = R * Math.sin(a0),
    tx = Math.sin(a0),
    ty = -Math.cos(a0);
  for (let i = 1; i <= 14; i++) {
    const t = i / 14;
    h.push([bez(t, 0, 0, ex - tx * 0.022, ex), bez(t, -H.hook + 0.012, -H.hook + 0.034, ey - ty * 0.022, ey), 0]);
  }
  for (let i = 1; i <= 22; i++) {
    const a = a0 - (i / 22) * 1.02 * Math.PI;
    h.push([R * Math.cos(a), R * Math.sin(a), 0]);
  }
  tube(
    h.map((p) => [p[0], p[1] + H.hook, 0]),
    0.0017,
    out,
    1,
  );
  return { v: Float32Array.from(out.v), i: Uint32Array.from(out.i) };
}
export function buildRail(r) {
  const out = { v: [], i: [] };
  tube(
    [
      [-4, 0, 0],
      [4, 0, 0],
    ],
    r,
    out,
    2,
    40,
  );
  return { v: Float32Array.from(out.v), i: Uint32Array.from(out.i) };
}
