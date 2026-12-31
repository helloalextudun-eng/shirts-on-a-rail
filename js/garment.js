// Cuts a T-shirt from flat pattern pieces and sews them into one mesh.
// Units are metres. x runs across the shirt, y is up, the front of the shirt faces +z.

export const CUTS = {
  drop: {
    name: 'Drop shoulder',
    half: 0.302,
    length: 0.745,
    neckHalf: 0.096,
    frontDrop: 0.098,
    backDrop: 0.022,
    slope: 20,
    armhole: 0.268,
    sleeveTop: 0.235,
    sleeveUnder: 0.1,
    cuff: 0.222,
    hemHalf: 0.3,
  },
  boxy: {
    name: 'Boxy',
    half: 0.318,
    length: 0.68,
    neckHalf: 0.096,
    frontDrop: 0.098,
    backDrop: 0.022,
    slope: 20,
    armhole: 0.27,
    sleeveTop: 0.225,
    sleeveUnder: 0.095,
    cuff: 0.225,
    hemHalf: 0.318,
  },
};
export const SPACING = 0.0118;
const COLLAR = 0.021; // height of the rib collar

// ---- small Delaunay triangulator (Bowyer-Watson) ----
function delaunay(px, py) {
  const n = px.length;
  const X = Float64Array.from([...px, -10, 10, 0]),
    Y = Float64Array.from([...py, -10, -10, 14]);
  let tris = [mk(n, n + 1, n + 2)];
  function mk(a, b, c) {
    const ax = X[a],
      ay = Y[a],
      bx = X[b] - ax,
      by = Y[b] - ay,
      cx = X[c] - ax,
      cy = Y[c] - ay;
    const d = 2 * (bx * cy - by * cx),
      b2 = bx * bx + by * by,
      c2 = cx * cx + cy * cy;
    const ux = (cy * b2 - by * c2) / d,
      uy = (bx * c2 - cx * b2) / d;
    return [a, b, c, ax + ux, ay + uy, ux * ux + uy * uy];
  }
  const order = [...Array(n).keys()].sort((i, j) => X[i] - X[j] || Y[i] - Y[j]);
  const done = [];
  for (const p of order) {
    const edges = new Map(),
      keep = [];
    for (const t of tris) {
      const dx = X[p] - t[3],
        dy = Y[p] - t[4];
      if (dx > 0 && dx * dx > t[5] * (1 + 1e-9)) {
        done.push(t);
        continue;
      }
      if (dx * dx + dy * dy < t[5] * (1 - 1e-12)) {
        for (const [a, b] of [
          [t[0], t[1]],
          [t[1], t[2]],
          [t[2], t[0]],
        ]) {
          const k = a < b ? a * 1e6 + b : b * 1e6 + a;
          edges.has(k) ? edges.set(k, null) : edges.set(k, [a, b]);
        }
      } else keep.push(t);
    }
    tris = keep;
    for (const e of edges.values()) if (e) tris.push(mk(e[0], e[1], p));
  }
  return done
    .concat(tris)
    .filter((t) => t[0] < n && t[1] < n && t[2] < n)
    .map((t) => {
      const [a, b, c] = t;
      return (X[b] - X[a]) * (Y[c] - Y[a]) - (Y[b] - Y[a]) * (X[c] - X[a]) > 0 ? [a, b, c] : [a, c, b];
    });
}

function inside(poly, x, y) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i],
      [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
}
function edgeDist(poly, x, y) {
  let m = 1e9;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0],
      ay = poly[j][1],
      bx = poly[i][0] - ax,
      by = poly[i][1] - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1)));
    m = Math.min(m, Math.hypot(x - ax - bx * t, y - ay - by * t));
  }
  return m;
}
const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// split a polyline into n equal steps, ends included
function walk(pts, n) {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const out = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const s = (L[L.length - 1] * i) / n;
    while (k < pts.length - 2 && L[k + 1] < s) k++;
    const f = (s - L[k]) / (L[k + 1] - L[k] || 1);
    out.push([pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f]);
  }
  return out;
}
const steps = (len, h) => Math.max(2, Math.round(len / h));

export function buildShirt(cut, h = SPACING) {
  const rnd = dice(1234); // same cut, same mesh, every time
  const C = cut,
    rad = Math.PI / 180;
  const vx = [],
    vy = [],
    vz = []; // starting pose
  const tris = [],
    rest = []; // per triangle: vertex ids, and its flat 2D corners
  const part = []; // per triangle: 0 front, 1 back, 2 sleeve, 3 collar
  const uv = []; // per triangle corner: position on its flat piece
  const add = (x, y, z) => (vx.push(x), vy.push(y), vz.push(z), vx.length - 1);

  const S = [C.half, -(C.half - C.neckHalf) * Math.tan(C.slope * rad)];
  const U = [C.half, S[1] - C.armhole];
  const H = [C.hemHalf, -C.length];
  const neck = (d) =>
    Array.from({ length: 41 }, (_, i) => {
      // from one side of the neck to the other, left to right
      const a = Math.PI * (i / 40);
      return [-C.neckHalf * Math.cos(a), -d * Math.pow(Math.sin(a), d > 0.05 ? 0.92 : 0.8)];
    });

  const nSh = steps(Math.hypot(S[0] - C.neckHalf, S[1]), h),
    nArm = steps(C.armhole, h);
  const nSide = steps(Math.hypot(U[0] - H[0], U[1] - H[1]), h),
    nHem = steps(2 * H[0], h);

  // seam points shared by the front and the back
  const seam = {};
  const put = (key, pts, z) => (seam[key] = pts.map(([x, y]) => [add(x, y, z), x, y]));
  for (const s of [-1, 1]) {
    const m = ([x, y]) => [s * x, y];
    put('sh' + s, walk([[C.neckHalf, 0], S], nSh).map(m), 0);
    const side = walk([U, H], nSide).map(m);
    seam['side' + s] = side.map(([x, y]) => [add(x, y, 0), x, y]);
  }
  const armPts = (s) => walk([S, [S[0] - 0.006, (S[1] + U[1]) / 2], U], nArm).map(([x, y]) => [s * x, y]);

  function fill(poly, ids, z, toUV, kind, flip) {
    // poly: [id,x,y] around the edge, counter-clockwise. Adds the inside points and the triangles.
    const P = poly.map((p) => [p[1], p[2]]),
      X = P.map((p) => p[0]),
      Y = P.map((p) => p[1]),
      id = poly.map((p) => p[0]);
    const x0 = Math.min(...X),
      x1 = Math.max(...X),
      y0 = Math.min(...Y),
      y1 = Math.max(...Y);
    let row = 0;
    for (let y = y1 - h * 0.5; y > y0; y -= h * 0.866, row++)
      for (let x = x0 + (row & 1 ? h / 2 : 0); x < x1; x += h) {
        const jx = x + (rnd() - 0.5) * h * 0.25,
          jy = y + (rnd() - 0.5) * h * 0.25;
        if (inside(P, jx, jy) && edgeDist(P, jx, jy) > h * 0.62) {
          X.push(jx);
          Y.push(jy);
          id.push(z(jx, jy));
        }
      }
    for (const t of delaunay(X, Y)) {
      const cx = (X[t[0]] + X[t[1]] + X[t[2]]) / 3,
        cy = (Y[t[0]] + Y[t[1]] + Y[t[2]]) / 3;
      if (!inside(P, cx, cy)) continue;
      const a = flip ? [t[0], t[2], t[1]] : t;
      tris.push(a.map((i) => id[i]));
      rest.push(a.map((i) => [X[i], Y[i]]));
      part.push(kind);
      uv.push(a.map((i) => toUV(X[i], Y[i])));
    }
  }

  const arms = {};
  const necks = {};
  for (const side of [0, 1]) {
    // 0 front, 1 back
    const zs = side ? -0.012 : 0.012;
    const hem = walk([[-H[0], H[1]], H], nHem);
    const hemIds = hem.map(([x, y], i) => (i === 0 ? seam['side-1'][nSide] : i === nHem ? seam.side1[nSide] : [add(x, y, zs), x, y]));
    for (const s of [-1, 1]) {
      arms[side + '' + s] = armPts(s).map(([x, y], i) =>
        i === 0 ? seam['sh' + s][nSh] : i === nArm ? seam['side' + s][0] : [add(x, y, zs * 0.6), x, y],
      );
    }
    const nk = neck(side ? C.backDrop : C.frontDrop);
    const len = nk.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - nk[i - 1][0], p[1] - nk[i - 1][1]) : 0), 0);
    const nN = steps(len, h);
    necks[side] = walk(nk, nN).map(([x, y], i) => (i === 0 ? seam['sh-1'][0] : i === nN ? seam.sh1[0] : [add(x, y, zs), x, y]));
    // counter-clockwise: hem left to right, right side up, right arm up, right shoulder in, neck right to left, left shoulder out, left arm down, left side down
    const rev = (a) => a.slice().reverse();
    const loop = [
      ...hemIds.slice(0, -1),
      ...rev(seam.side1).slice(0, -1),
      ...rev(arms[side + '1']).slice(0, -1),
      ...rev(seam.sh1).slice(0, -1),
      ...rev(necks[side]).slice(0, -1),
      ...seam['sh-1'].slice(0, -1),
      ...arms[side + '-1'].slice(0, -1),
      ...seam['side-1'].slice(0, -1),
    ];
    fill(
      loop,
      null,
      (x, y) => add(x, y, zs),
      (x, y) => [side ? -x : x, y],
      side,
      !!side,
    );
  }

  // sleeves: a front half and a back half, joined along the top fold and the underarm seam
  const nSl = steps((C.sleeveTop + C.sleeveUnder) / 2, h),
    nCuff = steps(C.cuff, h);
  const tilt = Math.asin((C.sleeveTop - C.sleeveUnder) / C.armhole);
  for (const s of [-1, 1]) {
    // flat piece: v runs down the sleeve, u from the top fold to the underarm
    const capU = Math.cos(tilt) * C.armhole;
    const top = walk(
        [
          [0, 0],
          [0, C.sleeveTop],
        ],
        nSl,
      ),
      und = walk(
        [
          [capU, C.armhole * Math.sin(tilt)],
          [C.cuff, C.sleeveTop],
        ],
        nSl,
      );
    // starting pose: stretched out from the shoulder, pointing down and out
    const ang = 48 * rad,
      dir = [Math.cos(ang), -Math.sin(ang)],
      per = [-Math.sin(ang), -Math.cos(ang)];
    const pose = (u, v) => [s * (S[0] + dir[0] * v + per[0] * u * 0.98), S[1] + dir[1] * v + per[1] * u * 0.98];
    const mk2 = (u, v, z) => {
      const [x, y] = pose(u, v);
      return add(x, y, z);
    };
    const topIds = top.map(([u, v], i) => (i === 0 ? [seam['sh' + s][nSh][0], u, v] : [mk2(u, v, 0), u, v]));
    const undIds = und.map(([u, v], i) => (i === 0 ? [seam['side' + s][0][0], u, v] : [mk2(u, v, 0), u, v]));
    for (const side of [0, 1]) {
      const zs = side ? -0.014 : 0.014;
      const cap = arms[side + '' + s].map((p, i) => [p[0], (capU * i) / nArm, (C.armhole * Math.sin(tilt) * i) / nArm]);
      const cuff = walk(
        [
          [0, C.sleeveTop],
          [C.cuff, C.sleeveTop],
        ],
        nCuff,
      ).map(([u, v], i) => (i === 0 ? topIds[nSl] : i === nCuff ? undIds[nSl] : [mk2(u, v, zs), u, v]));
      const loop = [...cap.slice(0, -1), ...undIds.slice(0, -1), ...cuff.slice().reverse().slice(0, -1), ...topIds.slice().reverse().slice(0, -1)];
      fill(
        loop,
        null,
        (u, v) => mk2(u, v, zs),
        (u, v) => [u * (side ? -1 : 1), v - C.sleeveTop],
        2,
        (side === 1) !== (s === -1),
      );
    }
  }

  // rib collar: a band standing on the neck edge, cut shorter than the opening so that it hugs the neck
  const ring = [...necks[0].slice(0, -1), ...necks[1].slice().reverse().slice(0, -1)];
  const nR = 2,
    rows = [ring.map((p) => p[0])];
  const per = (i) => ring[(i + ring.length) % ring.length];
  const segs = ring.map((p, i) => Math.hypot(per(i + 1)[1] - p[1], per(i + 1)[2] - p[2]));
  const cum = segs.reduce((a, s) => (a.push(a[a.length - 1] + s), a), [0]);
  for (let r = 1; r <= nR; r++)
    rows.push(
      ring.map((p, i) => {
        const isBack = i >= necks[0].length - 1,
          k = r / nR;
        return add(p[1] * (1 - 0.1 * k), p[2] + COLLAR * k * (isBack ? 1 : 0.85), (isBack ? -0.012 : 0.012) * (vz[p[0]] === 0 ? 0 : 1));
      }),
    );
  const shrink = 0.9;
  for (let r = 0; r < nR; r++)
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length,
        w0 = 1 - ((1 - shrink) * r) / nR,
        w1 = 1 - ((1 - shrink) * (r + 1)) / nR;
      const a = rows[r][i],
        b = rows[r][j],
        c = rows[r + 1][i],
        d = rows[r + 1][j],
        s0 = cum[i],
        s1 = cum[i + 1];
      const y0 = (COLLAR * r) / nR,
        y1 = (COLLAR * (r + 1)) / nR,
        mid = (s0 + s1) / 2;
      const q = (s, w) => mid + (s - mid) * w;
      const A = [q(s0, w0), y0],
        B = [q(s1, w0), y0],
        CC = [q(s0, w1), y1],
        D = [q(s1, w1), y1];
      tris.push([a, b, d], [a, d, c]);
      rest.push([A, B, D], [A, D, CC]);
      part.push(3, 3);
      uv.push(
        [
          [s0, y0],
          [s1, y0],
          [s1, y1],
        ],
        [
          [s0, y0],
          [s1, y1],
          [s0, y1],
        ],
      );
    }

  const n = vx.length,
    pos = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[3 * i] = vx[i];
    pos[3 * i + 1] = vy[i];
    pos[3 * i + 2] = vz[i];
  }
  return {
    cut: C,
    n,
    pos,
    tris,
    rest,
    part,
    uv,
    S,
    U,
    collar: COLLAR,
    neckLoop: cum[cum.length - 1],
    shoulder: { '-1': seam['sh-1'].map((p) => p[0]), 1: seam.sh1.map((p) => p[0]) },
  };
}
