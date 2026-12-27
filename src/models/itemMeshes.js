// Item/block meshes sharing the texture atlas: mini cubes for block items, one-pixel-thick
// extruded sprites for flat items, plus first-person held items and projectile meshes.
import * as THREE from 'three';
import { ITEMS, ITEM } from '../data/items.js';
import { BLOCKS } from '../data/blocks.js';
import { FACE_SHADE } from './skins.js';

const FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
const EDGE_SHADE = 0.72;

/** Resolve an item id/name to { kind: 'cube'|'sprite', keys, block }. */
export function resolveItem(itemId) {
  const id = typeof itemId === 'string' ? (ITEM[itemId] ?? -1) : itemId;
  const it = ITEMS[id];
  if (it) {
    if (it.block != null) {
      const b = BLOCKS[it.block];
      if (b && b.shape === 'cube') return { kind: 'cube', keys: b.tex, id, name: it.name };
      if (b) return { kind: 'sprite', key: b.tex.side, id, name: it.name };
    }
    return { kind: 'sprite', key: it.tex, id, name: it.name };
  }
  const b = BLOCKS[id];
  if (b) return b.shape === 'cube' ? { kind: 'cube', keys: b.tex, id, name: b.name } : { kind: 'sprite', key: b.tex.side, id, name: b.name };
  return null;
}

function tileRect(textures, key) {
  const r = textures.uv(key);
  return r;
}

/** Cube of `size` metres, every face mapped to the atlas tile of its block face. */
export function atlasCube(textures, keys, size) {
  const g = new THREE.BoxGeometry(size, size, size);
  const uv = g.attributes.uv, col = new Float32Array(uv.count * 3);
  FACES.forEach((f, fi) => {
    const key = f === 'py' ? keys.top : f === 'ny' ? keys.bottom : keys.side;
    const r = tileRect(textures, key);
    for (let k = 0; k < 4; k++) {
      const i = fi * 4 + k, u = uv.getX(i), v = uv.getY(i);
      uv.setXY(i, r.u0 + u * (r.u1 - r.u0), r.v0 + (1 - v) * (r.v1 - r.v0));
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = FACE_SHADE[f];
    }
  });
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Cube with the same sprite on every face (thrown snowballs / pearls). */
export function spriteCube(textures, key, size) {
  const g = new THREE.BoxGeometry(size, size, size);
  const uv = g.attributes.uv, col = new Float32Array(uv.count * 3);
  const r = tileRect(textures, key);
  FACES.forEach((f, fi) => {
    for (let k = 0; k < 4; k++) {
      const i = fi * 4 + k, u = uv.getX(i), v = uv.getY(i);
      const w = (r.u1 - r.u0) / 16, h = (r.v1 - r.v0) / 16; // central 8x8 texels: the opaque core of round sprites
      uv.setXY(i, r.u0 + (4 + u * 8) * w, r.v0 + (4 + (1 - v) * 8) * h);
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = FACE_SHADE[f];
    }
  });
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function opaqueGrid(textures, key) {
  const raw = textures.raw?.get(key) ?? textures.raw?.get('missing');
  const grid = new Uint8Array(256);
  if (raw) for (let i = 0; i < 256; i++) grid[i] = raw[i * 4 + 3] >= 128 ? 1 : 0;
  else grid.fill(1);
  return grid;
}

/**
 * Extruded 16x16 sprite: two full quads (alpha-tested by the atlas) plus a thin edge quad for every
 * opaque pixel bordering emptiness, so the silhouette gets one pixel of real thickness.
 */
export function extrudedSprite(textures, key, size, thick = size / 16) {
  const grid = opaqueGrid(textures, key);
  const r = tileRect(textures, key);
  const px = size / 16, hz = thick / 2;
  const pos = [], uvs = [], cols = [], idx = [];
  const quad = (a, b, c, d, u, v, shade) => {
    const base = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    for (let i = 0; i < 4; i++) { uvs.push(u, v); cols.push(shade, shade, shade); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const x0 = -size / 2, y1 = size / 2;
  const U = (x) => r.u0 + (x / 16) * (r.u1 - r.u0), V = (y) => r.v0 + (y / 16) * (r.v1 - r.v0);
  // front (+z) and back (-z)
  const fu = [U(0), U(16), U(16), U(0)], fv = [V(16), V(16), V(0), V(0)];
  const q = (zz, order, shade) => {
    const A = [x0, y1 - size, zz], B = [x0 + size, y1 - size, zz], C = [x0 + size, y1, zz], D = [x0, y1, zz];
    const base = pos.length / 3;
    const verts = order ? [A, B, C, D] : [B, A, D, C];
    const uu = order ? fu : [fu[1], fu[0], fu[3], fu[2]], vv = order ? fv : [fv[1], fv[0], fv[3], fv[2]];
    for (let i = 0; i < 4; i++) { pos.push(...verts[i]); uvs.push(uu[i], vv[i]); cols.push(shade, shade, shade); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  q(hz, true, 1);
  q(-hz, false, 0.88);
  const at = (i, j) => (i < 0 || j < 0 || i > 15 || j > 15 ? 0 : grid[j * 16 + i]);
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
    if (!at(i, j)) continue;
    const u = U(i + 0.5), v = V(j + 0.5);
    const xa = x0 + i * px, xb = xa + px, yb = y1 - j * px, ya = yb - px;

    if (!at(i - 1, j)) quad([xa, ya, -hz], [xa, ya, hz], [xa, yb, hz], [xa, yb, -hz], u, v, EDGE_SHADE);
    if (!at(i + 1, j)) quad([xb, ya, hz], [xb, ya, -hz], [xb, yb, -hz], [xb, yb, hz], u, v, EDGE_SHADE);
    if (!at(i, j - 1)) quad([xa, yb, hz], [xb, yb, hz], [xb, yb, -hz], [xa, yb, -hz], u, v, 0.95);
    if (!at(i, j + 1)) quad([xa, ya, -hz], [xb, ya, -hz], [xb, ya, hz], [xa, ya, hz], u, v, 0.6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx);
  return g;
}

/** Item geometry cache keyed by item id: { geo, kind, size }. */
export class ItemGeometries {
  constructor(models) {
    this.models = models;
    this.drop = new Map();
    this.held = new Map();
    this.proj = new Map();
  }
  get textures() { return this.models.game.textures; }

  forDrop(itemId) {
    const info = resolveItem(itemId);
    if (!info || !this.textures?.atlas) return null;
    let e = this.drop.get(info.id);
    if (!e) {
      const geo = info.kind === 'cube' ? atlasCube(this.textures, info.keys, 0.25) : extrudedSprite(this.textures, info.key, 0.32);
      e = { geo, kind: info.kind };
      this.drop.set(info.id, e);
    }
    return e;
  }

  forHeld(itemId) {
    const info = resolveItem(itemId);
    if (!info || !this.textures?.atlas) return null;
    let e = this.held.get(info.id);
    if (!e) {
      const geo = info.kind === 'cube' ? atlasCube(this.textures, info.keys, 0.34) : extrudedSprite(this.textures, info.key, 0.55, 0.04);
      e = { geo, kind: info.kind, name: info.name };
      this.held.set(info.id, e);
    }
    return e;
  }

  forProjectile(itemId, size = 0.22) {
    const info = resolveItem(itemId);
    if (!info || !this.textures?.atlas) return null;
    let g = this.proj.get(info.id);
    if (!g) {
      g = info.kind === 'cube' ? atlasCube(this.textures, info.keys, size) : spriteCube(this.textures, info.key, size);
      this.proj.set(info.id, g);
    }
    return g;
  }

  dispose() {
    for (const m of [this.drop, this.held]) for (const e of m.values()) e.geo.dispose();
    for (const g of this.proj.values()) g.dispose();
  }
}
