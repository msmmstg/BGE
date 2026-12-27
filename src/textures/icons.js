// Isometric 16x16 block icons built from raw tile pixel data (Uint8ClampedArray 16*16*4).
import { TS } from './palette.js';

const SHADE_TOP = 1.0, SHADE_LEFT = 0.78, SHADE_RIGHT = 0.56;

function sample(raw, u, v, f) {
  const x = Math.min(TS - 1, Math.max(0, Math.floor(u * TS)));
  const y = Math.min(TS - 1, Math.max(0, Math.floor(v * TS)));
  const i = (y * TS + x) * 4;
  return [raw[i] * f, raw[i + 1] * f, raw[i + 2] * f, raw[i + 3]];
}

/** Returns Uint8ClampedArray(16*16*4) of an isometric cube. */
export function isoCube(top, left, right) {
  const out = new Uint8ClampedArray(TS * TS * 4);
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    const px = x + 0.5, py = y + 0.5;
    let c = null;
    const u = (py / 4 + (px - 8) / 8) / 2, v = (py / 4 - (px - 8) / 8) / 2;
    if (u >= 0 && u < 1 && v >= 0 && v < 1) c = sample(top, u, v, SHADE_TOP);
    else if (px < 8) {
      const lu = px / 8, lv = (py - 4 - 4 * lu) / 8;
      if (lv >= 0 && lv < 1) c = sample(left, lu, lv, SHADE_LEFT);
    } else {
      const ru = (px - 8) / 8, rv = (py - 8 + 4 * ru) / 8;
      if (rv >= 0 && rv < 1) c = sample(right, ru, rv, SHADE_RIGHT);
    }
    if (c) { const i = (y * TS + x) * 4; out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = c[3]; }
  }
  // soften silhouette: darken boundary pixels a touch so cubes read against any slot colour
  const src = out.slice();
  const opaque = (x, y) => x >= 0 && y >= 0 && x < TS && y < TS && src[(y * TS + x) * 4 + 3] > 0;
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    if (!opaque(x, y)) continue;
    if (!opaque(x - 1, y) || !opaque(x + 1, y) || !opaque(x, y - 1) || !opaque(x, y + 1)) {
      const i = (y * TS + x) * 4;
      out[i] = src[i] * 0.8; out[i + 1] = src[i + 1] * 0.8; out[i + 2] = src[i + 2] * 0.8;
    }
  }
  return out;
}
