// Textures system: procedural 16x16 pixel art packed into one nearest-filtered atlas.
//
// UV convention: atlas.flipY = false, so v is measured from the TOP of the atlas canvas
// (v = 0 is the top row). uv(key) -> { u0, v0, u1, v1 } where (u0, v0) is the tile's top-left
// texel corner and (u1, v1) its bottom-right. Put (u0, v1) on the bottom-left vertex of a face.
import * as THREE from 'three';
import { BLOCK_TEXTURE_KEYS, getBlock } from '../data/blocks.js';
import { ITEM_TEXTURE_KEYS, getItem, ITEM } from '../data/items.js';
import { Tex, TS, hashStr } from './palette.js';
import { G } from './blocks.js';
import './decor.js';
import { I } from './items.js';
import { E, makeSkyCanvas } from './extras.js';
import { isoCube } from './icons.js';

export const ATLAS_SIZE = 512;
const COLS = ATLAS_SIZE / TS;
const INSET = 0.04; // texels trimmed from each tile edge to avoid bleeding

export const CRACK_KEYS = Array.from({ length: 10 }, (_, i) => `crack_${i}`);
export const PARTICLE_KEYS = ['particle_smoke', 'particle_flame', 'particle_bubble', 'particle_splash', 'particle_drip', 'particle_heart', 'particle_crit', 'particle_portal', 'particle_spark', 'particle_explosion', 'particle_snow', 'particle_xp'];
export const ANIM_FRAMES = {
  water: ['water_0', 'water_1', 'water_2', 'water_3'],
  lava: ['lava_0', 'lava_1', 'lava_2', 'lava_3'],
  fire: ['fire_0', 'fire_1', 'fire_2', 'fire_3'],
};
const ANIM_FPS = { water: 4, lava: 3, fire: 10 };
const EXTRA_KEYS = ['missing', 'white', 'sun', 'moon', 'cloud', ...CRACK_KEYS, ...PARTICLE_KEYS, ...Object.values(ANIM_FRAMES).flat()];
export const SKY_NAMES = ['sun', 'moon', 'cloud', 'stars'];

function generate(key) {
  const t = new Tex(key);
  if (key === 'air') return t; // intentionally empty
  const fn = G[key] || I[key.replace(/^item_/, '')] || E[key];
  if (!fn) return null;
  fn(t);
  return t;
}

export class Textures {
  constructor(game) {
    this.game = game;
    this.tileSize = TS;
    this.atlasSize = ATLAS_SIZE;
    this.cols = COLS;
    this.raw = new Map(); // key -> Uint8ClampedArray(16*16*4)
    this.tiles = new Map(); // key -> { x, y } pixel origin in the atlas
    this.missing = [];
    this._uv = new Map();
    this._keyCanvas = new Map();
    this._icons = new Map();
    this._iconURLs = new Map();
    this._sky = new Map();
    this._avg = new Map();
    this._animT = { water: 0, lava: 0, fire: 0 };
    this._animIdx = { water: 0, lava: 0, fire: 0 };

    const keys = [...new Set([...BLOCK_TEXTURE_KEYS, ...ITEM_TEXTURE_KEYS, ...EXTRA_KEYS])];
    if (keys.length > COLS * COLS) throw new Error('texture atlas overflow');

    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = ATLAS_SIZE;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.ctx.imageSmoothingEnabled = false;
    const img = this.ctx.createImageData(ATLAS_SIZE, ATLAS_SIZE);

    keys.forEach((key, i) => {
      let t = generate(key);
      if (!t) { this.missing.push(key); t = generate('missing'); }
      const x = (i % COLS) * TS, y = Math.floor(i / COLS) * TS;
      this.raw.set(key, t.d);
      this.tiles.set(key, { x, y });
      this._blit(img.data, t.d, x, y);
    });
    this.ctx.putImageData(img, 0, 0);
    this.keys = keys;

    const atlas = new THREE.CanvasTexture(this.canvas);
    atlas.magFilter = THREE.NearestFilter;
    atlas.minFilter = THREE.NearestFilter;
    atlas.generateMipmaps = false;
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.flipY = false;
    atlas.anisotropy = 1;
    atlas.needsUpdate = true;
    this.atlas = atlas;
    this.texture = atlas;
    if (this.missing.length) console.warn('[textures] missing generators:', this.missing.join(', '));
  }

  _blit(dst, src, x0, y0) {
    for (let y = 0; y < TS; y++) {
      const di = ((y0 + y) * ATLAS_SIZE + x0) * 4;
      dst.set(src.subarray(y * TS * 4, (y + 1) * TS * 4), di);
    }
  }

  has(key) { return this.tiles.has(key); }

  /** UV rect for a texture key (frozen, cached). Unknown keys resolve to the 'missing' tile. */
  uv(key) {
    let r = this._uv.get(key);
    if (r) return r;
    const tile = this.tiles.get(key) || this.tiles.get('missing');
    const S = ATLAS_SIZE;
    r = Object.freeze({
      u0: (tile.x + INSET) / S, v0: (tile.y + INSET) / S,
      u1: (tile.x + TS - INSET) / S, v1: (tile.y + TS - INSET) / S,
    });
    this._uv.set(key, r);
    return r;
  }

  /** UV rect for a block face: 'top' | 'bottom' | 'side' (also px/nx/pz/nz -> side, py/ny -> top/bottom). */
  blockUV(blockId, face = 'side') {
    const b = getBlock(blockId);
    if (!b) return this.uv('missing');
    const f = face === 'py' ? 'top' : face === 'ny' ? 'bottom' : face === 'top' || face === 'bottom' ? face : 'side';
    return this.uv(b.tex[f]);
  }

  blockFaceUV(blockId, face = 'side') { return this.blockUV(blockId, face); }

  blockFaceKey(blockId, face = 'side') {
    const b = getBlock(blockId);
    const f = face === 'py' ? 'top' : face === 'ny' ? 'bottom' : face === 'top' || face === 'bottom' ? face : 'side';
    return b ? b.tex[f] : 'missing';
  }

  frames(key) { return ANIM_FRAMES[key] || [key]; }

  /** Mean opaque colour of a tile as [r, g, b] (0..255), cached. Handy for particles and maps. */
  averageColor(key) {
    let c = this._avg.get(key);
    if (c) return c;
    const d = this.raw.get(key) || this.raw.get('missing');
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    c = n ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : [0, 0, 0];
    this._avg.set(key, c);
    return c;
  }

  /** Sparse 16x16 canvas for a single texture key (cached). */
  keyCanvas(key) {
    let c = this._keyCanvas.get(key);
    if (c) return c;
    const raw = this.raw.get(key) || this.raw.get('missing');
    c = this._canvasFromRaw(raw);
    this._keyCanvas.set(key, c);
    return c;
  }

  keyURL(key) { return this.keyCanvas(key).toDataURL('image/png'); }

  _canvasFromRaw(raw) {
    const c = document.createElement('canvas');
    c.width = c.height = TS;
    const g = c.getContext('2d');
    const id = g.createImageData(TS, TS);
    id.data.set(raw);
    g.putImageData(id, 0, 0);
    return c;
  }

  _iconRaw(id) {
    const it = typeof id === 'string' ? getItem(ITEM[id]) : getItem(id);
    if (!it) return this.raw.get(typeof id === 'string' && this.raw.has(id) ? id : 'air');
    if (it.block == null) return this.raw.get(it.tex) || this.raw.get('missing');
    const b = getBlock(it.block);
    if (!b || b.shape !== 'cube') return this.raw.get(b?.tex?.side) || this.raw.get('missing');
    const k = b.tex;
    return isoCube(this.raw.get(k.top) || this.raw.get('missing'), this.raw.get(k.side) || this.raw.get('missing'), this.raw.get(k.side) || this.raw.get('missing'));
  }

  /** 16x16 canvas icon for an item id (or item name): isometric cube for block items, flat sprite otherwise. */
  itemIcon(id) {
    let c = this._icons.get(id);
    if (c) return c;
    c = this._canvasFromRaw(this._iconRaw(id));
    this._icons.set(id, c);
    return c;
  }

  /** Cached PNG data URL for an item icon (use as <img src>; render with image-rendering: pixelated). */
  itemIconURL(id) {
    let u = this._iconURLs.get(id);
    if (!u) { u = this.itemIcon(id).toDataURL('image/png'); this._iconURLs.set(id, u); }
    return u;
  }

  /** Larger crisp sky sprites: 'sun' (32x32), 'moon' (32x32), 'cloud' (64x32), 'stars' (128x128). */
  skyCanvas(name) {
    let c = this._sky.get(name);
    if (!c) { c = makeSkyCanvas(name); if (c) this._sky.set(name, c); }
    return c;
  }

  /** Nearest-filtered THREE texture of a sky canvas (flipY = true, for ordinary plane UVs). */
  skyTexture(name) {
    const key = `tex:${name}`;
    let t = this._sky.get(key);
    if (!t) {
      const c = this.skyCanvas(name);
      if (!c) return null;
      t = new THREE.CanvasTexture(c);
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
      t.colorSpace = THREE.SRGBColorSpace;
      if (name === 'cloud' || name === 'stars') { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
      t.needsUpdate = true;
      this._sky.set(key, t);
    }
    return t;
  }

  /** Advance water/lava/fire animation by swapping frame pixels into the base tiles. */
  update(dt) {
    let dirty = false;
    for (const base of Object.keys(ANIM_FRAMES)) {
      this._animT[base] += dt;
      const step = 1 / ANIM_FPS[base];
      if (this._animT[base] < step) continue;
      this._animT[base] %= step;
      const frames = ANIM_FRAMES[base];
      this._animIdx[base] = (this._animIdx[base] + 1) % frames.length;
      const raw = this.raw.get(frames[this._animIdx[base]]);
      const { x, y } = this.tiles.get(base);
      const id = this.ctx.createImageData(TS, TS);
      id.data.set(raw);
      this.ctx.putImageData(id, x, y);
      this.raw.set(base, raw);
      this._keyCanvas.delete(base);
      dirty = true;
    }
    if (dirty) this.atlas.needsUpdate = true;
  }

  dispose() { this.atlas.dispose(); }
}
