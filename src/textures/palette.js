// Pixel-art toolkit: deterministic RNG, colour helpers and a 16x16 RGBA drawing surface.
export const TS = 16;

export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 0xRRGGBB (or '#rrggbb') -> [r,g,b]. Arrays pass through. */
export function rgb(c) {
  if (Array.isArray(c)) return c;
  if (typeof c === 'string') c = parseInt(c.replace('#', ''), 16);
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
}
export const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
export const shade = (c, f) => { const [r, g, b] = rgb(c); return [clamp255(r * f), clamp255(g * f), clamp255(b * f)]; };
export const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return [clamp255(A[0] + (B[0] - A[0]) * t), clamp255(A[1] + (B[1] - A[1]) * t), clamp255(A[2] + (B[2] - A[2]) * t)]; };
export const add = (c, d) => { const [r, g, b] = rgb(c); return [clamp255(r + d), clamp255(g + d), clamp255(b + d)]; };
/** Build n-step ramp (dark -> light) around a base colour. */
export function ramp(base, steps = 4, spread = 0.28) {
  const out = [];
  for (let i = 0; i < steps; i++) out.push(shade(base, 1 - spread + (2 * spread * i) / (steps - 1)));
  return out;
}

/** Tileable value noise (period p cells over 16px). Returns fn(x,y)->0..1 */
export function makeNoise(rand, period = 4) {
  const n = period;
  const g = [];
  for (let i = 0; i < n * n; i++) g.push(rand());
  const at = (x, y) => g[(((y % n) + n) % n) * n + (((x % n) + n) % n)];
  const sm = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = (x / TS) * n, fy = (y / TS) * n;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = sm(fx - x0), ty = sm(fy - y0);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  };
}

export class Tex {
  constructor(seedKey = 'tex') {
    this.d = new Uint8ClampedArray(TS * TS * 4);
    this.rand = mulberry32(hashStr(seedKey) ^ 0x5eed1234);
  }
  r() { return this.rand(); }
  ri(a, b) { return a + Math.floor(this.rand() * (b - a + 1)); }
  pick(arr) { return arr[Math.floor(this.rand() * arr.length)]; }
  inb(x, y) { return x >= 0 && y >= 0 && x < TS && y < TS; }
  set(x, y, c, a = 255) {
    x = Math.floor(x); y = Math.floor(y);
    if (!this.inb(x, y)) return this;
    const [r, g, b] = rgb(c);
    const i = (y * TS + x) * 4;
    this.d[i] = r; this.d[i + 1] = g; this.d[i + 2] = b; this.d[i + 3] = a;
    return this;
  }
  get(x, y) {
    if (!this.inb(x, y)) return [0, 0, 0, 0];
    const i = (y * TS + x) * 4;
    return [this.d[i], this.d[i + 1], this.d[i + 2], this.d[i + 3]];
  }
  alpha(x, y) { return this.inb(x, y) ? this.d[(y * TS + x) * 4 + 3] : 0; }
  erase(x, y) { if (this.inb(x, y)) this.d[(y * TS + x) * 4 + 3] = 0; return this; }
  fill(c, a = 255) { for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) this.set(x, y, c, a); return this; }
  rect(x, y, w, h, c, a = 255) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c, a); return this; }
  hline(x, y, w, c, a = 255) { return this.rect(x, y, w, 1, c, a); }
  vline(x, y, h, c, a = 255) { return this.rect(x, y, 1, h, c, a); }
  frame(x, y, w, h, c, a = 255) {
    this.hline(x, y, w, c, a); this.hline(x, y + h - 1, w, c, a);
    this.vline(x, y, h, c, a); this.vline(x + w - 1, y, h, c, a);
    return this;
  }
  line(x0, y0, x1, y1, c, a = 255) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    for (;;) {
      this.set(x0, y0, c, a);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x0 += sx; }
      if (e2 < dx) { err += dx; y0 += sy; }
    }
    return this;
  }
  /** Fat line: draws a 2px-wide diagonal-friendly stroke. */
  thick(x0, y0, x1, y1, c) {
    this.line(x0, y0, x1, y1, c);
    this.line(x0 + 1, y0, x1 + 1, y1, c);
    return this;
  }
  disc(cx, cy, rx, ry, c, a = 255) {
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / (ry ?? rx);
      if (dx * dx + dy * dy <= 1) this.set(x, y, c, a);
    }
    return this;
  }
  /** Even-odd polygon fill sampled at pixel centres. */
  poly(pts, c, a = 255) {
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
      const px = x + 0.5, py = y + 0.5;
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) this.set(x, y, typeof c === 'function' ? c(x, y) : c, a);
    }
    return this;
  }
  /** Quadratic bezier stroke with a square brush of size w. */
  curve(p0, p1, p2, c, w = 1) {
    for (let i = 0; i <= 40; i++) {
      const t = i / 40, u = 1 - t;
      const x = u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0];
      const y = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1];
      this.rect(Math.round(x - (w - 1) / 2), Math.round(y - (w - 1) / 2), w, w, c);
    }
    return this;
  }
  /** Per-pixel brightness jitter. */
  jitter(amount, onlyOpaque = true) {
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
      const i = (y * TS + x) * 4;
      if (onlyOpaque && this.d[i + 3] === 0) continue;
      const f = 1 + (this.rand() - 0.5) * 2 * amount;
      this.d[i] = clamp255(this.d[i] * f); this.d[i + 1] = clamp255(this.d[i + 1] * f); this.d[i + 2] = clamp255(this.d[i + 2] * f);
    }
    return this;
  }
  /** Fill using a dark->light ramp driven by value noise + white noise. */
  noiseFill(colors, { period = 4, grain = 0.35, bias = 0 } = {}) {
    const cols = colors.map(rgb);
    const nz = makeNoise(this.rand, period);
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
      const v = Math.min(0.999, Math.max(0, nz(x, y) * (1 - grain) + this.rand() * grain + bias));
      this.set(x, y, cols[Math.floor(v * cols.length)]);
    }
    return this;
  }
  speckle(n, colors, a = 255) {
    const arr = Array.isArray(colors) && Array.isArray(colors[0]) ? colors : Array.isArray(colors) && typeof colors[0] === 'number' && colors.length > 3 ? colors : [colors];
    for (let i = 0; i < n; i++) this.set(this.ri(0, 15), this.ri(0, 15), this.pick(arr), a);
    return this;
  }
  /** Stamp a pattern: rows of chars with a palette map; '.' is skipped. */
  stamp(x, y, rows, pal) {
    rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) { const ch = row[i]; if (ch !== '.' && ch !== ' ' && pal[ch] !== undefined) this.set(x + i, y + j, pal[ch]); } });
    return this;
  }
  /** Highlight top/left edges and shadow bottom/right edges of opaque shapes. */
  bevel(light = 1.18, dark = 0.8) {
    const src = this.d.slice();
    const op = (x, y) => (x >= 0 && y >= 0 && x < TS && y < TS ? src[(y * TS + x) * 4 + 3] > 40 : false);
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
      if (!op(x, y)) continue;
      const i = (y * TS + x) * 4;
      let f = 1;
      if (!op(x - 1, y) || !op(x, y - 1)) f = light;
      else if (!op(x + 1, y) || !op(x, y + 1)) f = dark;
      if (f !== 1) { this.d[i] = clamp255(src[i] * f); this.d[i + 1] = clamp255(src[i + 1] * f); this.d[i + 2] = clamp255(src[i + 2] * f); }
    }
    return this;
  }
  /** 1px outline around opaque shapes, drawn on transparent neighbours. */
  outline(c = 0x161616, diag = false) {
    const src = this.d.slice();
    const op = (x, y) => (x >= 0 && y >= 0 && x < TS && y < TS ? src[(y * TS + x) * 4 + 3] > 40 : false);
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
      if (op(x, y)) continue;
      let n = op(x - 1, y) || op(x + 1, y) || op(x, y - 1) || op(x, y + 1);
      if (!n && diag) n = op(x - 1, y - 1) || op(x + 1, y - 1) || op(x - 1, y + 1) || op(x + 1, y + 1);
      if (n) this.set(x, y, c);
    }
    return this;
  }
  /** Darken the first/last row+column for a soft block edge. */
  edge(f = 0.88) {
    for (let i = 0; i < TS; i++) for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i]]) {
      const p = this.get(x, y);
      if (p[3]) this.set(x, y, shade(p, f), p[3]);
    }
    return this;
  }
  copyFrom(o) { this.d.set(o.d); return this; }
}
