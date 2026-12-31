import { toI420, i420Size } from './yuv.js';
import { mp4 } from './mp4.js';
// Draws the whole video one frame at a time and encodes it, with its sound. However slow the computer is, no frame is skipped.
export const FPS_OUT = 30;
const rest = () =>
  new Promise((r) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      r();
    };
    c.port2.postMessage(0);
  });
const bytes = (d) =>
  d instanceof ArrayBuffer ? new Uint8Array(d.slice(0)) : new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));

// H.264 set-ups to try, best first
async function choices({ width, height }) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return [];
  const out = [];
  const big = width * height > 1920 * 1088,
    bitrate = Math.round(width * height * (big ? 2.7 : 6.5)); // times two needs a higher H.264 level. Twice this bitrate made files twice as heavy that looked the same (50.6 dB against 51.5 from the untouched frames)
  for (const hardwareAcceleration of ['no-preference', 'prefer-software'])
    for (const codec of big
      ? ['avc1.640033', 'avc1.640034', 'avc1.4d0033', 'avc1.42e033', 'avc1.420034']
      : ['avc1.640028', 'avc1.64002a', 'avc1.4d0028', 'avc1.42e028', 'avc1.42002a']) {
      const c = {
        codec,
        width,
        height,
        framerate: FPS_OUT,
        bitrate,
        bitrateMode: 'variable',
        latencyMode: 'quality',
        hardwareAcceleration,
        avc: { format: 'avc' },
      };
      try {
        if ((await VideoEncoder.isConfigSupported(c)).supported) out.push(c);
      } catch {
        /* not known here */
      }
    }
  return out;
}
export const canExport = async (size) => (await choices(size)).length > 0;
const within = (p, ms) => {
  let t;
  return Promise.race([
    p,
    new Promise((_, no) => {
      t = setTimeout(() => no(new Error('encoder stopped answering')), ms);
    }),
  ]).finally(() => clearTimeout(t));
};
// Some browsers say yes to a set-up and then cannot use it. Three plain frames at the real size show that in a moment, before the long drawing starts.
async function works(config) {
  const { width: W, height: H } = config;
  let n = 0,
    head = false,
    bad = null;
  const enc = new VideoEncoder({
    output(c, meta) {
      n++;
      if (meta && meta.decoderConfig && meta.decoderConfig.description) head = true;
    },
    error(e) {
      bad = e;
    },
  });
  try {
    enc.configure(config);
    const px = new Uint8Array(i420Size(W, H)).fill(128);
    for (let i = 0; i < 3; i++) {
      const f = new VideoFrame(px, {
        format: 'I420',
        codedWidth: W,
        codedHeight: H,
        timestamp: Math.round((i * 1e6) / FPS_OUT),
        duration: Math.round(1e6 / FPS_OUT),
        colorSpace: BT709,
      });
      enc.encode(f, { keyFrame: !i });
      f.close();
    }
    await within(enc.flush(), 10000);
    if (bad) throw bad;
    return n === 3 && head;
  } catch (e) {
    console.warn('not usable', config.codec, config.hardwareAcceleration, width(config), e);
    return /stopped answering/.test(e.message) ? null : false;
  } finally {
    if (enc.state !== 'closed') enc.close();
  }
}
const width = (c) => c.width + ' x ' + c.height,
  BT709 = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };

// AAC sound, or null where the browser cannot make it
const AAC = { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 };
export async function canSound() {
  try {
    return typeof AudioEncoder !== 'undefined' && (await AudioEncoder.isConfigSupported(AAC)).supported;
  } catch {
    return false;
  }
}
async function encodeSound([L, R]) {
  if (!(await canSound())) return null;
  const samples = [];
  let config = null,
    bad = null;
  const enc = new AudioEncoder({
    output(c, meta) {
      const data = new Uint8Array(c.byteLength);
      c.copyTo(data);
      samples.push({ data });
      const d = meta && meta.decoderConfig && meta.decoderConfig.description;
      if (d && !config) config = bytes(d);
    },
    error(e) {
      bad = e;
    },
  });
  try {
    enc.configure(AAC);
    const step = 4096;
    for (let i = 0; i < L.length; i += step) {
      const n = Math.min(step, L.length - i),
        data = new Float32Array(n * 2);
      data.set(L.subarray(i, i + n));
      data.set(R.subarray(i, i + n), n);
      const a = new AudioData({
        format: 'f32-planar',
        sampleRate: 48000,
        numberOfFrames: n,
        numberOfChannels: 2,
        timestamp: Math.round((i / 48000) * 1e6),
        data,
      });
      enc.encode(a);
      a.close();
    }
    await enc.flush();
    if (bad || !samples.length) return null;
    return { rate: 48000, channels: 2, bitrate: AAC.bitrate, config: config || Uint8Array.of(0x11, 0x90), samples };
  } catch (e) {
    console.warn('sound', e);
    return null;
  } finally {
    if (enc.state !== 'closed') enc.close();
  }
}

export async function makeVideo({ stage, gl, canvas, size, sound = null, loops = 1, samples = 24, progress, stopped }) {
  const list = await choices(size);
  if (!list.length) throw new Error('no-h264');
  const audio = sound
    ? await encodeSound(
        sound.map((a) => {
          const o = new Float32Array(a.length * loops);
          for (let i = 0; i < loops; i++) o.set(a, i * a.length);
          return o;
        }),
      )
    : null;
  let last,
    failed = 0,
    hung = 0; // a set-up that fails half way costs a whole drawing, so only one more is tried
  for (const config of list) {
    const ok = await works(config);
    if (!ok) {
      last = new Error('encoder not usable');
      if (ok === null && ++hung > 1) break;
      if (stopped && stopped()) throw new Error('stopped');
      continue;
    }
    try {
      return { blob: await attempt(config), silent: !!sound && !audio };
    } catch (e) {
      if (e.message === 'stopped' || e.message === 'lost' || ++failed > 1) throw e;
      last = e;
      console.warn(config.codec, config.hardwareAcceleration, e);
    }
  }
  throw last;

  async function attempt(config) {
    const { width: W, height: H } = size,
      fps = FPS_OUT,
      total = Math.round(stage.length * fps),
      step = 1e6 / fps;
    const chunks = [];
    let avcc = null,
      bad = null;
    const enc = new VideoEncoder({
      output(c, meta) {
        const data = new Uint8Array(c.byteLength);
        c.copyTo(data);
        chunks.push({ data, key: c.type === 'key', pts: c.timestamp });
        const d = meta && meta.decoderConfig && meta.decoderConfig.description;
        if (d && !avcc) avcc = bytes(d);
      },
      error(e) {
        bad = e;
      },
    });
    try {
      enc.configure(config);
      canvas.width = W;
      canvas.height = H;
      const px = new Uint8Array(W * H * 4);
      for (let i = 0; i < total; i++) {
        if (stopped && stopped()) throw new Error('stopped');
        if (gl.isContextLost()) throw new Error('lost');
        if (bad) throw bad;
        stage.draw((i / total) * stage.length, { width: W, height: H, samples });
        gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const f = new VideoFrame(toI420(px, W, H, new Uint8Array(i420Size(W, H))), {
          format: 'I420',
          codedWidth: W,
          codedHeight: H,
          timestamp: Math.round(i * step),
          duration: Math.round(step),
          colorSpace: BT709,
        });
        enc.encode(f, { keyFrame: i % (fps * 2) === 0 });
        f.close();
        progress && progress((i + 1) / total);
        await rest();
        let queue = enc.encodeQueueSize,
          moved = performance.now(); // wait for the encoder to catch up, but not for ever
        for (let k = 0; enc.encodeQueueSize > 6 && !bad; k++) {
          if (stopped && stopped()) throw new Error('stopped');
          if (enc.encodeQueueSize < queue) {
            queue = enc.encodeQueueSize;
            moved = performance.now();
          } else if (performance.now() - moved > 30000) throw new Error('encoder stopped answering');
          await (k < 50 ? rest() : new Promise((r) => setTimeout(r, 4)));
        }
      }
      await within(enc.flush(), 90000);
      if (bad) throw bad;
      if (!avcc || chunks.length !== total) throw new Error('encoder returned ' + chunks.length + ' of ' + total);
      // the picture ends where it began, so playing it again is the same frames once more
      const all = Array.from({ length: loops }, (_, k) => chunks.map((c) => ({ ...c, pts: c.pts + Math.round(k * total * step) }))).flat();
      return new Blob(mp4({ width: W, height: H, fps, avcc, samples: all, audio }), { type: 'video/mp4' });
    } finally {
      if (enc.state !== 'closed') enc.close();
    }
  }
}
