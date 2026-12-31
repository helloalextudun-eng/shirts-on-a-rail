// Cloth solver: small-step XPBD. SI units. One shirt on one hanger.

export const HANGER = { half: 0.215, drop: 0.075, r: 0.0085, hook: 0.085 }; // arm reach, how far the ends sit below the top, thickness, hook height
// top line of a hanger arm at distance x from the middle (hanger space, 0 = top of the wood)
export function hangerY(x) {
  const t = Math.min(1, Math.abs(x) / HANGER.half);
  return -HANGER.drop * (0.8 * t + 0.2 * t * t) - 0.004 * (1 - Math.cos(Math.min(1, t * 6) * Math.PI)) * 0.5;
}

export class Cloth {
  constructor(shirt, opt = {}) {
    const o = (this.opt = Object.assign(
      {
        density: 0.24,
        stretch: 900,
        bend: 1.0e-5,
        seamBend: 1.4e-5,
        hemBend: 2.8e-5,
        drag: 1.1,
        damp: 0.9,
        thick: 0.0078,
        sub: 14,
        friction: 0.55,
        facing: 0.08,
      },
      opt,
    ));
    const n = (this.n = shirt.n);
    this.shirt = shirt;
    this.x = Float64Array.from(shirt.pos);
    this.p = new Float64Array(n * 3);
    this.v = new Float64Array(n * 3);
    this.w = new Float64Array(n);
    const m = new Float64Array(n),
      T = shirt.tris,
      R = shirt.rest,
      nt = T.length;
    this.tri = new Uint32Array(nt * 3);
    this.area = new Float64Array(nt);
    const E = new Map();
    for (let t = 0; t < nt; t++) {
      const [a, b, c] = T[t],
        [A, B, C] = R[t];
      const ar = Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) / 2;
      this.area[t] = ar;
      this.tri.set([a, b, c], t * 3);
      const kind = shirt.part[t],
        heavy = kind === 3 ? 2.2 : 1;
      for (const i of [a, b, c]) m[i] += (o.density * heavy * ar) / 3;
      for (let e = 0; e < 3; e++) {
        const i = T[t][e],
          j = T[t][(e + 1) % 3],
          k = T[t][(e + 2) % 3];
        const P = R[t][e],
          Q = R[t][(e + 1) % 3],
          O = R[t][(e + 2) % 3];
        const key = i < j ? i * 65536 + j : j * 65536 + i;
        const l = Math.hypot(P[0] - Q[0], P[1] - Q[1]);
        const cot = (V, W1, W2) => {
          const ax = W1[0] - V[0],
            ay = W1[1] - V[1],
            bx = W2[0] - V[0],
            by = W2[1] - V[1];
          return (ax * bx + ay * by) / Math.max(1e-9, Math.abs(ax * by - ay * bx));
        };
        const rec = { i, j, k, l, ar, kind, ci: cot(P, Q, O), cj: cot(Q, P, O), v: Math.min(R[t][0][1], R[t][1][1], R[t][2][1]) };
        E.has(key) ? E.get(key).push(rec) : E.set(key, [rec]);
      }
    }
    // hems are a doubled strip: heavier and stiffer
    const L = shirt.cut.length,
      hemBand = 0.024;
    this.mass = m;
    const es = [],
      bs = [];
    for (const r of E.values()) {
      const a = r[0],
        l = r.reduce((s, q) => s + q.l, 0) / r.length,
        ar = r.reduce((s, q) => s + q.ar, 0);
      const nearHem = (a.kind < 2 && a.v < -L + hemBand) || (a.kind === 2 && Math.max(shirt.cut.sleeveTop - 1, a.v) > 1);
      const Y = o.stretch * (a.kind === 3 ? 1.4 : nearHem ? 1.6 : 1);
      es.push([a.i, a.j, l, (l * l) / (Y * ar)]);
      if (r.length === 2) {
        const b = r[1];
        // hinge flattened out: coefficients of the discrete curvature across the shared edge
        const bi = b.i === a.i ? b.ci : b.cj,
          bj = b.i === a.i ? b.cj : b.ci;
        const ki = a.cj + bj,
          kj = a.ci + bi,
          k1 = -(a.ci + a.cj),
          k2 = -(b.ci + b.cj);
        const seam = a.kind !== b.kind;
        const B = a.kind === 3 || b.kind === 3 ? 6e-5 : nearHem ? o.hemBend : seam ? o.seamBend : o.bend;
        bs.push([a.i, a.j, a.k, b.k, ki, kj, k1, k2, ar / (3 * B)]);
      }
    }
    // solve from the top of the shirt down, so the weight is passed on quickly
    const Y0 = shirt.pos;
    es.sort((p, q) => Y0[q[0] * 3 + 1] - Y0[p[0] * 3 + 1]);
    bs.sort((p, q) => Y0[q[0] * 3 + 1] - Y0[p[0] * 3 + 1]);
    this.ne = es.length;
    this.ei = new Uint32Array(es.length * 2);
    this.el = new Float64Array(es.length);
    this.ea = new Float64Array(es.length);
    es.forEach((e, i) => {
      this.ei[2 * i] = e[0];
      this.ei[2 * i + 1] = e[1];
      this.el[i] = e[2];
      this.ea[i] = e[3];
    });
    this.nb = bs.length;
    this.bi = new Uint32Array(bs.length * 4);
    this.bk = new Float64Array(bs.length * 4);
    this.ba = new Float64Array(bs.length);
    bs.forEach((b, i) => {
      for (let q = 0; q < 4; q++) {
        this.bi[4 * i + q] = b[q];
        this.bk[4 * i + q] = b[4 + q];
      }
      this.ba[i] = b[8];
    });
    for (let i = 0; i < n; i++) this.w[i] = 1 / m[i];
    // resting neighbours never push each other apart further than they were cut
    this.near = Array.from({ length: n }, () => new Set());
    for (const e of es) {
      this.near[e[0]].add(e[1]);
      this.near[e[1]].add(e[0]);
    }
    this.pairs = new Uint32Array(400000);
    this.np = 0;
    // which panel a point belongs to (1 front, 2 back), left at 0 near the seams where the two meet
    this.side = new Uint8Array(n);
    const lim = shirt.cut.half - 0.022;
    for (let t = 0; t < nt; t++)
      if (shirt.part[t] < 2)
        T[t].forEach((i, k) => {
          const [px, py] = R[t][k];
          if (Math.abs(px) < lim && py < -0.13) this.side[i] = shirt.part[t] + 1;
        });
    this.out = new Float64Array(n * 3);
    this.pins = [];
    this.wind = [0, 0, 0];
  }

  // outward direction of the cloth at every point
  outward() {
    const { x, tri, out } = this;
    out.fill(0);
    for (let t = 0; t < tri.length; t += 3) {
      const a = tri[t] * 3,
        b = tri[t + 1] * 3,
        c = tri[t + 2] * 3,
        ux = x[b] - x[a],
        uy = x[b + 1] - x[a + 1],
        uz = x[b + 2] - x[a + 2],
        vx = x[c] - x[a],
        vy = x[c + 1] - x[a + 1],
        vz = x[c + 2] - x[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (const i of [a, b, c]) {
        out[i] += nx;
        out[i + 1] += ny;
        out[i + 2] += nz;
      }
    }
    for (let i = 0; i < out.length; i += 3) {
      const l = 1 / (Math.sqrt(out[i] ** 2 + out[i + 1] ** 2 + out[i + 2] ** 2) || 1);
      out[i] *= l;
      out[i + 1] *= l;
      out[i + 2] *= l;
    }
  }

  findPairs(reach) {
    const { n, x } = this,
      d = this.opt.thick + reach,
      H = 32768,
      mask = H - 1;
    const head = this.head || (this.head = new Int32Array(H)),
      next = this.next || (this.next = new Int32Array(n));
    head.fill(-1);
    let c = 0;
    const P = this.pairs,
      d2 = d * d;
    const hash = (a, b, e) => ((a * 73856093) ^ (b * 19349663) ^ (e * 83492791)) & mask;
    for (let i = 0; i < n; i++) {
      const X = x[3 * i],
        Y = x[3 * i + 1],
        Z = x[3 * i + 2],
        cx = Math.floor(X / d),
        cy = Math.floor(Y / d),
        cz = Math.floor(Z / d);
      for (let a = -1; a < 2; a++)
        for (let b = -1; b < 2; b++)
          for (let e = -1; e < 2; e++) {
            for (let j = head[hash(cx + a, cy + b, cz + e)]; j >= 0; j = next[j]) {
              const dx = X - x[3 * j],
                dy = Y - x[3 * j + 1],
                dz = Z - x[3 * j + 2];
              if (dx * dx + dy * dy + dz * dz < d2 && !this.near[i].has(j) && c < P.length - 2) {
                // hash cells can collide: skip a pair that is already the last one stored
                if (c && P[c - 2] === i && P[c - 1] === j) continue;
                P[c++] = i;
                P[c++] = j;
              }
            }
          }
      const h = hash(cx, cy, cz);
      next[i] = head[h];
      head[h] = i;
    }
    this.np = c / 2;
  }

  // pose(t) gives the hanger: {x,y,z, yaw, roll} of the hook on the rail
  frame(dt, pose, t0) {
    const S = this.opt.sub,
      h = dt / S;
    let vm = 0;
    for (let i = 0; i < this.n * 3; i++) {
      const q = this.v[i] - (i % 3 === 0 ? this.v[0] : 0);
      if (q * q > vm) vm = q * q;
    }
    this.outward();
    this.findPairs(Math.min(0.006, 0.002 + Math.sqrt(vm) * dt * 0.7));
    for (let s = 0; s < S; s++) this.step(h, pose(t0 + (s + 1) * h), pose(t0 + s * h));
  }

  step(h, P1, P0) {
    const { n, x, p, v, w, tri, area, opt } = this,
      g = -9.81 * h,
      ih2 = 1 / (h * h);
    // calm: carries part of the start-stop push for the cloth, so that it trails by as much as we like and no more
    const vh = (P1.x - P0.x) / h,
      push = this.vh === undefined ? 0 : (vh - this.vh) * (1 - (opt.trail ?? 1));
    this.vh = vh;
    // air: pushes against the face of each triangle
    const ka = (0.5 * 1.2 * opt.drag * h) / 3,
      W = this.wind;
    for (let t = 0; t < area.length; t++) {
      const a = tri[3 * t] * 3,
        b = tri[3 * t + 1] * 3,
        c = tri[3 * t + 2] * 3;
      const ux = x[b] - x[a],
        uy = x[b + 1] - x[a + 1],
        uz = x[b + 2] - x[a + 2],
        qx = x[c] - x[a],
        qy = x[c + 1] - x[a + 1],
        qz = x[c + 2] - x[a + 2];
      let nx = uy * qz - uz * qy,
        ny = uz * qx - ux * qz,
        nz = ux * qy - uy * qx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      const rx = (v[a] + v[b] + v[c]) / 3 - W[0],
        ry = (v[a + 1] + v[b + 1] + v[c + 1]) / 3 - W[1],
        rz = (v[a + 2] + v[b + 2] + v[c + 2]) / 3 - W[2];
      const vn = rx * nx + ry * ny + rz * nz,
        f = -ka * l * 0.5 * vn * (Math.abs(vn) + 0.35);
      for (const i of [a, b, c]) {
        const q = f * w[i / 3];
        v[i] += q * nx;
        v[i + 1] += q * ny;
        v[i + 2] += q * nz;
      }
    }
    const dm = Math.exp(-opt.damp * h);
    for (let i = 0; i < n; i++) {
      const k = 3 * i;
      v[k] = vh + (v[k] - vh) * dm + push;
      v[k + 1] = v[k + 1] * dm + g;
      v[k + 2] *= dm;
      p[k] = x[k] + v[k] * h;
      p[k + 1] = x[k + 1] + v[k + 1] * h;
      p[k + 2] = x[k + 2] + v[k + 2] * h;
    }
    // stretch
    const { ei, el, ea, ne } = this;
    for (let e = 0; e < ne; e++) {
      const i = ei[2 * e],
        j = ei[2 * e + 1],
        a = 3 * i,
        b = 3 * j;
      const dx = p[a] - p[b],
        dy = p[a + 1] - p[b + 1],
        dz = p[a + 2] - p[b + 2],
        l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
      let C = l - el[e];
      const al = (C < 0 ? 5 : 1) * ea[e] * ih2; // knit gives way sooner when squeezed
      const s = -C / ((w[i] + w[j] + al) * l),
        si = s * w[i],
        sj = s * w[j];
      p[a] += dx * si;
      p[a + 1] += dy * si;
      p[a + 2] += dz * si;
      p[b] -= dx * sj;
      p[b + 1] -= dy * sj;
      p[b + 2] -= dz * sj;
    }
    // bending
    const { bi, bk, ba, nb } = this;
    for (let b = 0; b < nb; b++) {
      const o = 4 * b,
        i0 = bi[o],
        i1 = bi[o + 1],
        i2 = bi[o + 2],
        i3 = bi[o + 3],
        k0 = bk[o],
        k1 = bk[o + 1],
        k2 = bk[o + 2],
        k3 = bk[o + 3];
      const a = 3 * i0,
        c = 3 * i1,
        d = 3 * i2,
        e = 3 * i3;
      const X = k0 * p[a] + k1 * p[c] + k2 * p[d] + k3 * p[e],
        Y = k0 * p[a + 1] + k1 * p[c + 1] + k2 * p[d + 1] + k3 * p[e + 1],
        Z = k0 * p[a + 2] + k1 * p[c + 2] + k2 * p[d + 2] + k3 * p[e + 2];
      const s = -1 / (w[i0] * k0 * k0 + w[i1] * k1 * k1 + w[i2] * k2 * k2 + w[i3] * k3 * k3 + ba[b] * ih2);
      let q = s * w[i0] * k0;
      p[a] += q * X;
      p[a + 1] += q * Y;
      p[a + 2] += q * Z;
      q = s * w[i1] * k1;
      p[c] += q * X;
      p[c + 1] += q * Y;
      p[c + 2] += q * Z;
      q = s * w[i2] * k2;
      p[d] += q * X;
      p[d + 1] += q * Y;
      p[d + 2] += q * Z;
      q = s * w[i3] * k3;
      p[e] += q * X;
      p[e + 1] += q * Y;
      p[e + 2] += q * Z;
    }
    // cloth against cloth
    const th = opt.thick,
      th2 = th * th,
      P = this.pairs,
      fr = 0.12,
      { side, out } = this,
      near2 = opt.facing * opt.facing,
      cut = this.shirt.pos;
    for (let c = 0; c < this.np; c++) {
      const i = P[2 * c],
        j = P[2 * c + 1],
        a = 3 * i,
        b = 3 * j;
      const dx = p[a] - p[b],
        dy = p[a + 1] - p[b + 1],
        dz = p[a + 2] - p[b + 2],
        l2 = dx * dx + dy * dy + dz * dz;
      if (side[i] && side[j] && side[i] !== side[j]) {
        // front against back: the front must stay in front. If a point has slipped through, bring it back the way it came.
        // Only where the two lie opposite each other on the flat shirt: in a deep fold other parts meet the wrong way round, and pushing those would pull the whole shirt into a tangle.
        const nx = out[a] - out[b],
          ny = out[a + 1] - out[b + 1],
          nz = out[a + 2] - out[b + 2],
          nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (nl > 0.8) {
          const d = (dx * nx + dy * ny + dz * nz) / nl,
            flat = Math.sqrt(Math.max(0, l2 - d * d));
          if (d < 0 && flat < th && (cut[a] - cut[b]) ** 2 + (cut[a + 1] - cut[b + 1]) ** 2 < near2) {
            const q = Math.min(0.0012, 0.5 * (th - d)) / nl;
            p[a] += nx * q;
            p[a + 1] += ny * q;
            p[a + 2] += nz * q;
            p[b] -= nx * q;
            p[b + 1] -= ny * q;
            p[b + 2] -= nz * q;
            continue;
          }
        }
      }
      if (l2 >= th2 || l2 === 0) continue;
      const l = Math.sqrt(l2),
        s = (0.5 * (th - l)) / l;
      p[a] += dx * s;
      p[a + 1] += dy * s;
      p[a + 2] += dz * s;
      p[b] -= dx * s;
      p[b + 1] -= dy * s;
      p[b + 2] -= dz * s;
      const ex = p[a] - x[a] - (p[b] - x[b]),
        ey = p[a + 1] - x[a + 1] - (p[b + 1] - x[b + 1]),
        ez = p[a + 2] - x[a + 2] - (p[b + 2] - x[b + 2]);
      const f = fr * 0.5;
      p[a] -= ex * f;
      p[a + 1] -= ey * f;
      p[a + 2] -= ez * f;
      p[b] += ex * f;
      p[b + 1] += ey * f;
      p[b + 2] += ez * f;
    }
    // hanger
    this.hang(P1, P0, h);
    const ih = 1 / h;
    for (let k = 0; k < 3 * n; k++) {
      v[k] = (p[k] - x[k]) * ih;
      x[k] = p[k];
    }
  }

  hang(P1, P0) {
    const { n, p, x, opt } = this,
      R1 = frameOf(P1),
      R0 = frameOf(P0),
      H = HANGER,
      base = H.r + 0.0045,
      mu = opt.friction;
    const q = [0, 0, 0],
      o = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const k = 3 * i;
      toLocal(R1, p[k], p[k + 1], p[k + 2], q);
      if (Math.abs(q[0]) > H.half + 0.02 || q[1] < -H.drop - 0.05 || q[1] > 0.03 || Math.abs(q[2]) > 0.05) continue;
      // arm cross-section: a rounded bar, taller than it is thick, that leans forward a little at the ends
      const cx = Math.max(-H.half, Math.min(H.half, q[0])),
        top = hangerY(cx),
        tall = 0.03 - (0.012 * Math.abs(cx)) / H.half;
      const cy = Math.max(top - tall, Math.min(top - H.r, q[1])),
        dx = q[0] - cx,
        dy = q[1] - cy,
        dz = q[2];
      const d2 = dx * dx + dy * dy + dz * dz,
        end = Math.abs(cx) / H.half,
        reach = base + 0.007 * end * end * end;
      if (d2 >= reach * reach) continue;
      const d = Math.sqrt(d2) || 1e-6,
        s = (reach - d) / d;
      q[0] += dx * s;
      q[1] += dy * s;
      q[2] += dz * s;
      // grip: undo most of the slide along the wood
      toLocal(R0, x[k], x[k + 1], x[k + 2], o);
      const nx = dx / d,
        ny = dy / d,
        nz = dz / d;
      let tx = q[0] - o[0],
        ty = q[1] - o[1],
        tz = q[2] - o[2];
      const tn = tx * nx + ty * ny + tz * nz;
      tx -= tn * nx;
      ty -= tn * ny;
      tz -= tn * nz;
      const tl = Math.sqrt(tx * tx + ty * ty + tz * tz),
        lim = mu * (reach - d);
      const g = tl < lim * 3 ? 1 : lim / tl;
      q[0] -= tx * g;
      q[1] -= ty * g;
      q[2] -= tz * g;
      toWorld(R1, q[0], q[1], q[2], o);
      p[k] = o[0];
      p[k + 1] = o[1];
      p[k + 2] = o[2];
    }
    for (const [i, a, b, c, s] of this.pins) {
      toWorld(R1, a, b, c, o);
      const k = 3 * i;
      p[k] += (o[0] - p[k]) * s;
      p[k + 1] += (o[1] - p[k + 1]) * s;
      p[k + 2] += (o[2] - p[k + 2]) * s;
    }
  }

  // once the shirt has settled, hold the shoulder seam to the hanger so that it never creeps along the wood
  pinShoulders(P, k = 0.5) {
    const R = frameOf(P),
      q = [0, 0, 0];
    this.pins = [];
    for (const s of ['-1', '1'])
      for (const i of this.shirt.shoulder[s]) {
        toLocal(R, this.x[3 * i], this.x[3 * i + 1], this.x[3 * i + 2], q);
        if (Math.abs(q[0]) < HANGER.half + 0.004) this.pins.push([i, q[0], q[1], q[2], k]);
      }
  }
}

// hanger space: x along the arms, y up from the top of the wood, z forward. The hook sits on the rail above.
export function frameOf(P) {
  const cy = Math.cos(P.yaw || 0),
    sy = Math.sin(P.yaw || 0),
    cr = Math.cos(P.roll || 0),
    sr = Math.sin(P.roll || 0);
  // turn about the upright axis, then tip along the rail
  const a = [cy, 0, -sy],
    b = [0, 1, 0],
    c = [sy, 0, cy];
  const tip = (u) => [cr * u[0] - sr * u[1], sr * u[0] + cr * u[1], u[2]];
  const X = tip(a),
    Y = tip(b),
    Z = tip(c),
    H = HANGER.hook;
  return { X, Y, Z, o: [P.x - Y[0] * H, P.y - Y[1] * H, (P.z || 0) - Y[2] * H] };
}
export function toLocal(R, x, y, z, q) {
  x -= R.o[0];
  y -= R.o[1];
  z -= R.o[2];
  q[0] = x * R.X[0] + y * R.X[1] + z * R.X[2];
  q[1] = x * R.Y[0] + y * R.Y[1] + z * R.Y[2];
  q[2] = x * R.Z[0] + y * R.Z[1] + z * R.Z[2];
}
export function toWorld(R, a, b, c, o) {
  for (let i = 0; i < 3; i++) o[i] = R.o[i] + R.X[i] * a + R.Y[i] * b + R.Z[i] * c;
}
