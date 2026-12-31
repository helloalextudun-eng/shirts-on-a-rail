// The words behind the shirts: finds the font, then sets the words on a sheet the size of the picture. Only the shape is kept; colour and opacity are added when the picture is drawn.
export const FONTS = [
  'Anton',
  'Archivo Black',
  'Bebas Neue',
  'Caveat',
  'Cinzel',
  'Cormorant Garamond',
  'DM Serif Display',
  'Inter',
  'Instrument Serif',
  'Playfair Display',
  'Pirata One',
  'Schibsted Grotesk',
  'Space Grotesk',
  'Syne',
  'UnifrakturMaguntia',
];
const loaded = new Map();
const sheet = (href) =>
  new Promise((ok, no) => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = href;
    l.onload = () => ok(true);
    l.onerror = () => {
      l.remove();
      no(new Error('no font'));
    };
    document.head.append(l);
  });
// any family on Google Fonts, by its name. Not every family has every weight, so ask for less each time.
export function googleFont(name) {
  const key = name.trim();
  if (!key) return Promise.resolve(false);
  if (loaded.has(key)) return loaded.get(key);
  const url = (q) => `https://fonts.googleapis.com/css2?family=${encodeURIComponent(key).replace(/%20/g, '+')}${q}&display=swap`;
  const p = (async () => {
    for (const q of [':wght@400;700;900', ':wght@400;700', ''])
      try {
        await sheet(url(q));
        return true;
      } catch {
        /* try with fewer weights */
      }
    loaded.delete(key);
    return false;
  })();
  loaded.set(key, p);
  return p;
}
export async function ownFont(id, blob) {
  const name = 'own-' + id;
  if (loaded.has(name)) return loaded.get(name);
  const p = (async () => {
    try {
      const f = new FontFace(name, await blob.arrayBuffer());
      await f.load();
      document.fonts.add(f);
      return true;
    } catch {
      loaded.delete(name);
      return false;
    }
  })();
  loaded.set(name, p);
  return p;
}
export async function fontFor(T, blob) {
  if (T.own) return blob ? ownFont(T.own, blob) : false;
  const ok = await googleFont(T.font);
  if (ok)
    try {
      await document.fonts.load(`${T.weight} 100px "${T.font}"`, T.words || 'A');
    } catch {
      /* drawn with what there is */
    }
  return ok;
}

// T: { words, font, own, weight, size (width of the longest line, % of the picture), y (% down), gap (% of a letter's height), where: 'once' | 'rails' | 'all' }
export function setWords(c, W, H, T, rails) {
  c.width = W;
  c.height = H;
  const x = c.getContext('2d'),
    lines = T.words
      .split('\n')
      .map((s) => s.trimEnd())
      .filter(Boolean);
  x.clearRect(0, 0, W, H);
  if (!lines.length) return;
  const face = `"${T.own ? 'own-' + T.own : T.font}", sans-serif`,
    native = 'letterSpacing' in x,
    wide = (s, px) => {
      x.font = `${T.weight} ${px}px ${face}`;
      if (native) x.letterSpacing = (px * T.gap) / 100 + 'px';
      return x.measureText(s).width + (native ? 0 : (s.length * px * T.gap) / 100) - (px * T.gap) / 100;
    };
  const px = Math.min(H * 1.5, (100 * W * T.size) / 100 / Math.max(1, ...lines.map((s) => wide(s, 100))));
  x.fillStyle = '#fff';
  x.textAlign = 'left';
  x.textBaseline = 'alphabetic';
  const m = (wide('H', px), x.measureText('HAMO')),
    up = m.actualBoundingBoxAscent || px * 0.72,
    step = Math.max(up * 1.14, px * 0.86);
  const put = (s, left, base) => {
    if (native || !T.gap) {
      x.fillText(s, left, base);
      return;
    }
    for (const ch of s) {
      x.fillText(ch, left, base);
      left += x.measureText(ch).width + (px * T.gap) / 100;
    }
  };
  const block = (mid) => lines.forEach((s, i) => put(s, (W - wide(s, px)) / 2, mid + up / 2 + (i - (lines.length - 1) / 2) * step));
  if (T.where === 'rails') {
    for (const r of rails) block(r + (H * (T.y - 50)) / 200);
    return;
  }
  if (T.where === 'once') {
    block((H * T.y) / 100);
    return;
  }
  const all = lines.join(' ') + ' ',
    w = wide(all, px) + px * (0.1 + T.gap / 100),
    n = Math.ceil(H / step / 2) + 1;
  for (let r = -n; r <= n; r++) {
    const base = (H * T.y) / 100 + up / 2 + r * step;
    let left = -w * (((r % 2) + 2) % 2 ? 0.5 : 0) - w * 2 + ((W / 2) % w);
    for (; left < W; left += w) put(all, left, base);
  }
}
