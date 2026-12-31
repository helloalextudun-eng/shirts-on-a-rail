import { CUTS } from './garment.js';
import { pieces, hex } from './dieline.js';
import { openDie, redrawSvg, lift, pairUp, isPicture, isSvg, isPdf } from './die-files.js';
// The upload screen: shows what was read from each die line, lets the person correct it, and hands the shirt over.
const $ = (id) => document.getElementById(id),
  TOP = 0.012,
  PX = 2000;
const COLOURS = { front: '#e0402a', back: '#2a62e0' };
export function diePanel({ flat, add, tell, shown }) {
  let queue = [],
    n = 0,
    turn = 0,
    busy = false;
  const it = () => queue[n];
  const sheet = (a) => {
    const c = document.createElement('canvas');
    c.width = a.width;
    c.height = a.height;
    const x = c.getContext('2d'),
      d = x.createImageData(a.width, a.height);
    d.data.set(a.data);
    x.putImageData(d, 0, 0);
    return c;
  };
  const parts = (q) => [q, q.mate].filter(Boolean),
    owner = (q, side) => parts(q).find((p) => p.found && p.found.shirts.some((s) => s.side === side));

  async function read(q, only) {
    q.art = q.art || {};
    for (const side of ['front', 'back']) {
      if (only && side !== only) continue;
      const o = owner(q, side);
      if (!o) {
        q.art[side] = null;
        continue;
      }
      o.found.base = q.base;
      o.found.cut = q.cut;
      const a = await lift(o, side);
      q.art[side] = a && a.some ? { raw: a, pic: sheet(a), off: new Set() } : { raw: a, pic: null, off: new Set() };
    }
  }
  const prepare = async (q) => {
    const first = parts(q).find((p) => p.found);
    q.base = q.base || first.found.base;
    q.cut = q.cut || first.found.cut;
    await read(q);
    q.ready = true;
  };

  async function take(files) {
    const list = [...files].filter((f) => isPicture(f) || isSvg(f) || isPdf(f));
    if (!list.length) {
      tell('Use an SVG, a PDF or a picture of the die line.');
      return;
    }
    const mine = ++turn;
    show(true);
    $('die-body').hidden = true;
    let items = [];
    for (let i = 0; i < list.length; i++) {
      $('die-say').textContent = list.length > 1 ? `Reading ${i + 1} of ${list.length}: ${list[i].name}` : 'Reading the die line.';
      await new Promise((r) => setTimeout(r, 20));
      try {
        items.push(...(await openDie(list[i])));
      } catch (e) {
        console.warn(e);
        items.push({ name: list[i].name || 'file', bad: true });
      }
      if (mine !== turn) return;
    }
    const bad = items.filter((q) => !q.found).map((q) => q.name);
    items = pairUp(items.filter((q) => q.found));
    if (!items.length) {
      $('die-say').textContent =
        `I could not find a whole shirt in ${bad.join(', ')}. The drawing needs a closed shirt outline on a plain background. For a print on its own, use Change artwork on a shirt instead.`;
      $('die-body').hidden = true;
      return;
    }
    queue = items;
    n = 0;
    missed = bad;
    await open();
  }
  let missed = [];
  async function open() {
    const mine = turn;
    $('die-body').hidden = true;
    $('die-say').textContent = 'Lifting the prints.';
    await new Promise((r) => setTimeout(r, 20));
    if (!it().ready) await prepare(it());
    if (mine !== turn) return;
    $('die-body').hidden = false;
    fill();
  }

  function fill() {
    const q = it();
    $('die-say').textContent =
      (queue.length > 1 ? `Die line ${n + 1} of ${queue.length}. ` : '') +
      'Check the front, the back and the colour, then add it.' +
      (missed.length ? ` No shirt found in ${missed.join(', ')}.` : '');
    $('die-name').value = q.name;
    $('die-col').value = $('die-hex').value = hex(q.base);
    $('die-drop').checked = q.cut === 'drop';
    $('die-boxy').checked = q.cut === 'boxy';
    $('die-lines').checked = q.lines;
    $('l-die-lines').hidden = !!q.svg;
    $('die-all').hidden = queue.length < 2;
    $('die-all').textContent = `Add all ${queue.length - n}`;
    $('die-skip').hidden = queue.length < 2;
    const box = $('die-parts');
    box.textContent = '';
    $('die-parts-wrap').hidden = !q.svg;
    if (q.svg)
      for (const g of q.list) {
        if (g.role === 'page' || g.role === 'cloth') continue;
        const l = document.createElement('label'),
          c = document.createElement('input'),
          s = document.createElement('i'),
          t = document.createElement('span');
        c.type = 'checkbox';
        c.checked = g.role === 'print';
        s.style.background = g.key === 'picture' ? 'linear-gradient(135deg,#888,#ddd)' : hex(g.col);
        t.textContent = g.key === 'picture' ? 'Picture' : g.fill === 'none' ? `${g.stroke} lines` : g.fill;
        l.append(c, s, t);
        box.append(l);
        c.onchange = async () => {
          g.role = c.checked ? 'print' : 'line';
          await work(async () => {
            await redrawSvg(q);
            q.found.base = q.base;
            q.found.cut = q.cut;
            await read(q);
          });
        };
      }
    draw();
  }
  async function work(fn) {
    if (busy) return;
    busy = true;
    $('die-say').textContent = 'Reading it again.';
    await new Promise((r) => setTimeout(r, 20));
    try {
      await fn();
    } finally {
      busy = false;
    }
    fill();
  }

  function draw() {
    const q = it(),
      v = $('die-view'),
      all = parts(q);
    v.textContent = '';
    for (const p of all) {
      const c = document.createElement('canvas'),
        k = Math.min(1, 1100 / p.full.width);
      c.width = Math.round(p.full.width * k);
      c.height = Math.round(p.full.height * k);
      v.append(c);
      p.small = p.small || null;
      p.sheet = p.sheet || sheet(p.full);
      p.zoom = c.width / (p.svg ? p.full.width * p.k : p.full.width);
      frames(p, c);
      edges(q, p, c);
    }
    for (const side of ['front', 'back']) {
      const a = q.art[side],
        c = $(`die-${side}`);
      flat(c, { cut: q.cut, col: hex(q.base), fin: 'plain', [side]: { art: null, size: 100, x: 0, y: 0 } }, side, a && a.pic);
      $(`die-${side}-none`).hidden = !!(a && a.pic);
      $(`die-${side}-none`).textContent = owner(q, side) ? 'No print found here' : 'Not in this file';
    }
  }
  function frames(p, c) {
    const x = c.getContext('2d');
    x.drawImage(p.sheet, 0, 0, c.width, c.height);
    x.lineWidth = Math.max(2, c.width / 400);
    x.font = `600 ${Math.round(c.width / 45)}px sans-serif`;
    for (const f of p.found.shirts) {
      const z = p.zoom,
        l = (f.cx - f.half) * z,
        t = f.top * z,
        w = 2 * f.half * z,
        h = (f.hem - f.top) * z;
      x.strokeStyle = COLOURS[f.side];
      x.strokeRect(l, t, w, h);
      const s = f.side === 'front' ? 'Front' : 'Back',
        m = x.measureText(s).width;
      x.fillStyle = COLOURS[f.side];
      x.fillRect(l, t - c.width / 32, m + c.width / 50, c.width / 32);
      x.fillStyle = '#fff';
      x.fillText(s, l + c.width / 100, t - c.width / 105);
    }
  }
  // drag an edge of a frame when it is off
  function edges(q, p, c) {
    let hold = null;
    const at = (e) => {
      const r = c.getBoundingClientRect(),
        z = c.width / (r.width || c.width) / p.zoom;
      return [(e.clientX - r.left) * z, (e.clientY - r.top) * z, 16 * z];
    };
    const near = (e) => {
      const [x, y, d] = at(e);
      for (const f of p.found.shirts) {
        const inY = y > f.top - d && y < f.hem + d,
          inX = Math.abs(x - f.cx) < f.half + d;
        for (const [k, v] of [
          ['l', Math.abs(x - f.cx + f.half)],
          ['r', Math.abs(x - f.cx - f.half)],
        ])
          if (inY && v < d) return [f, k];
        for (const [k, v] of [
          ['t', Math.abs(y - f.top)],
          ['b', Math.abs(y - f.hem)],
        ])
          if (inX && v < d) return [f, k];
      }
      return null;
    };
    c.onpointermove = (e) => {
      if (!hold) {
        const h = near(e);
        c.style.cursor = h ? (/[lr]/.test(h[1]) ? 'ew-resize' : 'ns-resize') : '';
        return;
      }
      const [x, y] = at(e),
        [f, k] = hold;
      if (k === 't') f.top = Math.min(y, f.hem - 50);
      else if (k === 'b') f.hem = Math.max(y, f.top + 50);
      else {
        const other = k === 'l' ? f.cx + f.half : f.cx - f.half,
          half = Math.max(25, Math.abs(other - x) / 2);
        f.cx = k === 'l' ? other - half : other + half;
        f.half = half;
      }
      frames(p, c);
    };
    c.onpointerdown = (e) => {
      hold = near(e);
      if (hold) {
        e.preventDefault();
        c.setPointerCapture?.(e.pointerId);
      }
    };
    c.onpointerup = c.onpointercancel = () => {
      if (!hold) return;
      const f = hold[0];
      hold = null;
      work(() => read(q, f.side));
    };
    c.style.touchAction = 'pan-y';
  }
  // press a piece of the print to take it out, press again to put it back
  function toggle(side, e) {
    const q = it(),
      a = q.art[side],
      c = $(`die-${side}`);
    if (!a || !a.raw) return;
    const r = c.getBoundingClientRect(),
      W = c.width,
      H = c.height,
      C = CUTS[q.cut],
      k = Math.min(W / 1.02, H / 0.86),
      x = (((e.clientX - r.left) / r.width) * W - W / 2) / k,
      y = 0.03 - (((e.clientY - r.top) / r.height) * H - H * 0.055) / k,
      { width: w, height: h, data } = a.raw,
      u = Math.round((x + C.half) * PX),
      v = Math.round((TOP - y) * PX);
    if (!a.map) {
      const sw = w >> 1,
        sh = h >> 1,
        on = new Uint8Array(sw * sh),
        wide = new Uint8Array(sw * sh);
      for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) if (data[(j * 2 * w + i * 2) * 4 + 3] > 24) on[j * sw + i] = 1;
      const g = 5;
      for (let j = 0; j < sh; j++) {
        let run = -99;
        for (let i = 0; i < sw + g; i++) {
          if (i < sw && on[j * sw + i]) run = i;
          if (i - g >= 0 && i - g < sw && run >= i - 2 * g) wide[j * sw + i - g] = 1;
        }
      }
      const tall = wide.slice();
      for (let i = 0; i < sw; i++) {
        let run = -99;
        for (let j = 0; j < sh + g; j++) {
          if (j < sh && wide[j * sw + i]) run = j;
          if (j - g >= 0 && j - g < sh && run >= j - 2 * g) tall[(j - g) * sw + i] = 1;
        }
      }
      a.map = { lab: pieces(tall, sw, sh).lab, sw, sh };
    }
    const { lab, sw, sh } = a.map,
      cu = u >> 1,
      cv = v >> 1,
      far = Math.round(sw * 0.045);
    let id = 0,
      best = 1e9;
    for (let j = Math.max(0, cv - far); j <= Math.min(sh - 1, cv + far); j++)
      for (let z = Math.max(0, cu - far); z <= Math.min(sw - 1, cu + far); z++) {
        const l = lab[j * sw + z],
          q = (j - cv) ** 2 + (z - cu) ** 2;
        if (l && q < best) {
          best = q;
          id = l;
        }
      }
    if (!id) return; // the nearest piece, so small ones can be hit
    a.off.has(id) ? a.off.delete(id) : a.off.add(id);
    const d = new Uint8ClampedArray(data);
    for (let j = 0; j < h; j++)
      for (let z = 0; z < w; z++) {
        const l = lab[Math.min(sh - 1, j >> 1) * sw + Math.min(sw - 1, z >> 1)];
        if (a.off.has(l)) d[(j * w + z) * 4 + 3] = 0;
      }
    a.pic = sheet({ data: d, width: w, height: h });
    draw();
  }
  for (const side of ['front', 'back']) $(`die-${side}`).onclick = (e) => toggle(side, e);

  const hand = (q) =>
    add({
      name: (q.name || '').trim() || 'New shirt',
      cut: q.cut,
      col: hex(q.base),
      front: q.art.front && q.art.front.pic,
      back: q.art.back && q.art.back.pic,
    });
  const step = async () => {
    n++;
    if (n >= queue.length) {
      close();
      return;
    }
    await open();
  };
  $('die-add').onclick = async () => {
    if (busy) return;
    busy = true;
    try {
      await hand(it());
    } finally {
      busy = false;
    }
    await step();
  };
  $('die-all').onclick = async () => {
    if (busy) return;
    busy = true;
    try {
      while (n < queue.length) {
        $('die-say').textContent = `Adding ${n + 1} of ${queue.length}.`;
        if (!it().ready) await prepare(it());
        await hand(it());
        n++;
      }
    } finally {
      busy = false;
    }
    close();
  };
  $('die-skip').onclick = () => {
    if (!busy) step();
  };
  $('die-stop').onclick = () => close();
  $('die-swap').onclick = () => {
    if (busy) return;
    const q = it();
    for (const p of parts(q)) for (const f of p.found.shirts) f.side = f.side === 'front' ? 'back' : 'front';
    [q.art.front, q.art.back] = [q.art.back, q.art.front];
    draw();
  };
  $('die-name').oninput = (e) => {
    it().name = e.target.value;
  };
  const recolour = (v) => {
    const q = it();
    q.base = [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
    work(() => read(q));
  };
  $('die-col').onchange = (e) => recolour(e.target.value);
  $('die-hex').onchange = (e) => {
    let v = e.target.value.trim();
    if (v[0] !== '#') v = '#' + v;
    if (/^#[0-9a-f]{6}$/i.test(v)) recolour(v);
  };
  for (const c of ['drop', 'boxy'])
    $('die-' + c).onchange = () => {
      const q = it();
      q.cut = c;
      work(() => read(q));
    };
  $('die-lines').onchange = (e) => {
    const q = it();
    for (const p of parts(q)) p.lines = e.target.checked;
    work(() => read(q));
  };
  function show(on) {
    $('die').hidden = !on;
    shown(on);
  }
  function close() {
    turn++;
    queue = [];
    n = 0;
    missed = [];
    $('die-view').textContent = '';
    show(false);
  }
  $('die-pick').onclick = () => $('die-file').click();
  $('die-file').onchange = (e) => {
    const f = [...e.target.files];
    e.target.value = '';
    if (f.length) take(f);
  };
  addEventListener('paste', (e) => {
    if (/^(input|textarea)$/i.test(e.target.localName || '') && !/file/.test(e.target.type)) return;
    const d = e.clipboardData;
    if (!d) return;
    const t = d.getData('text/plain');
    if (/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(t)) {
      e.preventDefault();
      take([new File([t], 'Pasted shirt.svg', { type: 'image/svg+xml' })]);
    } else if (/figma\.com\//.test(t))
      tell('This page cannot open Figma links. In Figma, right-click the frame, choose Copy as SVG, and paste it here.');
    else {
      const f = [...d.files].filter(isPicture);
      if (f.length) {
        e.preventDefault();
        take(f);
      }
    }
  });
  return { take, close };
}
