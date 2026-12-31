// Turns drawn pixels (RGBA, bottom row first, as WebGL hands them over) into the video's own colour format:
// I420, BT.709, limited range. Doing it here keeps the colours the same in every browser.
export const i420Size = (w, h) => (w * h * 3) / 2;
export function toI420(rgba, w, h, out = new Uint8Array(i420Size(w, h))) {
  const cw = w >> 1,
    uo = w * h,
    vo = uo + cw * (h >> 1);
  for (let y = 0; y < h; y += 2) {
    const r0 = (h - 1 - y) * w * 4,
      r1 = r0 - w * 4,
      y0 = y * w,
      y1 = y0 + w,
      c = (y >> 1) * cw;
    for (let x = 0; x < w; x += 2) {
      const a = r0 + x * 4,
        b = r1 + x * 4;
      const R0 = rgba[a],
        G0 = rgba[a + 1],
        B0 = rgba[a + 2],
        R1 = rgba[a + 4],
        G1 = rgba[a + 5],
        B1 = rgba[a + 6];
      const R2 = rgba[b],
        G2 = rgba[b + 1],
        B2 = rgba[b + 2],
        R3 = rgba[b + 4],
        G3 = rgba[b + 5],
        B3 = rgba[b + 6];
      out[y0 + x] = 16.5 + 0.182586 * R0 + 0.614231 * G0 + 0.062007 * B0;
      out[y0 + x + 1] = 16.5 + 0.182586 * R1 + 0.614231 * G1 + 0.062007 * B1;
      out[y1 + x] = 16.5 + 0.182586 * R2 + 0.614231 * G2 + 0.062007 * B2;
      out[y1 + x + 1] = 16.5 + 0.182586 * R3 + 0.614231 * G3 + 0.062007 * B3;
      const R = (R0 + R1 + R2 + R3) / 4,
        G = (G0 + G1 + G2 + G3) / 4,
        B = (B0 + B1 + B2 + B3) / 4,
        k = c + (x >> 1);
      out[uo + k] = 128.5 - 0.100644 * R - 0.338572 * G + 0.439216 * B;
      out[vo + k] = 128.5 + 0.439216 * R - 0.398942 * G - 0.040274 * B;
    }
  }
  return out;
}
