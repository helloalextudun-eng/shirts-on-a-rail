import { readSvg, sortSvg, printSvg, scaleFound } from './svgparts.js';
import { ask } from './helper.js';
// Opens an SVG, PDF or picture of a die line and reads it into: { name, full, source, found, base, cut, svg, sides }.
const BIG = 3400,
  PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
export const isPicture = (f) => /^image\/(png|jpe?g|webp|gif|avif)$/.test(f.type) || /\.(png|jpe?g|webp|gif|avif)$/i.test(f.name || '');
export const isSvg = (f) => /svg/.test(f.type) || /\.svg$/i.test(f.name || ''),
  isPdf = (f) => /pdf/.test(f.type) || /\.pdf$/i.test(f.name || '');
const sheet = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
const pixels = (c) => {
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
  return { data: d.data, width: c.width, height: c.height };
};
const image = (src) =>
  new Promise((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => no(new Error('unreadable picture'));
    i.src = src;
  });
export async function drawSvg(text, w, h) {
  let i;
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  try {
    i = await image(url);
  } catch {
    i = await image('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text));
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  const c = sheet(w, h);
  c.getContext('2d').drawImage(i, 0, 0, w, h);
  return pixels(c);
}
const script = (src) =>
  new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = () => no(new Error('The PDF reader did not load.'));
    document.head.append(s);
  });
async function pdfPages(file) {
  if (!self.pdfjsLib) await script(PDFJS + 'pdf.min.js');
  const lib = self.pdfjsLib;
  lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise,
    out = [];
  for (let n = 1; n <= Math.min(doc.numPages, 24); n++) {
    const page = await doc.getPage(n),
      one = page.getViewport({ scale: 1 }),
      viewport = page.getViewport({ scale: BIG / Math.max(one.width, one.height * 0.8) }),
      used = new Map(),
      draw = async (drop) => {
        const c = sheet(Math.round(viewport.width), Math.round(viewport.height)),
          canvasContext = c.getContext('2d', { willReadFrequently: true });
        const pen = canvasContext.stroke.bind(canvasContext);
        canvasContext.stroke = (...a) => {
          const c = String(canvasContext.strokeStyle);
          if (!drop) used.set(c, (used.get(c) || 0) + 1);
          if (c !== drop) pen(...a);
        };
        await page.render({ canvasContext, viewport }).promise;
        return pixels(c);
      };
    const full = await draw(null),
      most = [...used].sort((a, b) => b[1] - a[1])[0];
    out.push({ full, source: most ? await draw(most[0]) : full }); // the second time without the pen the shirt was drawn with: outlines and seams are strokes of one colour in most die lines
  }
  return out;
}
// one file can hold several die lines (a PDF with many pages)
export async function openDie(file) {
  const name =
    (file.name || 'New shirt')
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'New shirt';
  if (isSvg(file)) {
    const svg = readSvg(await file.text()),
      w = 1100,
      h = Math.round((w * svg.vb[3]) / svg.vb[2]),
      sorted = await sortSvg(svg, drawSvg, w),
      full = await drawSvg(await file.text(), w, h);
    if (!sorted) return [{ name, full, source: full, found: null }];
    const it = { name, full, svg, list: sorted.list, small: sorted.found, lines: false };
    await redrawSvg(it);
    return [it];
  }
  const pages = isPdf(file)
    ? await pdfPages(file)
    : [
        await (async () => {
          let i;
          try {
            i = await createImageBitmap(file);
          } catch {
            const r = await new Promise((ok, no) => {
              const q = new FileReader();
              q.onload = () => ok(q.result);
              q.onerror = no;
              q.readAsDataURL(file);
            });
            i = await image(r);
          }
          const W = i.width,
            H = i.height,
            k = Math.min(1, BIG / W, BIG / H),
            c = sheet(Math.round(W * k), Math.round(H * k));
          c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
          const full = pixels(c);
          return { full, source: full };
        })(),
      ];
  const out = [];
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i],
      found = await ask('find', p.full);
    out.push({ name: pages.length > 1 ? `${name} ${i + 1}` : name, ...p, found, lines: true });
  }
  return out;
}
// after a part has been switched between print and drawing
export async function redrawSvg(it) {
  const W = Math.min(BIG, Math.round(BIG)),
    H = Math.round((W * it.svg.vb[3]) / it.svg.vb[2]);
  it.source = await drawSvg(printSvg(it.svg, W), W, H);
  const k = W / it.full.width;
  it.found = scaleFound(it.small, k);
  it.k = k;
}
export const lift = async (it, side) => {
  const f = it.found.shirts.find((s) => s.side === side);
  return f
    ? ask('lift', it.svg || it.lines ? it.source : it.full, it.found, f, { lines: it.lines, base: it.found.base, cutName: it.found.cut })
    : null;
};
// two files, one shirt in each, front and back: they are one shirt
export function pairUp(items) {
  const says = (n) => (/\bback\b/i.test(n) ? 'back' : /\bfront\b/i.test(n) ? 'front' : null),
    bare = (n) =>
      n
        .replace(/\b(front|back)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase(),
    out = [];
  for (const it of items) {
    const one = it.found && it.found.shirts.length === 1;
    if (one) {
      const s = says(it.name);
      if (s) it.found.shirts[0].side = s;
      const mate = out.find(
        (o) =>
          !o.mate &&
          o.found &&
          o.found.shirts.length === 1 &&
          o.found.shirts[0].side !== it.found.shirts[0].side &&
          (bare(o.name) === bare(it.name) || items.length === 2),
      );
      if (mate) {
        mate.mate = it;
        mate.name =
          mate.name
            .replace(/\b(front|back)\b/gi, '')
            .replace(/\s+/g, ' ')
            .trim() || mate.name;
        continue;
      }
    }
    out.push(it);
  }
  return out;
}
