// Gets a photo ready for reading words: gray, even light, straight. Works on plain arrays, so it can be tested.

/** Gray values from red, green, blue and alpha. */
export function gray(rgba, w, h) {
  const out = new Uint8ClampedArray(w * h);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) out[i] = 0.3 * rgba[p] + 0.59 * rgba[p + 1] + 0.11 * rgba[p + 2];
  return out;
}
/** Average light around each spot. */
function around(g, w, h, r) {
  const sum = new Float64Array((w + 1) * (h + 1)), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) { row += g[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    out[y * w + x] = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  }
  return out;
}
/** Evens out the light, so a shadow does not turn into ink. Paper ends up near white and print near black. */
export function even(g, w, h) {
  const soft = around(g, w, h, 1), light = around(g, w, h, Math.round(Math.min(w, h) / 24)), out = new Uint8ClampedArray(w * h);
  for (let i = 0; i < out.length; i++) out[i] = (255 * (soft[i] / Math.max(1, light[i]) - 0.45)) / 0.5;
  return out;
}
/** Black where there is ink and white everywhere else. */
export const ink = (e, cut = 200) => e.map((v) => (v < cut ? 0 : 255));
/** The tilt of the text in degrees. At the right angle, ink falls into full rows and empty rows. */
export function tilt(bw, w, h, limit = 32) {
  const pts = [], step = Math.max(1, Math.round(w / 500));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (!bw[y * w + x]) pts.push(x - w / 2, y - h / 2);
  const score = (deg) => {
    const a = (deg * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a), rows = new Float64Array(Math.ceil(Math.hypot(w, h) / (2 * step)) + 4), mid = rows.length / 2;
    for (let i = 0; i < pts.length; i += 2) rows[Math.max(0, Math.min(rows.length - 1, Math.round((pts[i + 1] * c - pts[i] * s) / (2 * step) + mid)))]++;
    let t = 0; for (let i = 1; i < rows.length; i++) t += (rows[i] - rows[i - 1]) ** 2;
    return t;
  };
  let best = 0, top = score(0);
  for (const [span, by] of [[limit, 2], [2, 0.5]]) { const around = best; for (let d = around - span; d <= around + span; d += by) { const t = score(d); if (t > top) { top = t; best = d; } } }
  return best;
}
