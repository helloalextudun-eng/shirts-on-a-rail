import { SHIRTS } from './shirts.js';
import { CUTS, buildShirt } from './garment.js';
import { buildSkin } from './mesh.js';
import { buildHanger, buildRail } from './hanger.js';
import { makeFabric } from './fabric.js';
import { washed } from './cotton.js';
import { Renderer, dye, lin } from './render.js';
import { Stage } from './stage.js';
import { path, schedule, restsFor, moveOf, SIZES } from './motion.js';
import { ClothRuns } from './cloth-runs.js';
import { canExport, makeVideo, FPS_OUT } from './export.js';
import { diePanel } from './die-panel.js';
import { isPicture, isSvg, isPdf, openDie, lift } from './die-files.js';
import { ask } from './helper.js';
import { wholeShirt } from './dieline.js';
import { FONTS, fontFor, setWords } from './words.js';
import { numberBox, numbers } from './numbers.js';

const $ = (id) => document.getElementById(id),
  copy = (v) => JSON.parse(JSON.stringify(v));
const HEX = /^#[0-9a-f]{6}$/i,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---- what the person can set ----
const side = (art, size = 100, x = 0, y = 0) => ({ art, size, x, y }); // size: % of the shirt's width; x: cm to the right; y: cm down from the neck
const printOf = (p, y) => {
  const o = typeof p === 'string' ? { file: p } : p;
  return o && o.file ? side('art/' + o.file, o.size ?? 60, o.x ?? 0, o.y ?? y) : side(null, 60, 0, y);
}; // a picture named in shirts.js; a print usually starts 10 cm down on the front, 8 on the back
const preset = (s, k) => ({
  uid: 'start-' + k,
  name: s.name || 'Shirt',
  cut: s.cut || 'drop',
  col: s.col || '#f4f2ed',
  fin: s.wash ? 'washed' : 'plain',
  wash: s.wash ? s.wash * 100 : 65,
  washCol: null,
  flip: !!s.flip,
  seed: s.seed || 0,
  grain: (k * 1.37 + 1) % 40,
  front: printOf(s.front, 10),
  back: printOf(s.back, 8),
});
const fresh = () => ({
  shirts: SHIRTS.map(preset),
  sel: SHIRTS.length ? 'start-0' : '',
  size: 'portrait',
  q: 2,
  swap: false,
  snd: true,
  loud: 60,
  own: null,
  ownName: '',
  loops: 1,
  text: { on: false, words: '', font: 'Anton', own: null, ownName: '', weight: 400, size: 92, y: 50, op: 18, gap: 0, col: '#161517', where: 'rails' },
  speed: 100,
  pause: 0.45,
  swing: 100,
  yaw: 29,
  bg: '#c9c7cb',
  wood: '#2e2c2c',
});
let S = fresh();
// the print a side had before it was removed: the one taken off, or the one named in shirts.js
const lastPrint = (s, f) => {
  if (s[f].was && s[f].was.art) return copy(s[f].was);
  const k = SHIRTS.findIndex((q, i) => 'start-' + i === s.uid),
    d = k < 0 ? null : preset(SHIRTS[k], k)[f];
  return d && d.art ? d : null;
};
const cur = () => S.shirts.find((s) => s.uid === S.sel) || S.shirts[0];
const shape = () => SIZES[S.size] || SIZES.portrait;
const frameSize = (q = S.q) => {
  const z = shape(),
    k = q === 1 ? 1 : 2;
  return { width: z.width * k, height: z.height * k };
}; // the video's own size: times one, or times two
const movement = () => moveOf(S, shape().gap);
const hexOf = (c) =>
  '#' +
  c
    .map((v) =>
      Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
const fade = (col) => hexOf(washed(dye(col), 1).washCol); // the shade a washed shirt wears down to

// ---- artwork: the files named in shirts.js, and anything added on this page ----
const arts = new Map();
let made = 0;
const newId = () => 'u' + Date.now().toString(36) + '_' + made++;
const artOf = (id) => {
  let a = arts.get(id);
  if (!a) {
    arts.set(id, (a = { src: id }));
  }
  return a;
};
async function picture(blob) {
  let img;
  try {
    img = await createImageBitmap(blob);
  } catch {
    img = await new Promise((ok, no) => {
      const r = new FileReader();
      r.onerror = no;
      r.onload = () => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = no;
        i.src = r.result;
      };
      r.readAsDataURL(blob);
    });
  }
  const w = img.naturalWidth || img.width || 1024,
    h = img.naturalHeight || img.height || 1024,
    svg = /svg/.test(blob.type),
    k = svg ? 2048 / Math.max(w, h) : Math.min(1, 2048 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let lanes = 4;
const queue = [];
const lane = async (work) => {
  if (lanes) lanes--;
  else await new Promise((r) => queue.push(r));
  try {
    return await work();
  } finally {
    const n = queue.shift();
    if (n) n();
    else lanes++;
  }
}; // a few files at a time
// a picture named in shirts.js, read from the art folder. A dropped connection is tried again; a file that is not there is not.
async function fullPrint(id, a) {
  for (;;) {
    try {
      const blob = await lane(async () => {
        const c = new AbortController(),
          t = setTimeout(() => c.abort(), 60000);
        try {
          const q = await fetch(a.src, { signal: c.signal, ...(a.tries ? { cache: 'reload' } : {}) });
          if (!q.ok) {
            const e = new Error(`${a.src} answered ${q.status}`);
            e.gone = q.status === 404;
            throw e;
          }
          return await q.blob();
        } finally {
          clearTimeout(t);
        }
      });
      a.pic = await picture(blob);
      return;
    } catch (e) {
      if (e.gone || a.tries > 5) throw e;
      a.tries = (a.tries || 0) + 1;
      console.warn('print', id, 'try', a.tries, e);
      say();
      await pause(Math.min(15000, 500 * 2 ** a.tries));
    }
  }
}
function load(id) {
  const a = artOf(id);
  if (a.wait) return a;
  a.wait = (
    a.blob
      ? (async () => {
          a.pic = await picture(a.blob);
        })()
      : fullPrint(id, a)
  )
    .then(() => {
      paint();
      say();
    })
    .catch((e) => {
      console.error(id, e);
      a.failed = true;
      say();
    });
  return a;
}
// prints on the sleeves can only be set in shirts.js
const sleevesOf = (s) => {
  const d = SHIRTS.find((q, i) => 'start-' + i === s.uid);
  return d && d.sleeves ? 'art/' + d.sleeves : null;
};
const shown = (a) => a.pic || null;
// the prints that are not in yet, by shirt and side
const missing = () =>
  S.shirts.flatMap((s) =>
    ['front', 'back']
      .filter((f) => s[f].art && !load(s[f].art).pic)
      .map((f) => ({ name: `${s.name} ${f}`, a: arts.get(s[f].art) }))
      .concat(sleevesOf(s) && !load(sleevesOf(s)).pic ? [{ name: `${s.name} sleeves`, a: arts.get(sleevesOf(s)) }] : []),
  );

// ---- drawing the shirts ----
const canvas = $('view');
let gl,
  R,
  stage,
  cloth,
  looks = new Map(),
  cuts = {},
  busy = false,
  broken = false;
const cutOf = (k) =>
  cuts[k] ||
  (cuts[k] = (() => {
    const g = buildShirt(CUTS[k]),
      skin = buildSkin(g);
    return { skin, mesh: R.shirtMesh(skin, g) };
  })());
const lookOf = (uid) => {
  let l = looks.get(uid);
  if (!l) looks.set(uid, (l = { col: [0, 0, 0] }));
  return l;
};
// a shirt that never turns shows one side on its rail: the other side's print is left off there, so it can't peep round the edge
const oneSided = (uid, side) => {
  const l = lookOf(uid),
    k = side ? 'behind' : 'ahead';
  return l[k] || (l[k] = new Proxy(l, { get: (o, p) => (p === (side ? 'front' : 'back') ? null : o[p]) }));
};
function rect(s, d, pic) {
  const C = CUTS[s.cut],
    w = (2 * C.half * d.size) / 100;
  return [d.x / 100, 0.012 - d.y / 100, w, (w * pic.height) / pic.width];
}
// colours and prints: cheap, so they change at once
function paint() {
  if (shot) shot.key = '';
  if (R)
    for (const s of S.shirts) {
      const l = lookOf(s.uid),
        w = washed(dye(s.col), s.fin === 'washed' ? s.wash / 100 : 0);
      l.col = w.col;
      l.seed = s.grain;
      l.wash = w.wash || 0;
      l.washCol = s.washCol ? lin(s.washCol) : w.washCol || w.col;
      {
        const id = sleevesOf(s),
          a = id && load(id),
          pic = a && shown(a);
        if (pic && a.on !== pic) {
          const old = a.tex;
          a.tex = R.artTexture(pic);
          a.on = pic;
          if (old) R.gl.deleteTexture(old);
        }
        l.sleeves = a && a.tex ? { t: a.tex } : null;
      }
      for (const f of ['front', 'back']) {
        const d = s[f],
          a = d.art && load(d.art),
          pic = a && shown(a);
        if (pic && a.on !== pic) {
          const old = a.tex;
          a.tex = R.artTexture(pic);
          a.on = pic;
          if (old) R.gl.deleteTexture(old);
        }
        l[f] = a && a.tex ? { t: a.tex, rect: rect(s, d, a.pic) } : null;
      }
    }
  if (stage) {
    stage.bg = S.bg;
    stage.wood = lin(S.wood);
    wall();
  }
  flats();
  still = 0;
}
// the words on the wall behind the shirts
const wallSheet = document.createElement('canvas');
let wallKey = '',
  wallTurn = 0;
async function wall() {
  const T = S.text,
    z = shape(),
    big = frameSize(),
    on = T.on && T.words.trim();
  stage.ink = on ? [...lin(T.col), T.op / 100] : null;
  if (!on) return;
  const key = JSON.stringify([T.words, T.font, T.own, T.weight, T.size, T.y, T.gap, T.where, big.width, big.height]);
  if (key === wallKey) return;
  wallKey = key;
  const mine = ++wallTurn;
  const a = T.own && arts.get(T.own),
    ok = await fontFor(T, a && a.blob);
  if (mine !== wallTurn) return;
  $('bt-say').textContent = ok
    ? ''
    : T.own
      ? 'That font file could not be read.'
      : `Google Fonts has no font called ${T.font}. Check the spelling, or upload the font file.`;
  setWords(
    wallSheet,
    big.width,
    big.height,
    T,
    [0, 0.5].map((v) => (v + 0.54 / ((z.w * z.height) / z.width)) * big.height),
  );
  R.setWords(wallSheet);
  still = 0;
}
// order, shape and movement: the cloth has to be worked out again
function hang() {
  if (!stage) return;
  const m = movement(),
    jobs = new Map(),
    mk = JSON.stringify(m),
    paths = new Map(),
    flips = S.shirts.map((s) => s.flip),
    rests = schedule(m, flips).rests,
    none = !S.shirts.length;
  stage.size = shape();
  canvas.style.visibility = none ? 'hidden' : '';
  if (none) $('wait').textContent = 'The rail is empty. Upload a die line, or add a blank shirt.';
  if (none || seen) $('wait').hidden = !none;
  const card = (s, r, k) => {
    const spec = { dir: r ? 1 : -1, side: S.swap ? 1 - r : r, flip: s.flip, seed: s.flip ? 0 : s.seed, rests: restsFor(rests, k, shape().stops) },
      key = `${s.cut} ${JSON.stringify(spec)} ${mk}`;
    if (!jobs.has(key)) {
      jobs.set(key, { cut: s.cut, m, spec });
      paths.set(key, path(m, spec));
    }
    return {
      ...cutOf(s.cut),
      path: paths.get(key),
      look: s.flip ? lookOf(s.uid) : oneSided(s.uid, spec.side),
      get sim() {
        return cloth.get(key);
      },
    };
  };
  const rows = [[], []];
  S.shirts.forEach((s, k) => {
    rows[0].push(card(s, 0, k));
    rows[1].push(card(s, 1, k));
  });
  if (none) stage.rows = rows;
  else {
    stage.set({ rows, m, flips });
    t = Math.min(t, stage.length - 0.01);
  }
  cloth.need(jobs);
  still = 0;
  facts();
  say();
  tuneSoon();
}

// ---- small flat pictures of each shirt ----
function flat(cv, s, f, given) {
  const x = cv.getContext('2d');
  if (!x) return;
  const W = cv.width,
    H = cv.height,
    C = CUTS[s.cut],
    k = Math.min(W / 1.02, H / 0.86),
    P = (a, b) => [W / 2 + a * k, H * 0.055 + (0.03 - b) * k];
  x.clearRect(0, 0, W, H);
  const tn = Math.tan((20 * Math.PI) / 180),
    sy = -(C.half - C.neckHalf) * tn,
    a = (40 * Math.PI) / 180,
    ex = C.half + C.sleeveTop * Math.cos(a) * 0.86,
    ey = sy - C.sleeveTop * Math.sin(a) * 0.86,
    bx = ex - C.cuff * Math.sin(a) * 0.86,
    by = ey - C.cuff * Math.cos(a) * 0.86,
    u = sy - C.armhole,
    nd = f === 'front' ? C.frontDrop : C.backDrop;
  const shape = () => {
    x.beginPath();
    x.moveTo(...P(-C.neckHalf, 0));
    x.quadraticCurveTo(...P(0, -2 * nd), ...P(C.neckHalf, 0));
    x.lineTo(...P(C.half, sy));
    x.lineTo(...P(ex, ey));
    x.lineTo(...P(bx, by));
    x.lineTo(...P(C.half, u));
    x.lineTo(...P(C.half, -C.length));
    x.lineTo(...P(-C.half, -C.length));
    x.lineTo(...P(-C.half, u));
    x.lineTo(...P(-bx, by));
    x.lineTo(...P(-ex, ey));
    x.lineTo(...P(-C.half, sy));
    x.closePath();
  };
  shape();
  x.fillStyle = s.fin === 'washed' ? mix(s.col, s.washCol || fade(s.col), (s.wash / 100) * 0.3) : s.col;
  x.fill();
  const d = s[f],
    pic = given || (d && d.art && shown(load(d.art)));
  if (pic) {
    const [cx, top, w, h] = rect(s, d, pic);
    x.save();
    x.beginPath();
    x.rect(...P(-C.half, 0.03), 2 * C.half * k, (C.length + 0.03) * k);
    x.clip();
    shape();
    x.clip();
    x.drawImage(pic, ...P(cx - w / 2, top), w * k, h * k);
    x.restore();
  }
  const g = x.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#0000001c');
  g.addColorStop(0.5, '#ffffff14');
  g.addColorStop(1, '#00000024');
  shape();
  x.fillStyle = g;
  x.fill();
  x.lineWidth = Math.max(1, W / 220);
  x.strokeStyle = '#0000004d';
  x.stroke();
  x.beginPath();
  for (const q of [-1, 1]) {
    x.moveTo(...P(q * C.half, sy));
    x.lineTo(...P(q * C.half, u));
  }
  x.stroke();
}
const mix = (a, b, k) =>
  '#' +
  [1, 3, 5]
    .map((i) =>
      Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
let flatsDue = 0;
function flats() {
  if (flatsDue) return;
  flatsDue = requestAnimationFrame(() => {
    flatsDue = 0;
    for (const b of $('rail').querySelectorAll('button[data-uid]')) {
      const s = S.shirts.find((q) => q.uid === b.dataset.uid);
      if (s) flat(b.querySelector('canvas'), s, 'front');
    }
    const s = cur();
    if (s) for (const f of ['front', 'back']) flat($(f + '-flat'), s, f);
  });
}

// ---- the preview ----
let shot = null; // the last picture saved, so that a second press uses it at once
const FROZEN = 1e-5; // no motion blur, for a moment that stands still
let t = 0,
  last = 0,
  playing = !matchMedia('(prefers-reduced-motion: reduce)').matches,
  samples = 8,
  small = 1,
  slow = 24,
  still = 0,
  seen = false;
// w: how wide to draw it, at most `most` pixels in all
function show(w, n, most, shutter) {
  const z = shape(),
    ar = z.width / z.height;
  w = Math.max(240, Math.min(w, Math.sqrt(most * ar), z.width));
  const W = Math.round(w / 2) * 2,
    H = Math.round(w / ar / 2) * 2;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  stage.draw(t, { width: W, height: H, samples: n, shutter });
  if (!seen) {
    seen = true;
    $('wait').hidden = true;
  }
}
function tick(now) {
  requestAnimationFrame(tick);
  if (busy || broken || !stage || !S.shirts.length || !$('result').hidden) {
    last = now;
    return;
  }
  const dt = Math.min(0.1, (now - last) / 1000),
    css = canvas.clientWidth || 480,
    px = Math.min(devicePixelRatio || 1, 2);
  last = now;
  try {
    if (playing) {
      t = heard ? place() : (t + dt) % stage.length;
      slow += (dt * 1000 - slow) * 0.08;
      samples = clamp(samples + (slow > 36 ? -0.25 : slow < 22 ? 0.12 : 0), 4, 18);
      if (slow > 55 && samples === 4 && small > 0.6) {
        small -= 0.2;
        slow = 40;
      } // slower computers get a lighter preview; the video itself never changes
      show(css * Math.min(px, 1.5) * small, Math.round(samples), 8.1e5);
      clock();
      still = 0;
    } else if (still < 2) {
      still++;
      if (still === 1) show(css, 8, 8.1e5, FROZEN);
      else show(css * px, 48, 1.6e6, FROZEN);
      clock();
    } // paused: once quickly, once at full quality, and sharp, like the picture you can save
  } catch (e) {
    stopped(e);
  }
}
const seek = (v) => {
  if (!stage) return;
  const w = wants;
  playing = false;
  $('play').textContent = 'Play';
  hear(w);
  t = Math.max(0, Math.min(v, stage.length - 1e-3));
  still = 0;
};
const clockBox = numberBox($('time'), {
  name: 'Place in the video, in seconds',
  unit: 's',
  step: 0.05,
  places: 2,
  get: () => t,
  set: (v) => {
    seek(v);
    $('time').value = (t / stage.length) * 1000;
  },
  min: () => 0,
  max: () => (stage && stage.length ? Math.floor(stage.length * 100 - 1) / 100 : 0),
  show: (v) => v.toFixed(playing ? 1 : 2),
});
function clock() {
  $('time').value = (t / stage.length) * 1000;
  clockBox.sync();
}
function stopped(e) {
  broken = true;
  console.error(e);
  $('wait').hidden = false;
  $('wait').textContent = 'This browser cannot draw the shirts. Open this page in Chrome, Edge or Safari on a computer.';
  $('make').disabled = true;
  $('note').textContent = '';
}

// ---- making the video ----
let video = null,
  halt = false,
  encodes = null,
  stale = false;
const mins = (s) => (s < 50 ? `${Math.max(5, Math.round(s / 5) * 5)} seconds` : s < 90 ? 'a minute' : `${Math.round(s / 60)} minutes`);
function facts() {
  $('facts').textContent =
    `${frameSize().width} x ${frameSize().height}, ${S.shirts.length ? (stage.length * S.loops).toFixed(1) : 0} seconds, ${S.shirts.length} ${S.shirts.length === 1 ? 'shirt' : 'shirts'}`;
}
function say() {
  if (busy || broken || !cloth) return;
  const p = cloth.progress,
    late = missing(),
    dead = late.filter((q) => q.a.failed),
    all = S.shirts.reduce((n, s) => n + !!s.front.art + !!s.back.art + !!sleevesOf(s), 0),
    ready = cloth.ready && S.shirts.length > 0 && !late.length;
  $('bar').hidden = ready || !S.shirts.length;
  $('fill').style.width = p * 100 + '%';
  $('make').disabled = !ready || encodes === false;
  $('make').textContent = video ? 'Make it again' : 'Make the video';
  $('make').className = video && !stale ? 'quiet' : 'main';
  $('save').hidden = !video;
  $('photos').hidden = !video || !canPhotos();
  $('shot').disabled = !cloth.ready || !S.shirts.length || late.length > 0;
  $('shot-photos').hidden = !canShare();
  $('shot-photos').disabled = $('shot').disabled;
  $('note').textContent = !S.shirts.length
    ? 'Add a shirt to start.'
    : cloth.error
      ? 'The cloth could not be worked out for one shirt. Reload the page to try again.'
      : dead.length
        ? `This print could not be read: ${dead.map((q) => q.name).join(', ')}. Take it off that shirt, or upload it again.`
        : late.length && (cloth.ready || late.some((q) => q.a.tries > 1))
          ? `Loading the full prints, ${all - late.length} of ${all}.${
              late.some((q) => q.a.tries > 1)
                ? ` The connection is slow, so this page keeps trying: ${late
                    .map((q) => q.name)
                    .slice(0, 4)
                    .join(', ')}.`
                : ''
            }`
          : !ready
            ? `Getting the cloth ready, ${Math.round(p * 100)}%.`
            : encodes === false
              ? 'This browser cannot make an MP4 that Instagram takes. Open this page in Chrome, Edge or Safari on a computer.'
              : video
                ? stale
                  ? 'You have changed something since this video was made.'
                  : `Done. ${video.secs.toFixed(1)} seconds, ${(video.blob.size / 1e6).toFixed(1)} MB.${video.less ? ' This browser could not make it at times two, so this one is times one. Chrome on a computer is the safest one to use.' : ''}${video.silent ? ' This browser could not add the sound, so it is silent. Chrome or Edge on a computer can.' : ''}${canPhotos() ? ' Press Save to Photos, then Save Video.' : ''}`
                : 'Ready. Keep this page open while it draws.';
}
// the finished video sits where the preview was, until something is changed
function watch(on) {
  const v = $('result');
  v.hidden = !on;
  $('bar-play').hidden = on;
  $('back').hidden = !on;
  $(on ? 'back' : 'hear').after($('shot'), $('shot-photos'));
  if (on) {
    hear(false);
    v.muted = !(video && video.sound);
    v.play?.()?.catch?.(() => {
      v.muted = true;
      v.play?.()?.catch?.(() => {});
    });
  } else v.pause?.();
  still = 0;
}
$('back').onclick = () => watch(false);
$('make').onclick = async () => {
  busy = true;
  halt = false;
  document.querySelector('.set').inert = true;
  hear(false);
  for (const id of ['play', 'time', 'hear']) $(id).disabled = true;
  numbers();
  $('make').hidden = $('save').hidden = $('photos').hidden = $('shot').disabled = $('shot-photos').disabled = true;
  $('stop').hidden = false;
  $('bar').hidden = false;
  watch(false);
  $('note').textContent = 'Starting the video.';
  let began = performance.now(),
    msg = '',
    less = false;
  try {
    if (missing().length) throw new Error('prints');
    paint();
    const sound = S.snd ? await tune() : null,
      make = (size) =>
        makeVideo({
          stage,
          gl,
          canvas,
          size,
          sound,
          loops: S.loops,
          samples: 26,
          stopped: () => halt,
          progress(p) {
            $('fill').style.width = p * 100 + '%';
            const left = ((performance.now() - began) / 1000) * (1 / p - 1);
            $('note').textContent = `Drawing the video, ${Math.round(p * 100)}%${p > 0.03 ? `, about ${mins(left)} left` : ''}.`;
          },
        });
    let size = frameSize(),
      res;
    try {
      res = await make(size);
    } catch (e) {
      if (S.q === 1 || e.message === 'stopped' || e.message === 'lost') throw e;
      console.warn('times two', e);
      size = frameSize(1);
      began = performance.now();
      less = true;
      res = await make(size);
    } // some computers cannot pack a times two video: make it at times one, and say so
    const { blob, silent } = res;
    if (video) URL.revokeObjectURL(video.url);
    video = {
      blob,
      url: URL.createObjectURL(blob),
      secs: stage.length * S.loops,
      silent,
      less,
      sound: !!sound && !silent,
      name: `shirts-on-a-rail-${size.width}x${size.height}.mp4`,
    };
    stale = false;
    $('result').src = video.url;
  } catch (e) {
    if (e.message !== 'stopped') {
      console.error(e);
      msg =
        e.message === 'prints'
          ? ''
          : e.message === 'lost'
            ? S.q === 1
              ? 'The graphics card stopped. Reload the page and try again.'
              : 'The graphics card stopped. Reload the page, choose times one under Quality, and try again.'
            : 'The video could not be made in this browser. Chrome on a computer is the safest one to use.';
    }
  }
  busy = false;
  document.querySelector('.set').inert = false;
  for (const id of ['play', 'time', 'hear']) $(id).disabled = false;
  numbers();
  $('make').hidden = false;
  $('stop').hidden = true;
  if (video && !stale) watch(true);
  still = 0;
  say();
  if (msg) $('note').textContent = msg;
};
$('stop').onclick = () => {
  halt = true;
};
async function download(filename, url) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
}
$('save').onclick = async () => {
  const filename = video.name,
    note = (t) => {
      $('note').textContent = t;
    };
  note('Opening the download.');
  $('save').disabled = true;
  try {
    await download(filename, video.url);
    note(`Saved as ${filename}. Look in your downloads folder.`);
  } catch (e) {
    console.warn('download', e);
    note('It could not be saved from here. Your video is still on this page. Open this page in Chrome on a computer and make it there.');
  } finally {
    $('save').disabled = false;
  }
};

// On an iPad or iPhone a download lands in Files. This opens Apple's own share menu instead, where Save Video puts it in Photos.
const movie = (v) => new File([v.blob], v.name, { type: 'video/mp4' });
function canShare(file = new File([new Uint8Array(8)], 'picture.png', { type: 'image/png' })) {
  const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1); // an iPad calls itself a Mac
  try {
    return !!(apple && self.top === self && navigator.share && navigator.canShare && navigator.canShare({ files: [file] }));
  } catch {
    return false;
  }
}
const canPhotos = () => !!video && canShare(movie(video));
$('photos').onclick = async () => {
  const note = (t) => {
    $('note').textContent = t;
  };
  note('Tap Save Video in the menu, and it goes to Photos.');
  try {
    await navigator.share({ files: [movie(video)] });
    note('If you tapped Save Video, it is in Photos now.');
  } catch (e) {
    // straight from the tap: the menu only opens then
    if (e.name === 'AbortError') note('Not saved to Photos. Press Save to Photos to try again.');
    else {
      console.warn('photos', e);
      note('The menu did not open here. Press Download MP4, and the video lands in Files.');
    }
  }
};

// ---- a picture of one moment ----
// The moment on the page: the paused one, the one it was playing when the button was pressed, or the one the finished video stands on.
function moment() {
  const v = $('result');
  if (v.hidden) {
    if (playing) seek(t);
    return t;
  }
  v.pause?.();
  const all = Math.round(stage.length * FPS_OUT);
  return ((Math.floor((v.currentTime || 0) * FPS_OUT + 0.01) % all) / all) * stage.length;
}
const png = () => new Promise((yes, no) => canvas.toBlob((b) => (b ? yes(b) : no(new Error('no picture'))), 'image/png'));
async function takePicture(at) {
  const size = frameSize($('q-2').disabled ? 2 : S.q),
    key = [at, size.width, size.height].join();
  if (shot && shot.key === key) return shot; // a browser that cannot make the video at times two can still make the picture
  busy = true; // the preview waits while the canvas is lent to the picture
  try {
    canvas.width = size.width;
    canvas.height = size.height;
    stage.draw(at, { ...size, samples: 48, shutter: FROZEN });
    if (gl.isContextLost()) throw new Error('lost');
    const blob = await png();
    if (shot) URL.revokeObjectURL(shot.url);
    return (shot = { key, blob, url: URL.createObjectURL(blob), size, name: `shirts-on-a-rail-${at.toFixed(2)}s-${size.width}x${size.height}.png` });
  } finally {
    busy = false;
    still = 0;
  }
}
const lent = (on) => {
  for (const id of ['shot', 'shot-photos', 'make', 'save', 'photos']) $(id).disabled = on;
  if (!on) say();
}; // say() then puts back what is not ready yet
const flop = (e) =>
  e.message === 'lost'
    ? 'The graphics card stopped. Reload the page and try again.'
    : S.q === 1
      ? 'The picture could not be made in this browser. Chrome on a computer is the safest one to use.'
      : 'The picture could not be made at times two. Choose times one under Quality, and try again.';
$('shot').onclick = async () => {
  const at = moment(),
    note = (t) => {
      $('note').textContent = t;
    };
  lent(true);
  note('Drawing the picture.');
  await new Promise((r) => setTimeout(r, 30));
  let msg,
    made = null;
  try {
    made = await takePicture(at);
    await download(made.name, made.url);
    msg = `Saved the picture at ${at.toFixed(2)} seconds, ${made.size.width} x ${made.size.height}. Look in your downloads folder.`;
  } catch (e) {
    console.warn('picture', e);
    msg = !made ? flop(e) : 'The picture could not be saved from here. Open this page in Chrome on a computer.';
  }
  lent(false);
  note(msg);
};
$('shot-photos').onclick = async () => {
  const at = moment(),
    note = (t) => {
      $('note').textContent = t;
    };
  let made = null,
    msg;
  lent(true);
  note('Tap Save Image in the menu, and it goes to Photos.');
  try {
    made = await takePicture(at);
    await navigator.share({ files: [new File([made.blob], made.name, { type: 'image/png' })] });
    msg = 'If you tapped Save Image, it is in Photos now.';
  } catch (e) {
    msg = !made
      ? flop(e)
      : e.name === 'AbortError'
        ? 'Not saved to Photos. Press Picture to Photos to try again.'
        : e.name === 'NotAllowedError'
          ? 'The picture is ready. Press Picture to Photos once more.'
          : 'The menu did not open here. Press Save picture, and it lands in Files.';
    if (!made || e.name !== 'AbortError') console.warn('picture to photos', e);
  }
  lent(false);
  note(msg);
};

// ---- sound: made for the current order and speed, heard here on request, and packed into the video ----
let ears = null,
  heard = null,
  tuned = null,
  tuneDue = 0;
const SOUND = { create: () => new (self.AudioContext || self.webkitAudioContext)({ sampleRate: 48000 }) };
async function ownSound() {
  const a = S.own && arts.get(S.own);
  if (!a || !a.blob) return null;
  if (!a.wave) {
    const C = self.OfflineAudioContext || self.webkitOfflineAudioContext,
      b = await new C(2, 48, 48000).decodeAudioData(await a.blob.arrayBuffer());
    a.wave = Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => b.getChannelData(i).slice(0, 48000 * 6));
  }
  return a.wave;
}
function tune() {
  const flips = S.shirts.map((s) => s.flip),
    key = JSON.stringify([movement(), flips, S.loud, S.own]);
  if (tuned && tuned.key === key) return tuned.wait;
  const { at, rests, length } = stage,
    m = movement();
  tuned = {
    key,
    wait: ownSound()
      .catch((e) => {
        console.warn(e);
        return null;
      })
      .then((own) => ask('sound', { length, at, rests, flips, m, own, gain: S.loud / 100 })),
  };
  return tuned.wait;
}
const place = () => {
  const v = (heard.from + ears.currentTime - heard.began) % heard.length;
  return v < 0 ? 0 : v;
}; // while the sound is on, the picture follows it
async function hear(on) {
  if (heard) {
    try {
      heard.node.stop();
    } catch {
      /* already stopped */
    }
    heard = null;
  }
  $('hear').setAttribute('aria-pressed', !!on);
  $('hear').textContent = on ? 'Sound off' : 'Sound on';
  wants = !!on;
  if (!on || !playing || !stage || !S.shirts.length) return;
  try {
    ears = ears || SOUND.create();
    await ears.resume?.();
    const mine = tune(),
      [L, R] = await mine;
    if (!wants || !playing || mine !== tuned.wait || heard) return;
    const b = ears.createBuffer(2, L.length, 48000);
    b.copyToChannel(L, 0);
    b.copyToChannel(R, 1);
    const node = ears.createBufferSource();
    node.buffer = b;
    node.loop = true;
    node.connect(ears.destination);
    node.start(0, t);
    heard = { node, from: t, began: ears.currentTime, length: L.length / 48000 };
  } catch (e) {
    console.warn(e);
    wants = false;
    $('hear').textContent = 'Sound on';
    $('hear').setAttribute('aria-pressed', 'false');
  }
}
let wants = false;
const tuneSoon = () => {
  if (!wants) return;
  clearTimeout(tuneDue);
  tuneDue = setTimeout(() => hear(S.snd), 250);
};
$('hear').onclick = () => hear(!wants);

// ---- changing things ----
const SLIDES = /^(col|loops|washcol|bg|wood|name|wash|speed|pause|swing|yaw|loud|words|font|tsize|ty|top|tgap|tcol|(front|back)(size|x|y))$/; // these change many times in one drag: one undo step
const past = [];
let lastKey = '',
  lastAt = 0,
  hangSoon = 0;
function change(key, fn, again) {
  const now = Date.now();
  if (!SLIDES.test(key) || key !== lastKey || now - lastAt > 900) {
    past.push(JSON.stringify(S));
    if (past.length > 60) past.shift();
  }
  lastKey = key;
  lastAt = now;
  fn(S);
  after(again);
}
function after(again) {
  if (video) stale = true;
  if (!$('result').hidden) watch(false);
  $('undo').disabled = !past.length;
  paint();
  if (again) {
    clearTimeout(hangSoon);
    hangSoon = setTimeout(hang, again === 'now' ? 0 : 350);
  }
  say();
  keep();
}
$('undo').onclick = () => {
  const p = past.pop();
  if (!p) return;
  lastKey = '';
  S = JSON.parse(p);
  chips();
  fields();
  after('now');
};
$('reset').onclick = $('left').onclick = () => {
  change(
    'reset',
    () => {
      S = fresh();
    },
    'now',
  );
  chips();
  fields();
  $('left-row').hidden = true;
};

function chips() {
  const r = $('rail');
  r.textContent = '';
  S.shirts.forEach((s, k) => {
    const b = document.createElement('button'),
      c = document.createElement('canvas'),
      n = document.createElement('span');
    b.type = 'button';
    b.dataset.uid = s.uid;
    b.draggable = true;
    b.setAttribute('aria-pressed', s === cur());
    c.width = 168;
    c.height = 184;
    n.textContent = s.name || 'Shirt';
    b.append(c, n);
    b.onclick = () => {
      S.sel = s.uid;
      for (const q of r.children) q.setAttribute('aria-pressed', q === b);
      fields();
      flats();
      if (!$('result').hidden) watch(false);
      if (stage) {
        go(Math.max(0, (stage.at[S.shirts.indexOf(s)] ?? 0) + (playing ? -0.5 : S.pause / 2)));
      }
      keep();
    };
    b.ondragstart = (e) => {
      e.dataTransfer.setData('text/x-shirt', s.uid);
      e.dataTransfer.effectAllowed = 'move';
    };
    b.ondragover = (e) => {
      if ([...e.dataTransfer.types].includes('text/x-shirt')) {
        e.preventDefault();
        b.classList.add('over');
      }
    };
    b.ondragleave = () => b.classList.remove('over');
    b.ondrop = (e) => {
      e.preventDefault();
      b.classList.remove('over');
      const from = S.shirts.findIndex((q) => q.uid === e.dataTransfer.getData('text/x-shirt'));
      if (from >= 0) move(from, k);
    };
    r.append(b);
  });
  const add = document.createElement('button');
  add.type = 'button';
  add.id = 'add';
  const c = document.createElement('canvas'),
    n = document.createElement('span');
  c.width = 168;
  c.height = 184;
  n.textContent = 'Blank shirt';
  add.append(c, n);
  r.append(add);
  add.onclick = addShirt;
  add.setAttribute('aria-pressed', 'false');
  const x = c.getContext('2d');
  if (x) {
    x.strokeStyle = getComputedStyle(document.body).color;
    x.lineWidth = 5;
    x.beginPath();
    x.moveTo(84, 62);
    x.lineTo(84, 122);
    x.moveTo(54, 92);
    x.lineTo(114, 92);
    x.stroke();
  }
  $('edit').hidden = !S.shirts.length;
  flats();
}
const go = (v) => {
  t = Math.max(0, Math.min(v, stage.length - 1e-3));
  still = 0;
  if (heard) hear(true);
};
function move(a, b) {
  if (b < 0 || b >= S.shirts.length || a === b) return;
  change(
    'move',
    () => {
      const [s] = S.shirts.splice(a, 1);
      S.shirts.splice(b, 0, s);
    },
    'now',
  );
  chips();
  fields();
}
function addShirt() {
  const k = S.shirts.length,
    uid = 's' + Date.now().toString(36),
    base = cur();
  change(
    'add',
    () => {
      S.shirts.push({
        uid,
        name: 'New shirt',
        cut: base ? base.cut : 'drop',
        col: '#f2f0ec',
        fin: 'plain',
        wash: 65,
        washCol: null,
        flip: false,
        seed: k % 3,
        grain: (k * 1.37 + 1) % 40,
        front: side(null, 60, 0, 10),
        back: side(null, 60, 0, 8),
      });
      S.sel = uid;
    },
    'now',
  );
  chips();
  fields();
  $('rail').scrollLeft = 1e5;
}
// a shirt from the die line screen
const keepPicture = async (pic) => {
  if (!pic) return null;
  const id = newId(),
    blob = await new Promise((ok) => pic.toBlob(ok, 'image/png'));
  arts.set(id, { blob, pic, wait: Promise.resolve(), mine: true });
  return id;
};
async function addDie({ name, cut, col, front, back }) {
  const f = await keepPicture(front),
    b = await keepPicture(back),
    k = S.shirts.length,
    uid = 's' + newId();
  change(
    'add',
    () => {
      S.shirts.push({
        uid,
        name,
        cut,
        col,
        fin: 'plain',
        wash: 65,
        washCol: null,
        flip: !k || k % 4 === 2,
        seed: k % 3,
        grain: (k * 1.37 + 1) % 40,
        front: f ? side(f) : side(null, 60, 0, 10),
        back: b ? side(b) : side(null, 60, 0, 8),
      });
      S.sel = uid;
    },
    'now',
  );
  chips();
  fields();
  $('rail').scrollLeft = 1e5;
  if (stage && S.shirts.length > 1) setTimeout(() => go((stage.at[S.shirts.findIndex((s) => s.uid === uid)] ?? 0) + S.pause / 2), 60);
}
const die = diePanel({
  flat,
  add: addDie,
  tell: (v) => {
    $('up-say').textContent = v;
  },
  shown: (on) => {
    $('up').hidden = on;
    if (on) {
      $('up-say').textContent = '';
      $('die').scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    }
  },
});
const carries = (e) => [...(e.dataTransfer?.types || [])].includes('Files'),
  aside = (e) => e.target.closest?.('#front-drop,#back-drop');
addEventListener('dragover', (e) => {
  if (!carries(e)) return;
  e.preventDefault();
  $('up').classList.toggle('over', !aside(e));
});
addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) $('up').classList.remove('over');
});
addEventListener('drop', (e) => {
  $('up').classList.remove('over');
  if (!carries(e) || e.defaultPrevented) return;
  e.preventDefault();
  const f = [...e.dataTransfer.files],
    snd = f.find((q) => /^audio\//.test(q.type));
  if (snd) takeSound(snd);
  else if (f.length && !busy) die.take(f);
});

// plain shirts: one for every colour picked, blank or with the print of the shirt that is selected
const PLAIN = [
  ['White', '#f4f2ed'],
  ['Cream', '#eadfc6'],
  ['Sand', '#c9b594'],
  ['Light grey', '#bdbcba'],
  ['Charcoal', '#3b3b3e'],
  ['Black', '#131313'],
  ['Navy', '#1a2542'],
  ['Royal blue', '#2b47b0'],
  ['Sky', '#93b4d8'],
  ['Forest', '#1d3b2a'],
  ['Olive', '#5c5f3e'],
  ['Mustard', '#c4912c'],
  ['Rust', '#a8401c'],
  ['Red', '#b01e1e'],
  ['Burgundy', '#5a1626'],
  ['Pink', '#e2a7b0'],
  ['Lilac', '#b5a2cf'],
  ['Brown', '#573a28'],
];
const picked = [],
  ownCols = [];
function swatches() {
  const box = $('swatches');
  box.textContent = '';
  for (const [name, col] of [...PLAIN, ...ownCols]) {
    const b = document.createElement('button'),
      at = picked.indexOf(col);
    b.type = 'button';
    b.style.background = col;
    b.title = name;
    b.setAttribute('aria-label', name);
    b.setAttribute('aria-pressed', at >= 0);
    b.textContent = at >= 0 ? at + 1 : '';
    b.style.color = lin(col).reduce((a, v, i) => a + v * [0.21, 0.72, 0.07][i], 0) > 0.3 ? '#111' : '#fff';
    b.onclick = () => {
      at >= 0 ? picked.splice(at, 1) : picked.push(col);
      swatches();
    };
    box.append(b);
  }
  const n = picked.length;
  $('hang').disabled = !n;
  $('hang').textContent = n ? `Hang ${n} ${n === 1 ? 'shirt' : 'shirts'}` : 'Pick a colour first';
}
$('own-add').onclick = () => {
  const col = $('own-col').value.toLowerCase();
  if (![...PLAIN, ...ownCols].some((c) => c[1] === col)) ownCols.push([col, col]);
  if (!picked.includes(col)) picked.push(col);
  swatches();
};
$('hang').onclick = () => {
  const like = cur(),
    print = $('with-print').checked && like,
    only = $('only-these').checked,
    t0 = Date.now().toString(36);
  change(
    'hang',
    () => {
      const start = only ? 0 : S.shirts.length,
        all = picked.map((col, i) => {
          const k = start + i,
            name = ([...PLAIN, ...ownCols].find((c) => c[1] === col) || [col])[0];
          return {
            uid: `p${t0}_${i}`,
            name: print ? `${like.name}, ${name.toLowerCase()}` : name,
            cut: like ? like.cut : 'drop',
            col,
            fin: print ? like.fin : 'plain',
            wash: 65,
            washCol: null,
            flip: (picked.length === 1 && only) || k % 4 === 2,
            seed: k % 3,
            grain: (k * 1.37 + 1) % 40,
            front: print ? copy(like.front) : side(null, 60, 0, 10),
            back: print ? copy(like.back) : side(null, 60, 0, 8),
          };
        });
      S.shirts = only ? all : [...S.shirts, ...all];
      S.sel = all[0].uid;
    },
    'now',
  );
  picked.length = 0;
  swatches();
  chips();
  fields();
  if (!only) $('rail').scrollLeft = 1e5;
  if (stage) go(0);
};
$('clear').onclick = () => {
  if (!S.shirts.length) return;
  change(
    'clear',
    () => {
      S.shirts = [];
      S.sel = '';
    },
    'now',
  );
  chips();
};
$('remove').onclick = () => {
  const i = S.shirts.indexOf(cur());
  change(
    'remove',
    () => {
      S.shirts.splice(i, 1);
      S.sel = (S.shirts[i] || S.shirts[i - 1] || {}).uid || '';
    },
    'now',
  );
  chips();
  if (S.shirts.length) fields();
};
$('earlier').onclick = () => {
  const i = S.shirts.indexOf(cur());
  move(i, i - 1);
};
$('later').onclick = () => {
  const i = S.shirts.indexOf(cur());
  move(i, i + 1);
};

$('sides').innerHTML = ['front', 'back']
  .map(
    (f) => `<div class="side"><h3 id="${f}-where"></h3>
  <label class="drop" id="${f}-drop" for="${f}-file"><canvas id="${f}-flat" width="460" height="414"></canvas></label><input id="${f}-file" type="file" accept=".svg,.pdf,image/png,image/jpeg,image/webp,image/svg+xml,application/pdf" aria-label="${f === 'front' ? 'Front' : 'Back'} artwork file"><p class="hint" id="${f}-hint">Print only, or the whole die line. No cropping needed.</p>
  <div class="row"><button id="${f}-pick" type="button" class="quiet">Change artwork</button><button id="${f}-clear" type="button" class="quiet">Remove</button></div>
  <label><span>Size, of the shirt's width</span><input id="${f}-size" type="range" min="4" max="140"></label>
  <label><span>Left to right <output id="${f}-ox"></output></span><input id="${f}-x" type="range" min="-26" max="26"></label>
  <label><span>Down from the neck <output id="${f}-oy"></output></span><input id="${f}-y" type="range" min="-10" max="70"></label></div>`,
  )
  .join('');
for (const f of ['front', 'back']) {
  const F = f === 'front' ? 'Front print' : 'Back print';
  numberBox($(f + '-size'), { name: F + ' size', unit: '%' });
  numberBox($(f + '-x'), { name: F + ', left to right', unit: 'cm', step: 0.5, places: 1 });
  numberBox($(f + '-y'), { name: F + ', down from the neck', unit: 'cm', step: 0.5, places: 1 });
  const take = async (file) => {
    if (!file || !(isPicture(file) || isSvg(file) || isPdf(file))) return;
    const uid = cur().uid,
      hint = $(f + '-hint'),
      usual = 'Print only, or the whole die line. No cropping needed.';
    hint.textContent = 'Reading the file.';
    // a whole die line: take the print off it
    let whole = null;
    try {
      const it = (await openDie(file))[0];
      if (it && it.found && wholeShirt(it.found)) {
        const a = await lift(it, it.found.shirts.some((s) => s.side === f) ? f : it.found.shirts[0].side);
        if (a) {
          whole = document.createElement('canvas');
          whole.width = a.width;
          whole.height = a.height;
          const x = whole.getContext('2d'),
            d = x.createImageData(a.width, a.height);
          d.data.set(a.data);
          x.putImageData(d, 0, 0);
          if (!a.some) {
            hint.textContent = 'I found the shirt in that file, but no print on it.';
            return;
          }
        }
      }
    } catch (e) {
      console.warn(e);
    }
    hint.textContent = whole ? 'Took the print off your die line.' : usual;
    if (whole) {
      const id = await keepPicture(whole);
      change('art' + id, () => {
        const s = S.shirts.find((q) => q.uid === uid);
        if (s) s[f] = side(id);
      });
      fields();
      return;
    }
    if (isPdf(file)) {
      hint.textContent = 'I could not find a shirt in that PDF. Use a PNG or SVG for a print on its own.';
      return;
    }
    const id = newId();
    arts.set(id, { blob: file, mine: true });
    await load(id).wait;
    const a = arts.get(id);
    if (!a.pic) {
      hint.textContent = 'That picture could not be read. Use a PNG, JPG, WebP or SVG.';
      return;
    }
    change('art' + id, () => {
      const s = S.shirts.find((q) => q.uid === uid);
      if (!s) return;
      const was = s[f];
      s[f] = !was.art ? side(id, 60, 0, f === 'front' ? 10 : 8) : { ...was, art: id };
    });
    fields();
  };
  $(f + '-pick').onclick = () => $(f + '-file').click();
  $(f + '-file').onchange = (e) => {
    take(e.target.files[0]);
    e.target.value = '';
  };
  const d = $(f + '-drop');
  d.ondragover = (e) => {
    e.preventDefault();
    d.classList.add('over');
  };
  d.ondragleave = () => d.classList.remove('over');
  d.ondrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    $('up').classList.remove('over');
    d.classList.remove('over');
    take(e.dataTransfer.files[0]);
  };
  $(f + '-clear').onclick = () => {
    const d = cur()[f],
      back = d.art ? null : lastPrint(cur(), f);
    if (!d.art && !back) return;
    change('clear' + f, () => {
      cur()[f] = d.art ? { ...d, art: null, was: { ...d, was: undefined } } : back;
    });
    fields();
  };
  for (const p of ['size', 'x', 'y'])
    $(`${f}-${p}`).oninput = (e) => {
      change(f + p, () => {
        cur()[f][p] = +e.target.value;
      });
      reads();
    };
}
for (const [id, o] of [
  ['f-wash', { name: 'How washed', unit: '%' }],
  ['f-loops', { name: 'Times the loop plays' }],
  ['bt-size', { name: 'Width of the words', unit: '%' }],
  ['bt-op', { name: 'Opacity of the words', unit: '%' }],
  ['bt-y', { name: 'Words, up and down', unit: '%' }],
  ['bt-gap', { name: 'Letter spacing', unit: '%' }],
  ['f-loud', { name: 'Loudness', unit: '%', step: 5 }],
  ['f-speed', { name: 'Speed', unit: '%', step: 5 }],
  ['f-pause', { name: 'Pause on each shirt', unit: 's', step: 0.05, places: 2 }],
  ['f-swing', { name: 'Swing', unit: '%', step: 5 }],
  ['f-yaw', { name: 'Angle to the camera', unit: '\u00b0' }],
])
  numberBox($(id), o);
// the few words beside a slider's name, and every number box
function reads() {
  const s = cur();
  if (s)
    for (const f of ['front', 'back']) {
      const d = s[f];
      $(f + '-ox').value = d.x ? (d.x > 0 ? 'to the right' : 'to the left') : 'centred';
      $(f + '-oy').value = d.y < 0 ? 'above it' : '';
    }
  const y = S.text.y;
  $('o-bty').value = y === 50 ? 'middle' : y < 50 ? 'above the middle' : 'below the middle';
  numbers();
}
function fields() {
  const s = cur();
  if (s) {
    const i = S.shirts.indexOf(s);
    $('earlier').disabled = i === 0;
    $('later').disabled = i === S.shirts.length - 1;
    $('f-name').value = s.name;
    $('f-col').value = $('f-hex').value = s.col;
    $('f-washcol').value = $('f-washhex').value = s.washCol || fade(s.col);
    $('f-wash').value = s.wash;
    $('f-flip').checked = s.flip;
    $('cut-' + s.cut).checked = true;
    $('fin-' + s.fin).checked = true;
    $('l-wash').hidden = $('l-washcol').hidden = s.fin !== 'washed';
    for (const f of ['front', 'back']) {
      for (const p of ['size', 'x', 'y']) {
        $(`${f}-${p}`).value = s[f][p];
        $(`${f}-${p}`).disabled = !s[f].art;
      }
      {
        const off = !s[f].art && lastPrint(s, f);
        $(f + '-clear').disabled = !s[f].art && !off;
        $(f + '-clear').textContent = off ? 'Put the print back' : 'Remove';
      }
      $(f + '-pick').textContent = s[f].art ? 'Change artwork' : 'Add artwork';
    }
  }
  const low = S.swap ? 'front' : 'back';
  for (const f of ['front', 'back']) $(f + '-where').textContent = `${f === 'front' ? 'Front' : 'Back'}, ${f === low ? 'bottom' : 'top'} rail`;
  $('size-' + S.size).checked = true;
  if (S.q !== 1) S.q = $('q-2').disabled ? 1 : 2;
  $('q-' + S.q).checked = true;
  for (const q of [1, 2]) $('q-' + q + '-px').textContent = `${frameSize(q).width} x ${frameSize(q).height}`;
  for (const k in SIZES) $('size-' + k + '-px').textContent = `${SIZES[k].width * S.q} x ${SIZES[k].height * S.q}`;
  $(S.swap ? 'swap-back' : 'swap-front').checked = true;
  $('f-snd').checked = S.snd;
  $('snd-set').hidden = !S.snd;
  $('hear').hidden = !S.snd;
  $('snd-clear').hidden = !S.own;
  $('snd-name').textContent = S.own ? `${S.ownName}. It plays each time the hangers move.` : 'MP3 or WAV. It plays each time the hangers move.';
  frame();
  const T = S.text;
  $('bt-on').checked = T.on;
  $('bt-set').hidden = !T.on;
  if ($('bt-words').value !== T.words) $('bt-words').value = T.words;
  $('bt-font').value = T.own ? T.ownName : T.font;
  $('bt-own').textContent = T.own ? 'Change the font file' : 'Upload a font';
  $('bt-w' + T.weight).checked = true;
  $('bt-' + T.where).checked = true;
  for (const k of ['size', 'y', 'op', 'gap']) $('bt-' + k).value = T[k];
  $('bt-col').value = $('bt-hex').value = T.col;
  $('f-loops').value = S.loops;
  for (const k of ['speed', 'pause', 'swing', 'yaw', 'loud']) $('f-' + k).value = S[k];
  $('f-bg').value = $('f-bghex').value = S.bg;
  $('f-wood').value = $('f-woodhex').value = S.wood;
  reads();
}
const colour = (a, b, key, set) => {
  $(a).oninput = (e) => {
    $(b).value = e.target.value;
    change(key, () => set(e.target.value));
    if (key === 'col') fadeField();
  };
  $(b).oninput = (e) => {
    let v = e.target.value.trim();
    if (v[0] !== '#') v = '#' + v;
    if (!HEX.test(v)) return;
    $(a).value = v;
    change(key, () => set(v.toLowerCase()));
    if (key === 'col') fadeField();
  };
};
const fadeField = () => {
  const s = cur();
  if (!s.washCol) $('f-washcol').value = $('f-washhex').value = fade(s.col);
};
colour('f-col', 'f-hex', 'col', (v) => {
  cur().col = v;
});
colour('f-washcol', 'f-washhex', 'washcol', (v) => {
  cur().washCol = v;
});
colour('f-bg', 'f-bghex', 'bg', (v) => {
  S.bg = v;
});
colour('f-wood', 'f-woodhex', 'wood', (v) => {
  S.wood = v;
});
colour('bt-col', 'bt-hex', 'tcol', (v) => {
  S.text.col = v;
});
$('f-name').oninput = (e) => {
  change('name', () => {
    cur().name = e.target.value;
  });
  const b = $('rail').querySelector('[aria-pressed=true] span');
  if (b) b.textContent = e.target.value || 'Shirt';
};
$('f-wash').oninput = (e) => {
  change('wash', () => {
    cur().wash = +e.target.value;
  });
  numbers();
};
$('f-flip').onchange = (e) =>
  change(
    'flip',
    () => {
      cur().flip = e.target.checked;
    },
    'now',
  );
for (const c of ['drop', 'boxy'])
  $('cut-' + c).onchange = () =>
    change(
      'cut',
      () => {
        cur().cut = c;
      },
      'now',
    );
for (const c of ['plain', 'washed'])
  $('fin-' + c).onchange = () => {
    change('fin', () => {
      cur().fin = c;
    });
    fields();
  };
for (const k of ['speed', 'pause', 'swing', 'yaw'])
  $('f-' + k).oninput = (e) => {
    change(
      k,
      () => {
        S[k] = +e.target.value;
      },
      true,
    );
    reads();
  };
$('sizes').innerHTML = Object.entries(SIZES)
  .map(
    ([k, z]) =>
      `<input type="radio" name="size" id="size-${k}" value="${k}"><label for="size-${k}"><span>${z.name}<small id="size-${k}-px"></small></span></label>`,
  )
  .join('');
// which of the two this browser can make; where times two is out of reach, times one is used and the reason is on the page
async function able() {
  const [one, two] = await Promise.all([canExport(frameSize(1)), canExport(frameSize(2))]);
  $('q-2').disabled = !two;
  $('q-say').textContent = two || !one ? '' : 'This browser can only make times one. Chrome on a computer can usually make times two.';
  if (!two && one && S.q !== 1) {
    S.q = 1;
    paint();
    fields();
  }
  encodes = one || two;
  facts();
  say();
}
function frame() {
  const z = shape(),
    s = document.querySelector('.show');
  s.style.setProperty('--ar', (z.width / z.height).toFixed(4));
  s.classList.toggle('wide', z.width > z.height);
  still = 0;
}
for (const k in SIZES)
  $('size-' + k).onchange = () => {
    change(
      'size',
      () => {
        S.size = k;
      },
      'now',
    );
    fields();
    able();
  };
for (const q of [1, 2])
  $('q-' + q).onchange = () => {
    change('q', () => {
      S.q = q;
    });
    fields();
    able();
  };
for (const v of ['front', 'back'])
  $('swap-' + v).onchange = () => {
    change(
      'swap',
      () => {
        S.swap = v === 'back';
      },
      'now',
    );
    fields();
  };
$('f-snd').onchange = (e) => {
  change('snd', () => {
    S.snd = e.target.checked;
  });
  fields();
  hear(S.snd && wants);
};
$('f-loud').oninput = (e) => {
  change('loud', () => {
    S.loud = +e.target.value;
  });
  reads();
  tuneSoon();
};
// words behind the shirts
$('fonts').innerHTML = FONTS.map((f) => `<option value="${f}"></option>`).join('');
const text = (key, fn) => {
  change(key, () => fn(S.text));
  reads();
};
$('bt-on').onchange = (e) => {
  change('texton', () => {
    S.text.on = e.target.checked;
  });
  fields();
  if (e.target.checked) $('bt-words').focus();
};
$('bt-words').oninput = (e) =>
  text('words', (T) => {
    T.words = e.target.value;
  });
let fontSoon = 0;
$('bt-font').oninput = (e) => {
  const v = e.target.value.trim();
  clearTimeout(fontSoon);
  fontSoon = setTimeout(
    () => {
      if (!v || (v === S.text.font && !S.text.own)) return;
      text('font', (T) => {
        T.font = v;
        T.own = null;
        T.ownName = '';
      });
      $('bt-own').textContent = 'Upload a font';
    },
    FONTS.includes(v) ? 0 : 700,
  );
};
for (const w of [400, 700, 900])
  $('bt-w' + w).onchange = () =>
    text('weight', (T) => {
      T.weight = w;
    });
for (const w of ['once', 'rails', 'all'])
  $('bt-' + w).onchange = () =>
    text('where', (T) => {
      T.where = w;
    });
for (const [id, k] of [
  ['size', 'tsize'],
  ['y', 'ty'],
  ['op', 'top'],
  ['gap', 'tgap'],
])
  $('bt-' + id).oninput = (e) =>
    text(k, (T) => {
      T[id] = +e.target.value;
    });
$('bt-own').onclick = () => $('bt-file').click();
$('bt-file').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const id = newId();
  arts.set(id, { blob: f, mine: true, wait: Promise.resolve() });
  if (!(await fontFor({ own: id }, f))) {
    $('bt-say').textContent = 'That font file could not be read. Use a TTF, OTF, WOFF or WOFF2.';
    return;
  }
  text('ownfont', (T) => {
    T.own = id;
    T.ownName = f.name.replace(/\.[a-z0-9]+$/i, '');
  });
  fields();
};
$('f-loops').oninput = (e) => {
  change('loops', () => {
    S.loops = +e.target.value;
  });
  reads();
  facts();
};
async function takeSound(file) {
  const id = newId();
  arts.set(id, { blob: file, mine: true, wait: Promise.resolve() });
  const was = S.own;
  S.own = id;
  let ok = false;
  try {
    ok = !!(await ownSound());
  } catch (e) {
    console.warn(e);
  }
  S.own = was;
  if (!ok) {
    $('snd-name').textContent = 'That sound could not be read. Use an MP3 or a WAV.';
    return;
  }
  change('own', () => {
    S.own = id;
    S.ownName = file.name || 'Your sound';
    S.snd = true;
  });
  fields();
  tuneSoon();
}
$('snd-pick').onclick = () => $('snd-file').click();
$('snd-file').onchange = (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f) takeSound(f);
};
$('snd-clear').onclick = () => {
  change('own', () => {
    S.own = null;
    S.ownName = '';
  });
  fields();
  tuneSoon();
};
$('play').onclick = () => {
  const w = wants;
  playing = !playing;
  still = 0;
  slow = 24;
  $('play').textContent = playing ? 'Pause' : 'Play';
  hear(w);
};
$('time').oninput = (e) => {
  if (!stage) return;
  seek((e.target.value / 1000) * stage.length);
  clockBox.sync(true);
};

// ---- remembering the set-up in this browser ----
const db = () =>
  new Promise((ok, no) => {
    const r = indexedDB.open('shirts-on-a-rail', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
let keepSoon = 0;
function keep() {
  if (ONE) return;
  clearTimeout(keepSoon);
  keepSoon = setTimeout(async () => {
    try {
      const used = new Set([...past.slice(-10), JSON.stringify(S)].flatMap((j) => j.match(/"(art|own)":"u[^"]+"/g) || []).map((q) => q.slice(7, -1))),
        pics = {};
      for (const id of used) {
        const a = arts.get(id);
        if (a && a.blob) pics[id] = a.blob;
      }
      const d = await db(),
        x = d.transaction('kv', 'readwrite');
      x.objectStore('kv').put({ S: copy(S), pics }, 'last');
      x.oncomplete = () => d.close();
    } catch {
      /* not kept in this browser */
    }
  }, 700);
}
const kept = async () => {
  try {
    const d = await db();
    return await new Promise((ok) => {
      const r = d.transaction('kv').objectStore('kv').get('last');
      r.onsuccess = () => {
        d.close();
        ok(r.result);
      };
      r.onerror = () => ok(null);
    });
  } catch {
    return null;
  }
};
// The address with #download at the end: the shirts in shirts.js, made at times two and downloaded with no press. #download=x: the same at times one, for X. What is kept in this browser is neither used nor changed.
const ONE = /^#download/.test(self.location?.hash || ''),
  FOR_X = /^#download=x$/.test(self.location?.hash || '');
addEventListener('hashchange', () => {
  if (/^#download/.test(location.hash)) location.reload();
});
async function straight() {
  while (!broken && $('make').disabled && encodes !== false) await pause(200);
  if (broken || encodes === false) return;
  await $('make').onclick();
  if (video && !stale) await $('save').onclick();
}
async function start() {
  if (FOR_X) S.q = 1;
  const old = await Promise.race([kept(), new Promise((r) => setTimeout(r, 1500, null))]);
  if (old && old.pics) for (const id in old.pics) arts.set(id, { blob: old.pics[id], mine: true });
  const s = ONE ? null : old && old.S;
  if (s && Array.isArray(s.shirts)) {
    S = { ...fresh(), ...s };
    for (const q of S.shirts) for (const f of ['front', 'back']) if (/^u/.test(q[f].art || '') && !arts.has(q[f].art)) q[f].art = null;
    if (S.own && !arts.has(S.own)) S.own = null;
    S.text = { ...fresh().text, ...S.text };
    if (S.text.own && !arts.has(S.text.own)) S.text.own = null;
    if (!SIZES[S.size]) S.size = 'portrait';
  }
  const plain = (a) =>
      JSON.stringify(a.map(({ uid, name, cut, col, fin, flip, front, back }) => [uid, name, cut, col, fin, flip, front.art, back.art])),
    left = s && plain(S.shirts) !== plain(fresh().shirts); // says so when the rail is not the one in shirts.js
  $('left-row').hidden = !left;
  $('left-say').textContent = `The rail is as you left it, with ${S.shirts.length} ${S.shirts.length === 1 ? 'shirt' : 'shirts'}.`;
  $('play').textContent = playing ? 'Pause' : 'Play';
  chips();
  fields();
  swatches();
  await new Promise((r) => setTimeout(r, 30)); // let the page show first
  try {
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no webgl2');
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      stopped('context lost');
      $('wait').textContent = 'The graphics card stopped. Reload the page.';
    });
    R = new Renderer(gl, { hanger: buildHanger(0.011), rail: buildRail(0.011) }, makeFabric(), { shadow: 2048 });
    stage = new Stage(R);
    let due = 0;
    cloth = new ClothRuns((big) => {
      if (big) still = 0;
      if (!due)
        due = setTimeout(
          () => {
            due = 0;
            say();
          },
          big ? 0 : 200,
        );
    });
    await Promise.race([
      Promise.all(
        S.shirts
          .flatMap((q) => [q.front.art, q.back.art])
          .filter(Boolean)
          .map((id) => load(id).wait),
      ),
      pause(3000),
    ]);
    paint();
    hang();
    t = 0;
    last = performance.now();
    requestAnimationFrame(tick);
    await able();
    if (ONE) straight();
  } catch (e) {
    stopped(e);
  }
}
start();
