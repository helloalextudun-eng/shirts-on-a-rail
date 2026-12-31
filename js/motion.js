// How the hangers travel. Everything here is a plain function of time, so a video comes out the same every time it is made.
// About 1.5 s of travel and 0.45 s of rest: soft start, fast middle, soft landing.

export const TURN = 1.1167; // how much longer a shirt stays when it turns round
// The movement for a set of controls: speed and swing in %, pause in seconds, yaw in degrees. The files in the cloth folder were made for these numbers. Change one and every movement is worked out again in the browser.
export const STANDARD = { speed: 100, pause: 0.45, swing: 100, yaw: 29 };
export const moveOf = (s, gap) => ({
  travel: (1.45 * 100) / s.speed,
  rest: s.pause,
  turnRest: s.pause + TURN,
  gap,
  yaw: (s.yaw * Math.PI) / 180,
  swing: (0.12 * s.swing) / 100,
  trail: 0.42 * (0.4 + (0.6 * s.swing) / 100),
});
export const DEFAULTS = moveOf(STANDARD, 1.26);

function bezier(x1, y1, x2, y2) {
  const f = (a, b, s) => 3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      f(x1, x2, m) < x ? (lo = m) : (hi = m);
    }
    return f(y1, y2, (lo + hi) / 2);
  };
}
const ease = bezier(0.57, 0, 0.42, 1),
  spin = bezier(0.42, 0, 0.42, 1);

export const restOf = (m, flip) => (flip ? m.turnRest : m.rest);
// The shapes the video can take. w: metres across the picture. stops: how many steps from the middle to out of sight,
// so 1 shows one shirt a rail at rest, and 2 shows three.
export const SIZES = {
  portrait: { name: 'Portrait post', width: 1080, height: 1440, w: 1.575, gap: 1.26, stops: 1 },
  feed: { name: 'Portrait 4:5', width: 1080, height: 1350, w: 1.68, gap: 1.26, stops: 1 },
  square: { name: 'Square', width: 1080, height: 1080, w: 2.08, gap: 1.56, stops: 1 },
  story: { name: 'Story or reel', width: 1080, height: 1920, w: 1.3, gap: 1.26, stops: 1 },
  landscape: { name: 'Landscape', width: 1920, height: 1080, w: 3.7, gap: 1.22, stops: 2 },
};
// one shirt's own clock: 0 is the moment it comes to rest in the middle.
// rests: how long the rail stands still at each stop this shirt makes, the middle one in the middle
export function slide(t, m, rests) {
  const c = (rests.length - 1) / 2;
  let a = 0,
    k = c;
  if (t >= 0) {
    for (; k < rests.length; k++) {
      if (t <= a + rests[k]) return k - c;
      a += rests[k];
      if (t < a + m.travel) return k - c + ease((t - a) / m.travel);
      a += m.travel;
    }
    return c + 1;
  }
  for (; k >= 0; k--) {
    if (t >= a - m.travel) return k - c - 1 + ease(1 + (t - a) / m.travel);
    a -= m.travel;
    if (k === 0) return -c - 1;
    a -= rests[k - 1];
    if (t >= a) return k - c - 1;
  }
  return -c - 1;
}

// The hanger on its own: slides, rocks on the hook, and turns round if this shirt shows its other side.
// side 0 hangs front out, side 1 back out. seed gives each shirt a slightly different angle.
export function path(m, { dir, side = 0, flip = false, seed = 0, rests }, dt = 1 / 960) {
  if (!rests) rests = [restOf(m, flip)];
  const c = (rests.length - 1) / 2,
    sum = (a) => a.reduce((p, q) => p + q, 0),
    from = -(c + 1) * m.travel - sum(rests.slice(0, c)) - 0.05,
    to = sum(rests.slice(c)) + (c + 1) * m.travel + 0.1,
    n = Math.round((to - from) / dt),
    out = new Float64Array((n + 2) * 3);
  const x = (t) => dir * m.gap * slide(t, m, rests),
    g = 9.81,
    L = 0.42,
    lean = [0, 0.05, -0.045, 0.025][seed % 4];
  let a = 0,
    w = 0,
    tw = 0,
    tv = 0; // rocking and twisting on the hook: angle, speed
  for (let i = 0; i <= n + 1; i++) {
    const t = from + i * dt,
      e = 2e-3,
      acc = (x(t + e) - 2 * x(t) + x(t - e)) / (e * e);
    w += (-(g / L) * a - 3.2 * w - (acc * m.swing) / L) * dt;
    a += w * dt;
    tv += (-26 * tw - 4.2 * tv + acc * m.swing * 0.9) * dt;
    tw += tv * dt;
    let yaw = m.yaw + lean + side * Math.PI + tw * 0.5;
    if (flip) yaw -= dir * -1 * Math.PI * spin((t + 0.1) / 1.4);
    out[3 * i] = x(t);
    out[3 * i + 1] = yaw;
    out[3 * i + 2] = a;
  }
  return { data: out, n: n + 1, from, to, dt };
}
export function poseAt(p, t, y = 0) {
  const u = Math.max(0, Math.min(p.n - 1e-6, (t - p.from) / p.dt)),
    i = Math.floor(u),
    f = u - i,
    d = p.data,
    g = (k) => d[3 * i + k] * (1 - f) + d[3 * i + 3 + k] * f;
  return { x: g(0), y, z: 0, yaw: g(1), roll: g(2) };
}

// The whole video: when each shirt comes to rest in the middle. flips[k] = true if shirt k turns round.
export function schedule(m, flips) {
  const rests = flips.map((f) => restOf(m, f)),
    at = [];
  let t = flips[0] ? -0.03 : -rests[0] * 0.5; // open on the first shirt, already in the middle, and before it starts to turn
  rests.forEach((r) => {
    at.push(t);
    t += r + m.travel;
  });
  return { at, rests, length: t - at[0] };
}
// what each stop's pause is for shirt k: the rail waits for whichever shirt is in the middle
export const restsFor = (rests, k, stops) =>
  Array.from({ length: 2 * stops - 1 }, (_, i) => rests[(((k + i - stops + 1) % rests.length) + rests.length) % rests.length]);
