// The ready-made cloth, packed small with nothing lost. Each point is guessed from its neighbours on the shirt
// and only the miss is stored, with short codes for the misses that come up most. Whole numbers throughout, so every browser reads the same.
const TOP = 0x1000000,
  HALF = 0x8000;
class Bits {
  // how likely a 0 is in each situation, learned on the way: one quick guess and one slow one
  constructor(n) {
    this.a = new Uint16Array(n).fill(HALF);
    this.b = new Uint16Array(n).fill(HALF);
  }
}
export class Out {
  constructor() {
    this.o = [];
    this.low = 0;
    this.range = 0xffffffff;
    this.cache = 0;
    this.more = 0;
    this.first = true;
  }
  shift() {
    if (this.low < 0xff000000 || this.low > 0xffffffff) {
      const carry = this.low > 0xffffffff ? 1 : 0;
      if (!this.first) this.o.push((this.cache + carry) & 255);
      this.first = false;
      for (; this.more; this.more--) this.o.push((255 + carry) & 255);
      this.cache = Math.floor(this.low / TOP) & 255;
    } else this.more++;
    this.low = (this.low % TOP) * 256;
  }
  bit(m, i, v) {
    const a = m.a[i],
      b = m.b[i],
      cut = (this.range >>> 16) * ((a + b) >>> 1);
    if (v) {
      this.low += cut;
      this.range -= cut;
      m.a[i] = a - (a >> 4);
      m.b[i] = b - (b >> 7);
    } else {
      this.range = cut;
      m.a[i] = a + ((65536 - a) >> 4);
      m.b[i] = b + ((65536 - b) >> 7);
    }
    while (this.range < TOP) {
      this.range = this.range * 256;
      this.shift();
    }
  }
  even(v) {
    this.range = (this.range / 2) >>> 0;
    if (v) this.low += this.range;
    while (this.range < TOP) {
      this.range *= 256;
      this.shift();
    }
  }
  end() {
    for (let i = 0; i < 5; i++) this.shift();
    return Uint8Array.from(this.o);
  }
}
export class In {
  constructor(b, p) {
    this.b = b;
    this.p = p;
    this.range = 0xffffffff;
    this.code = 0;
    for (let i = 0; i < 4; i++) this.code = this.code * 256 + (b[this.p++] || 0);
  }
  bit(m, i) {
    const a = m.a[i],
      b = m.b[i],
      cut = (this.range >>> 16) * ((a + b) >>> 1);
    let v;
    if (this.code >= cut) {
      this.code -= cut;
      this.range -= cut;
      m.a[i] = a - (a >> 4);
      m.b[i] = b - (b >> 7);
      v = 1;
    } else {
      this.range = cut;
      m.a[i] = a + ((65536 - a) >> 4);
      m.b[i] = b + ((65536 - b) >> 7);
      v = 0;
    }
    while (this.range < TOP) {
      this.range *= 256;
      this.code = this.code * 256 + (this.b[this.p++] || 0);
    }
    return v;
  }
  even() {
    this.range = (this.range / 2) >>> 0;
    let v = 0;
    if (this.code >= this.range) {
      this.code -= this.range;
      v = 1;
    }
    while (this.range < TOP) {
      this.range *= 256;
      this.code = this.code * 256 + (this.b[this.p++] || 0);
    }
    return v;
  }
}
// one whole number, in a situation 0 to 47 that says how big the misses near it were
const RUN = 18,
  WIDE = RUN + 4,
  SITS = 48,
  table = () => new Bits(SITS * WIDE);
const sit = (q) => {
  const L = 32 - Math.clz32(q);
  return L < 2 ? L : Math.min(SITS - 1, 2 * L - 2 + ((q >>> (L - 2)) & 1));
}; // q: eight times the usual miss
const low = (c) => Math.max(0, (c >> 1) - 5);
function write(o, m, c, v) {
  const at = c * WIDE,
    k = low(c);
  if (!v) {
    o.bit(m, at, 0);
    return;
  }
  o.bit(m, at, 1);
  o.even(v < 0 ? 1 : 0);
  let u = Math.abs(v) - 1,
    h = u >>> k,
    i = 0;
  for (; i < RUN - 2 && i < h; i++) o.bit(m, at + 1 + i, 1);
  if (i < RUN - 2) o.bit(m, at + 1 + i, 0);
  else {
    let r = h - i + 1,
      n = 31 - Math.clz32(r);
    for (let j = 0; j < n; j++) o.even(1);
    o.even(0);
    for (let j = n - 1; j >= 0; j--) o.even((r >>> j) & 1);
  }
  for (let j = k - 1; j >= 0; j--)
    if (j === k - 1) o.bit(m, at + RUN, (u >>> j) & 1);
    else o.even((u >>> j) & 1);
}
function read(o, m, c) {
  const at = c * WIDE,
    k = low(c);
  if (!o.bit(m, at)) return 0;
  const s = o.even();
  let h = 0;
  while (h < RUN - 2 && o.bit(m, at + 1 + h)) h++;
  if (h === RUN - 2) {
    let n = 0;
    while (o.even()) n++;
    let r = 1;
    for (let j = 0; j < n; j++) r = r * 2 + o.even();
    h += r - 1;
  }
  let u = h;
  for (let j = k - 1; j >= 0; j--) u = u * 2 + (j === k - 1 ? o.bit(m, at + RUN) : o.even());
  return s ? -u - 1 : u + 1;
}
// who sits next to whom, from the triangles of the shirt
export function links(tris, n) {
  const near = Array.from({ length: n }, () => new Set()),
    over = Array.from({ length: n }, () => []),
    edge = new Map();
  for (let t = 0; t < tris.length; t += 3) {
    const q = [tris[t], tris[t + 1], tris[t + 2]];
    for (let e = 0; e < 3; e++) {
      const a = q[e],
        b = q[(e + 1) % 3],
        c = q[(e + 2) % 3],
        lo = Math.min(a, b),
        hi = Math.max(a, b),
        k = lo * 65536 + hi;
      near[hi].add(lo);
      const other = edge.get(k);
      if (other === undefined) edge.set(k, c);
      else if (other >= 0) {
        const top = Math.max(c, other),
          bot = Math.min(c, other);
        if (hi < top) over[top].push(a, b, bot);
        edge.set(k, -1);
      }
    }
  }
  const flat = (l) => {
    const at = new Uint32Array(n + 1),
      v = [];
    l.forEach((q, i) => {
      v.push(...q);
      at[i + 1] = v.length;
    });
    return { at, v: Uint16Array.from(v) };
  };
  return { n, near: flat(near), over: flat(over) };
}
// goes through every row in the same order when writing and when reading. deal(guess, situation, place) gives back the miss.
function walk({ n, near, over }, rows, each) {
  const miss = new Int32Array(n * 3),
    nv = near.v,
    na = near.at,
    ov = over.v,
    oa = over.at;
  for (const q of rows)
    for (let c = 0; c < 3; c++)
      for (let i = 0, k = c; i < n; i++, k += 3) {
        let g = 0,
          a = oa[i],
          z = oa[i + 1],
          m = 0;
        const s = na[i],
          e = na[i + 1];
        if (z > a) {
          const w = (z - a) / 3;
          for (; a < z; a += 3) g += q[ov[a] * 3 + c] + q[ov[a + 1] * 3 + c] - q[ov[a + 2] * 3 + c];
          g = Math.round(g / w);
        } else if (e > s) {
          for (let j = s; j < e; j++) g += q[nv[j] * 3 + c];
          g = Math.round(g / (e - s));
        } else if (i) g = q[k - 3];
        if (e > s) {
          for (let j = s; j < e; j++) {
            const v = miss[nv[j] * 3 + c];
            m += v < 0 ? -v : v;
          }
          m = Math.floor((8 * m) / (e - s));
        } else m = 64;
        if (c) {
          m += 8 * Math.abs(miss[k - c]);
          if (c > 1) m = Math.floor((m + 8 * Math.abs(miss[k - 1])) / 3);
          else m >>= 1;
        }
        miss[k] = each(q, k, g, c * SITS + sit(m));
      }
}
const spread = () => [table(), table(), table()];
export function tighten({ n, N, K, T0, rows, amount }, net) {
  const o = new Out(),
    t = spread(),
    u = table();
  walk(net, rows, (q, k, g, c) => {
    const v = q[k] - g;
    write(o, t[(c / SITS) | 0], c % SITS, v);
    return v;
  });
  for (const a of amount) {
    let m = 512;
    for (let i = 0; i <= N; i++) {
      const g = i > 1 ? 2 * a[i - 1] - a[i - 2] : i ? a[0] : 0,
        v = a[i] - g;
      write(o, u, sit(m), v);
      m = Math.floor((m + 8 * Math.abs(v)) / 2);
    }
  }
  const body = o.end(),
    h = new DataView(new ArrayBuffer(20));
  h.setUint32(0, n);
  h.setUint32(4, N);
  h.setUint32(8, K);
  h.setFloat64(12, T0);
  const b = new Uint8Array(20 + body.length);
  b.set(new Uint8Array(h.buffer));
  b.set(body, 20);
  return b;
}
export function loosen(b, net) {
  const h = new DataView(b.buffer, b.byteOffset, 20),
    n = h.getUint32(0),
    N = h.getUint32(4),
    K = h.getUint32(8),
    T0 = h.getFloat64(12);
  if (n !== net.n) throw new Error('another shirt');
  const o = new In(b, 20),
    t = spread(),
    u = table(),
    rows = Array.from({ length: K + 1 }, () => new Int32Array(n * 3));
  walk(net, rows, (q, k, g, c) => {
    const v = read(o, t[(c / SITS) | 0], c % SITS);
    q[k] = g + v;
    return v;
  });
  const amount = Array.from({ length: K }, () => {
    const a = new Int32Array(N + 1);
    let m = 512;
    for (let i = 0; i <= N; i++) {
      const g = i > 1 ? 2 * a[i - 1] - a[i - 2] : i ? a[0] : 0,
        v = read(o, u, sit(m));
      a[i] = g + v;
      m = Math.floor((m + 8 * Math.abs(v)) / 2);
    }
    return a;
  });
  return { n, N, K, T0, rows, amount };
}
