// Per-part 16x16 skins for mob models: a tiny RGBA surface with named face regions,
// plus box geometry whose UVs are remapped onto those regions (nearest-filtered, no mipmaps).
import * as THREE from 'three';

export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rgb(c) {
  if (Array.isArray(c)) return c;
  if (typeof c === 'string') c = parseInt(c.replace('#', ''), 16);
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
}
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
export const shade = (c, f) => { const [r, g, b] = rgb(c); return [clamp(r * f), clamp(g * f), clamp(b * f)]; };
export const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return [clamp(A[0] + (B[0] - A[0]) * t), clamp(A[1] + (B[1] - A[1]) * t), clamp(A[2] + (B[2] - A[2]) * t)]; };

// Face regions inside the 16x16 canvas: [x, y, w, h]. A string value shares another face's region
// (the second side is mirrored so both flanks read the same way round).
export const LAYOUTS = {
  std: { pz: [0, 0, 8, 8], nz: [8, 0, 8, 8], px: [0, 8, 4, 8], nx: [4, 8, 4, 8], py: [8, 8, 8, 4], ny: [8, 12, 8, 4] },
  long: { px: [0, 0, 16, 8], nx: 'px', py: [0, 8, 8, 8], ny: [8, 8, 4, 8], pz: [12, 8, 4, 8], nz: 'pz' },
  tall: { pz: [0, 0, 5, 12], nz: [5, 0, 5, 12], px: [10, 0, 3, 12], nx: [13, 0, 3, 12], py: [0, 12, 8, 4], ny: [8, 12, 8, 4] },
};
const FACE_ORDER = ['px', 'nx', 'py', 'ny', 'pz', 'nz']; // BoxGeometry group order
export const FACE_SHADE = { px: 0.78, nx: 0.78, py: 1, ny: 0.5, pz: 0.9, nz: 0.7 };

export class Face {
  constructor(skin, x, y, w, h) {
    this.skin = skin; this.x = x; this.y = y; this.w = w; this.h = h;
  }
  set(x, y, c, a = 255) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return this;
    const [r, g, b] = rgb(c);
    const i = ((this.y + y) * 16 + this.x + x) * 4, d = this.skin.data;
    d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a;
    return this;
  }
  get(x, y) {
    const i = ((this.y + y) * 16 + this.x + x) * 4, d = this.skin.data;
    return [d[i], d[i + 1], d[i + 2]];
  }
  rect(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
    return this;
  }
  /** Solid fill with optional per-pixel brightness noise (0..1 amplitude). */
  fill(c, noise = 0) {
    const rnd = this.skin.rng;
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      this.set(i, j, noise ? shade(c, 1 + (rnd() - 0.5) * 2 * noise) : c);
    }
    return this;
  }
  /** Multiply an area's brightness. */
  tint(x, y, w, h, f) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const px = x + i, py = y + j;
      if (px < 0 || py < 0 || px >= this.w || py >= this.h) continue;
      this.set(px, py, shade(this.get(px, py), f));
    }
    return this;
  }
  speckle(c, p) {
    const rnd = this.skin.rng;
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) if (rnd() < p) this.set(i, j, c);
    return this;
  }
  /** ASCII art; '.' leaves the pixel untouched. Rows are nearest-scaled onto the face if sizes differ. */
  art(rows, legend) {
    const rh = rows.length, rw = rows[0].length;
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const ch = rows[Math.floor(j * rh / this.h)][Math.floor(i * rw / this.w)];
      if (ch !== '.' && legend[ch] !== undefined) this.set(i, j, legend[ch]);
    }
    return this;
  }
}

export class Skin {
  constructor(key, layoutName) {
    this.key = key;
    this.layoutName = layoutName;
    this.rng = mulberry32(hashStr(key));
    this.data = new Uint8ClampedArray(16 * 16 * 4);
    this.faces = {};
    const lay = LAYOUTS[layoutName];
    for (const f of FACE_ORDER) {
      const r = lay[f];
      if (typeof r !== 'string') this.faces[f] = new Face(this, r[0], r[1], r[2], r[3]);
    }
    for (const f of FACE_ORDER) if (typeof lay[f] === 'string') this.faces[f] = this.faces[lay[f]];
    this.unique = [...new Set(Object.values(this.faces))];
  }
  /** Fill every face with a colour + noise. */
  base(c, noise = 0.06) { for (const f of this.unique) f.fill(c, noise); return this; }
  canvas() {
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const g = c.getContext('2d');
    const id = g.createImageData(16, 16);
    id.data.set(this.data);
    g.putImageData(id, 0, 0);
    return c;
  }
  texture() {
    const t = new THREE.CanvasTexture(this.canvas());
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 1;
    t.needsUpdate = true;
    return t;
  }
}

/** BoxGeometry (metres) with UVs mapped into a skin layout, baked face shading in vertex colours. */
export function skinBox(w, h, d, layoutName, offset = [0, 0, 0]) {
  const g = new THREE.BoxGeometry(w, h, d);
  const lay = LAYOUTS[layoutName];
  const uv = g.attributes.uv, col = new Float32Array(uv.count * 3);
  const E = 0.02 / 16;
  FACE_ORDER.forEach((f, fi) => {
    let r = lay[f], flip = false;
    if (typeof r === 'string') { r = lay[r]; flip = f === 'nx'; }
    for (let k = 0; k < 4; k++) {
      const i = fi * 4 + k;
      let u = uv.getX(i), v = uv.getY(i);
      if (flip) u = 1 - u;
      uv.setXY(i, (r[0] + E * 16 + u * (r[2] - 2 * E * 16)) / 16, 1 - (r[1] + E * 16 + (1 - v) * (r[3] - 2 * E * 16)) / 16);
      const s = FACE_SHADE[f];
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = s;
    }
  });
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  uv.needsUpdate = true;
  g.translate(offset[0], offset[1], offset[2]);
  return g;
}
