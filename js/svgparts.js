import { findShirts, pieces, depth, shade, shrink } from './dieline.js';
// An SVG die line keeps its parts separate, so the drawing (outlines, seams, stitches, folds, the inside of the neck) can be left out exactly.
// Parts are grouped by how they are painted. Each group gets a part to play: 'print', 'cloth' (the shirt's own fill) or 'line' (the drawing).
const LEAF = /^(path|rect|circle|ellipse|line|polyline|polygon|text|image|use|foreignObject)$/,
  SKIP = /^(defs|clipPath|mask|pattern|symbol|marker|linearGradient|radialGradient|filter|style|title|desc|metadata)$/;
const num = (v) => {
  const n = parseFloat(v);
  return isFinite(n) ? n : 0;
};

export function readSvg(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'),
    root = doc.documentElement;
  if (!root || root.localName !== 'svg') throw new Error('not an SVG');
  let vb = (root.getAttribute('viewBox') || '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (vb.length !== 4 || vb.some((v) => !isFinite(v))) {
    vb = [0, 0, num(root.getAttribute('width')) || 1000, num(root.getAttribute('height')) || 1000];
    root.setAttribute('viewBox', vb.join(' '));
  }
  const rules = [];
  for (const s of root.getElementsByTagName('style'))
    for (const m of (s.textContent || '').matchAll(/([^{}]+)\{([^}]*)\}/g))
      for (const sel of m[1].split(',')) {
        const c = sel.trim().match(/^(?:\w+)?\.([\w-]+)$/);
        if (c) rules.push([c[1], m[2]]);
      }
  const inText = (t, p) => {
    const m = t && t.match(new RegExp('(?:^|[;\\s])' + p + '\\s*:\\s*([^;]+)'));
    return m ? m[1].replace(/!important/, '').trim() : null;
  };
  const get = (el, p, base) => {
    for (let e = el; e && e.getAttribute; e = e.parentNode) {
      let v = inText(e.getAttribute('style'), p);
      if (v == null) {
        const cls = (e.getAttribute('class') || '').split(/\s+/);
        for (const [c, body] of rules) if (cls.includes(c)) v = inText(body, p) ?? v;
      }
      if (v == null) v = e.getAttribute(p);
      if (v != null && v !== '' && v !== 'inherit') return v.trim();
      if (e === root) break;
    }
    return base;
  };
  const leaves = [],
    walk = (e) => {
      for (const c of [...e.childNodes]) {
        if (c.nodeType !== 1 || SKIP.test(c.localName)) continue;
        if (LEAF.test(c.localName)) leaves.push(c);
        else walk(c);
      }
    };
  walk(root);
  // a panel behind everything is the page, whatever its colour
  const pageLike = (e) => e.localName === 'rect' && num(e.getAttribute('width')) > vb[2] * 0.94 && num(e.getAttribute('height')) > vb[3] * 0.94;
  const groups = new Map();
  leaves.forEach((e, i) => {
    e.setAttribute('data-n', i);
    let key,
      fill = 'none',
      stroke = 'none';
    if (e.localName === 'image') key = 'picture';
    else if (pageLike(e)) key = 'page';
    else {
      fill = get(e, 'fill', 'black').toLowerCase();
      stroke = get(e, 'stroke', 'none').toLowerCase();
      if (num(get(e, 'stroke-width', '1')) === 0) stroke = 'none';
      key = /url\(/.test(fill) ? 'picture' : `${fill}/${stroke}`;
      if (fill === 'none' && stroke === 'none') return;
    }
    if (!groups.has(key)) groups.set(key, { key, fill, stroke, ids: [], role: key === 'page' ? 'page' : null });
    groups.get(key).ids.push(i);
  });
  return { root, vb, groups: [...groups.values()].sort((a, b) => b.ids.length - a.ids.length) };
}
// the SVG again, with only some groups in it. bare: groups whose outline is taken off
export function svgWith(S, keep, w, bare = []) {
  const c = S.root.cloneNode(true),
    ids = new Set(keep.flatMap((g) => g.ids)),
    naked = new Set(bare.flatMap((g) => g.ids));
  c.setAttribute('width', w);
  c.setAttribute('height', Math.round((w * S.vb[3]) / S.vb[2]));
  c.setAttribute('preserveAspectRatio', 'none'); // or a rounded height leaves a see-through line at the edge, and the page is taken for the shirt
  const all = [];
  const walk = (e) => {
    for (const q of e.childNodes)
      if (q.nodeType === 1) {
        if (q.hasAttribute('data-n')) all.push(q);
        walk(q);
      }
  };
  walk(c);
  for (const e of all) {
    const n = +e.getAttribute('data-n');
    if (!ids.has(n)) e.parentNode.removeChild(e);
    else {
      if (naked.has(n)) {
        e.setAttribute('stroke', 'none');
        const st = e.getAttribute('style');
        e.setAttribute('style', (st ? st + ';' : '') + 'stroke:none');
      }
    }
  }
  return new XMLSerializer().serializeToString(c);
}
// draw(svgText, w, h) gives { data, width, height }. Returns where the shirts are, plus every group with the part it seems to play.
export async function sortSvg(S, draw, w = 1100) {
  const h = Math.round((w * S.vb[3]) / S.vb[2]),
    whole = await draw(svgWith(S, S.groups, w), w, h),
    found = findShirts(whole);
  if (!found) return null;
  const { map, W, H, k } = found.outside,
    base = found.base,
    list = S.groups.filter((g) => g.key !== 'page').slice(0, 40);
  for (const g of list) {
    const im = shrink(await draw(svgWith(S, [g], w), w, h), W),
      d = im.data,
      on = new Uint8Array(W * H);
    let n = 0,
      out = 0,
      beside = 0,
      neck = 0;
    const col = [0, 0, 0];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x,
          a = d[i * 4 + 3];
        if (a < 60) continue;
        on[i] = 1;
        n++;
        if (map[i]) out++;
        for (let c = 0; c < 3; c++) col[c] += d[i * 4 + c];
        const X = x * k,
          Y = y * k,
          f = found.shirts.reduce((p, q) => (Math.abs(q.cx - X) < Math.abs(p.cx - X) ? q : p));
        if (!map[i] && Math.abs(X - f.cx) > f.half * 1.03) beside++;
        if (Math.abs(X - f.cx) < f.half * 0.55 && Y < f.top + (f.hem - f.top) * 0.17) neck++;
      }
    if (!n) {
      g.role = 'none';
      continue;
    }
    g.col = col.map((v) => v / n);
    const size = (2 * found.shirts[0].half) / k,
      dp = depth(on, W, H),
      P = pieces(on, W, H);
    let deep = 0,
      thick = 0;
    for (let i = 0; i < W * H; i++)
      if (on[i]) {
        deep = Math.max(deep, dp[i]);
        if (dp[i] > size * 0.0085 + 1) thick++;
      }
    let long = 0;
    for (const p of P.list)
      if (p) {
        const diag = Math.hypot(p.x1 - p.x0, p.y1 - p.y0);
        if (diag > size * 0.06 && p.n / diag < size * 0.022 + 1.5) long += p.n;
      }
    const [q, r] = shade(g.col, base),
      near = Math.max(...g.col.map((v, c) => Math.abs(v - base[c]))),
      slim = thick < n * 0.05;
    g.about = { n, out: out / n, beside: beside / n, neck: neck / n, slim, long: long / n, near };
    if (out > n * 0.7) g.role = 'page';
    else if (g.fill !== 'none' && g.key !== 'picture' && near < 9) g.role = 'cloth';
    else if (g.fill === 'none') g.role = beside > n * 0.03 || neck > n * 0.3 ? 'line' : 'maybe';
    else if (neck > n * 0.6 && g.key !== 'picture') g.role = 'line';
    else if (slim && r < 24 && Math.abs(q - 1) > 0.015 && (beside > n * 0.04 || (long > n * 0.6 && near < 80))) g.role = 'line';
    else if (g.stroke !== 'none' && beside > n * 0.2) g.role = 'line';
    else g.role = 'print';
  }
  const inks = new Set(list.filter((g) => g.role === 'line').map((g) => g.stroke));
  for (const g of list) if (g.role === 'maybe') g.role = inks.has(g.stroke) ? 'line' : 'print';
  for (const g of S.groups) if (!g.role) g.role = 'print';
  return { found, list: list.filter((g) => g.role !== 'none') };
}
// the picture the prints are lifted from: the shirt's own fill and the prints, nothing else
export const printSvg = (S, w) => {
  const cloth = S.groups.filter((g) => g.role === 'cloth');
  return svgWith(
    S,
    S.groups.filter((g) => g.role === 'cloth' || g.role === 'print'),
    w,
    cloth,
  );
};
// the same shirts in a picture of another size
export const scaleFound = (found, k) => ({
  ...found,
  outside: { ...found.outside, k: found.outside.k * k },
  shirts: found.shirts.map((f) => ({ ...f, cx: f.cx * k, top: f.top * k, hem: f.hem * k, half: f.half * k, reach: f.reach * k })),
});
