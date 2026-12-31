// Packs encoded H.264 frames, and AAC sound if there is any, into an MP4 that Instagram and phones accept (index first, BT.709 colour).
// video: { width, height, fps, avcc (Uint8Array), samples: [{ data, key, pts }] in the order they were encoded, pts in microseconds }
// audio: { rate, channels, config (Uint8Array), bitrate, samples: [{ data }] }, 1024 sound samples each
const enc = new TextEncoder(),
  S = (s) => enc.encode(s);
const u8 = (...a) => Uint8Array.from(a),
  u16 = (...a) => Uint8Array.from(a.flatMap((v) => [(v >> 8) & 255, v & 255]));
const u32 = (...a) => {
  const o = new Uint8Array(a.length * 4),
    d = new DataView(o.buffer);
  a.forEach((v, i) => d.setUint32(i * 4, v >>> 0));
  return o;
};
const join = (parts) => {
  const n = parts.reduce((s, p) => s + p.length, 0),
    o = new Uint8Array(n);
  let i = 0;
  for (const p of parts) {
    o.set(p, i);
    i += p.length;
  }
  return o;
};
const box = (type, ...parts) => {
  const b = join(parts);
  return join([u32(b.length + 8), S(type), b]);
};
const full = (type, version, flags, ...parts) => box(type, u32((version << 24) | flags), ...parts);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

export function mp4({ width, height, fps, avcc, samples, audio }) {
  const SCALE = 30000,
    step = Math.round(SCALE / fps),
    n = samples.length,
    dur = n * step,
    ms = Math.round((dur / SCALE) * 1000);
  const pts = samples.map((s) => Math.round((s.pts * SCALE) / 1e6 / step) * step),
    lag = Math.max(0, ...pts.map((p, i) => i * step - p));
  const shift = pts.map((p, i) => p + lag - i * step),
    reordered = shift.some((v) => v);
  const runs = [];
  for (const v of shift) {
    const r = runs[runs.length - 1];
    r && r[1] === v ? r[0]++ : runs.push([1, v]);
  }
  const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
  const tracks = [{ id: 1, scale: SCALE, list: samples, step, each: Math.max(1, Math.round(fps / 2)) }];
  if (audio) tracks.push({ id: 2, scale: audio.rate, list: audio.samples, step: 1024, each: Math.max(1, Math.round(audio.rate / 2 / 1024)) });
  // half a second of picture, half a second of sound, and so on
  const data = [];
  let at = 0;
  for (const t of tracks) t.chunks = [];
  for (let k = 0; tracks.some((t) => k * t.each < t.list.length); k++)
    for (const t of tracks) {
      const part = t.list.slice(k * t.each, (k + 1) * t.each);
      if (!part.length) continue;
      t.chunks.push([at, part.length]);
      for (const s of part) {
        data.push(s.data);
        at += s.data.length;
      }
    }
  const stbl = (t, base, entry, extra = []) => {
    const stsc = [];
    t.chunks.forEach(([, c], i) => {
      if (!i || c !== t.chunks[i - 1][1]) stsc.push(i + 1, c, 1);
    });
    return box(
      'stbl',
      full('stsd', 0, 0, u32(1), entry),
      full('stts', 0, 0, u32(1, t.list.length, t.step)),
      ...extra,
      full('stsc', 0, 0, u32(stsc.length / 3, ...stsc)),
      full('stsz', 0, 0, u32(0, t.list.length, ...t.list.map((s) => s.data.length))),
      full('stco', 0, 0, u32(t.chunks.length, ...t.chunks.map((c) => c[0] + base))),
    );
  };
  const trak = (t, w, h, sound, handler, name, head, table, skip) =>
    box(
      'trak',
      full('tkhd', 0, 3, u32(0, 0, t.id, 0, ms, 0, 0), u16(0, sound ? 1 : 0, sound ? 0x100 : 0, 0), MATRIX, u32(w * 65536, h * 65536)),
      ...(skip || sound ? [box('edts', full('elst', 0, 0, u32(1, ms, skip, 0x10000)))] : []),
      box(
        'mdia',
        full('mdhd', 0, 0, u32(0, 0, t.scale, t.list.length * t.step), u16(0x55c4, 0)),
        full('hdlr', 0, 0, u32(0), S(handler), new Uint8Array(12), S(name + '\0')),
        box('minf', head, box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), table),
      ),
    );
  const avc1 = box(
    'avc1',
    new Uint8Array(6),
    u16(1),
    new Uint8Array(16),
    u16(width, height),
    u32(0x480000, 0x480000, 0),
    u16(1),
    new Uint8Array(32),
    u16(24, 0xffff),
    box('avcC', avcc),
    box('colr', S('nclx'), u16(1, 1, 1), u8(0)),
    box('pasp', u32(1, 1)),
  );
  const moov = (base) => {
    const parts = [
      full('mvhd', 0, 0, u32(0, 0, 1000, ms, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, new Uint8Array(24), u32(tracks.length + 1)),
      trak(
        tracks[0],
        width,
        height,
        false,
        'vide',
        'Video',
        full('vmhd', 0, 1, new Uint8Array(8)),
        stbl(tracks[0], base, avc1, [
          ...(reordered ? [full('ctts', 0, 0, u32(runs.length, ...runs.flat()))] : []),
          ...(keys.length < n ? [full('stss', 0, 0, u32(keys.length, ...keys))] : []),
        ]),
        lag,
      ),
    ];
    if (audio) {
      const c = audio.config,
        br = audio.bitrate || 192000,
        dsi = join([u8(5, c.length), c]),
        dcd = join([u8(4, 13 + dsi.length, 0x40, 0x15, 0, 0, 0), u32(br, br), dsi]),
        es = join([u8(3, 3 + dcd.length + 3), u16(2), u8(0), dcd, u8(6, 1, 2)]);
      parts.push(
        trak(
          tracks[1],
          0,
          0,
          true,
          'soun',
          'Sound',
          full('smhd', 0, 0, u32(0)),
          stbl(
            tracks[1],
            base,
            box('mp4a', new Uint8Array(6), u16(1), new Uint8Array(8), u16(audio.channels, 16, 0, 0), u32(audio.rate * 65536), full('esds', 0, 0, es)),
          ),
          0,
        ),
      );
    }
    return box('moov', ...parts);
  };
  const ftyp = box('ftyp', S('isom'), u32(512), S('isomiso2avc1mp41')),
    head = ftyp.length + moov(0).length;
  return [ftyp, moov(head + 8), u32(at + 8), S('mdat'), ...data];
}
