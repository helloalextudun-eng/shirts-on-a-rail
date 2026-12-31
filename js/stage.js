import { skinFrame } from './mesh.js';
import { poseAt, schedule, SIZES } from './motion.js';
import { UNIT } from './sim.js';
// Puts the simulated shirts on the two rails for any moment of the video.
const DROP = 0.086; // metres from the top of each half down to its rail
export class Stage {
  constructor(R) {
    this.R = R;
    this.pool = [];
    this.bg = '#c9c7cb';
    this.size = SIZES.portrait;
  }
  // rows: [[card, ...], [card, ...]] top and bottom; card = { mesh, skin, sim, path, look }
  set({ rows, m, flips }) {
    this.rows = rows;
    this.m = m;
    Object.assign(this, schedule(m, flips));
  }
  items(t, dt, ratio) {
    const out = [],
      w = this.size.w,
      half = w / 2 + 0.6,
      H = w * ratio;
    let used = 0;
    this.rows.forEach((row, ri) => {
      const y = H / 2 - (ri * H) / 2 - DROP;
      row.forEach((c, k) => {
        if (!c.sim) return;
        const S = c.sim;
        const laps = Math.ceil((S.T1 - S.T0) / this.length) + 1;
        for (let lap = -laps; lap <= laps; lap++) {
          const tl = t - this.at[k] - lap * this.length;
          if (tl < S.T0 || tl > S.T1) continue;
          const A = poseAt(c.path, tl, y),
            B = poseAt(c.path, tl + dt, y);
          if (Math.min(Math.abs(A.x), Math.abs(B.x)) > half) continue;
          let b = this.pool[used];
          if (!b || b.mesh !== c.mesh) {
            if (b) this.R.gl.deleteTexture(b.t);
            b = this.pool[used] = { mesh: c.mesh, ...this.R.body(c.mesh) };
          }
          used++;
          skinFrame(c.skin, this.sample(S, tl, c.path), b.data, 0);
          skinFrame(c.skin, this.sample(S, tl + dt, c.path), b.data, b.data.length / 2);
          this.R.upload(b);
          out.push({ mesh: c.mesh, body: b, off: [0, y, 0], hanger: [A, B], look: c.look });
        }
      });
    });
    return out;
  }
  sample(S, t, p) {
    const u = Math.max(0, Math.min(S.N - 1e-6, (t - S.T0) * S.fps)),
      i = Math.floor(u),
      f = u - i,
      m = S.n * 3,
      o = S.tmp || (S.tmp = new Float32Array(m)),
      a = i * m,
      b = a + m,
      B = S.buf;
    for (let k = 0; k < m; k++) o[k] = (B[a + k] + (B[b + k] - B[a + k]) * f) * UNIT;
    const x = poseAt(p, S.T0 + i / S.fps).x * (1 - f) + poseAt(p, S.T0 + (i + 1) / S.fps).x * f;
    for (let k = 0; k < m; k += 3) o[k] += x;
    return o;
  }
  draw(t, opt) {
    const ratio = opt.height / opt.width,
      H = this.size.w * ratio,
      dt = opt.shutter ?? 1 / 110;
    this.R.draw(
      {
        items: this.items(t, dt, ratio),
        rails: [H / 2 - DROP, -DROP],
        view: { w: opt.vw || this.size.w, cx: opt.cx || 0, cy: opt.cy || 0, dist: 5.6 },
        bg: this.bg,
        wood: this.wood,
        ink: this.ink,
      },
      opt,
    );
  }
}
