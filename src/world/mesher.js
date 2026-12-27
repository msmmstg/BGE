// Chunk mesher: culled faces, smooth light + ambient occlusion, biome tint, cross plants, fluids.
import { CHUNK_SIZE as CS, WORLD_HEIGHT as WH } from './constants.js';
import { OPAQUE, LIQUID, SHAPE, EMIT, LEAVES, BLOCK, BLOCKS } from './blocktables.js';
import { chunkKey } from './chunk.js';
import { BIOMES } from './biomes.js';

const SX = 1, SZ = 18, SY = 324;
const PSIZE = SY * (WH + 2);
const pb = new Uint8Array(PSIZE), ps = new Uint8Array(PSIZE), pl = new Uint8Array(PSIZE);
const biome20 = new Uint8Array(20 * 20);
const tintG = new Float32Array(CS * CS * 3), tintF = new Float32Array(CS * CS * 3);
const REF_G = BIOMES[0].grassRGB, REF_F = BIOMES[0].foliageRGB;
const pidx = (x, y, z) => (y + 1) * SY + (z + 1) * SZ + (x + 1);

// face tables: 0:+x 1:-x 2:+y 3:-y 4:+z 5:-z
const FV = [
  [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
  [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]],
  [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
  [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]],
  [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]],
];
// uv corner per vertex: [u(0/1), v(0 = top of tile ... 1 = bottom)] with v measured from the atlas top
const FUV = [
  [[0, 1], [0, 0], [1, 0], [1, 1]],
  [[0, 1], [0, 0], [1, 0], [1, 1]],
  [[0, 1], [1, 1], [1, 0], [0, 0]],
  [[0, 0], [1, 0], [1, 1], [0, 1]],
  [[0, 1], [0, 0], [1, 0], [1, 1]],
  [[0, 1], [0, 0], [1, 0], [1, 1]],
];
const FN = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const FSHADE = [0.82, 0.82, 1.0, 0.55, 0.7, 0.7];
const OFF = FN.map((n) => n[0] * SX + n[1] * SY + n[2] * SZ);
const STR = [SX, SY, SZ];
// per face, per vertex: [dA, dB, dC] deltas (from the face cell) for AO / smooth light
const AOT = FV.map((verts, f) => {
  const n = FN[f];
  const axes = [0, 1, 2].filter((a) => n[a] === 0);
  return verts.map((v) => {
    const s1 = v[axes[0]] ? 1 : -1, s2 = v[axes[1]] ? 1 : -1;
    const dA = s1 * STR[axes[0]], dB = s2 * STR[axes[1]];
    return [dA, dB, dA + dB];
  });
});
const AO_F = [0.55, 0.72, 0.86, 1.0];

class Buf {
  constructor(cap) { this.alloc(cap); this.nv = 0; this.ni = 0; }
  alloc(cap) {
    const o = this.pos;
    this.cap = cap;
    const g = (a, T, n) => { const b = new T(cap * n); if (a) b.set(a.subarray(0, Math.min(a.length, b.length))); return b; };
    this.pos = g(o, Float32Array, 3); this.uv = g(this.uv, Float32Array, 2);
    this.col = g(this.col, Uint8Array, 4); this.lit = g(this.lit, Uint8Array, 4);
    this.idx = g(this.idx, Uint32Array, 1.5);
  }
  ensure(n) { if (this.nv + n > this.cap) this.alloc(this.cap * 2); }
  reset() { this.nv = 0; this.ni = 0; }
  finish() {
    if (!this.nv) return null;
    return {
      pos: this.pos.slice(0, this.nv * 3), uv: this.uv.slice(0, this.nv * 2),
      col: this.col.slice(0, this.nv * 4), lit: this.lit.slice(0, this.nv * 4),
      idx: this.nv > 65535 ? this.idx.slice(0, this.ni) : new Uint16Array(this.idx.subarray(0, this.ni)),
      nv: this.nv,
    };
  }
}
const bufO = new Buf(30000), bufT = new Buf(8000);

let UV = null; // Float32Array [id*12 + face*4 + (u0,v0,u1,v1)] face: 0 top 1 side 2 bottom
let FLAT = null; // per-block flat colour fallback tint (rgb) when no atlas
export function setAtlasLookup(uvFor) {
  UV = new Float32Array(256 * 12);
  for (const b of BLOCKS) {
    ['top', 'side', 'bottom'].forEach((f, k) => {
      const r = uvFor(b.id, f);
      UV[b.id * 12 + k * 4] = r.u0; UV[b.id * 12 + k * 4 + 1] = r.v0; UV[b.id * 12 + k * 4 + 2] = r.u1; UV[b.id * 12 + k * 4 + 3] = r.v1;
    });
  }
}
export function setFlatColors(map) { FLAT = map; }

const GRASS_TOP = BLOCK.grass_block;
const TINT_GRASS = new Uint8Array(256), TINT_FOLIAGE = new Uint8Array(256);
for (const n of ['tall_grass', 'fern']) TINT_GRASS[BLOCK[n]] = 1;
for (const n of ['oak_leaves', 'jungle_leaves', 'acacia_leaves', 'dark_oak_leaves']) TINT_FOLIAGE[BLOCK[n]] = 1;
const WATER = BLOCK.water, LAVA = BLOCK.lava, CACTUS = BLOCK.cactus, ICE = BLOCK.ice;

function visible(id, nid) {
  if (OPAQUE[nid]) return false;
  if (id === nid) return false;
  return true;
}

function fillPadded(world, c) {
  const nb = [];
  let top = c.maxY;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const n = (dx === 0 && dz === 0) ? c : world.chunks.get(chunkKey(c.cx + dx, c.cz + dz)) || null;
    nb.push(n);
    if (n && n.maxY > top) top = n.maxY;
  }
  const yTop = Math.min(WH - 1, top);
  // below the world: bedrock-like opaque layer
  for (let i = 0; i < SY; i++) { pb[i] = 12 /* bedrock */; ps[i] = 0; pl[i] = 0; }
  for (let y = 0; y <= yTop; y++) {
    for (let z = -1; z <= CS; z++) {
      const cz = z < 0 ? 0 : z >= CS ? 2 : 1;
      const lz = z < 0 ? CS - 1 : z >= CS ? 0 : z;
      for (let x = -1; x <= CS; x++) {
        const cxi = x < 0 ? 0 : x >= CS ? 2 : 1;
        const n = nb[cz * 3 + cxi];
        const j = (y + 1) * SY + (z + 1) * SZ + (x + 1);
        if (!n) { pb[j] = 0; ps[j] = 15; pl[j] = 0; continue; }
        const lx = x < 0 ? CS - 1 : x >= CS ? 0 : x;
        const i = lx + (lz << 4) + (y << 8);
        pb[j] = n.blocks[i]; ps[j] = n.sky[i]; pl[j] = n.blk[i];
      }
    }
  }
  const j0 = (yTop + 2) * SY;
  for (let i = 0; i < SY; i++) { pb[j0 + i] = 0; ps[j0 + i] = 15; pl[j0 + i] = 0; }
  // biome tint maps (5x5 box blur, 20x20 padded biome ids)
  for (let z = -2; z < CS + 2; z++) for (let x = -2; x < CS + 2; x++) {
    const n = nb[(z < 0 ? 0 : z >= CS ? 2 : 1) * 3 + (x < 0 ? 0 : x >= CS ? 2 : 1)];
    biome20[(z + 2) * 20 + x + 2] = n ? n.biomes[((x + 16) & 15) + (((z + 16) & 15) << 4)] : c.biomes[(Math.min(15, Math.max(0, x))) + (Math.min(15, Math.max(0, z)) << 4)];
  }
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    let gr = 0, gg = 0, gb = 0, fr = 0, fg = 0, fb = 0;
    for (let dz = 0; dz < 5; dz++) for (let dx = 0; dx < 5; dx++) {
      const b = BIOMES[biome20[(z + dz) * 20 + x + dx]];
      gr += b.grassRGB[0]; gg += b.grassRGB[1]; gb += b.grassRGB[2];
      fr += b.foliageRGB[0]; fg += b.foliageRGB[1]; fb += b.foliageRGB[2];
    }
    const o = (x + z * CS) * 3;
    const q = 1 / 25;
    tintG[o] = Math.min(1, gr * q / REF_G[0]); tintG[o + 1] = Math.min(1, gg * q / REF_G[1]); tintG[o + 2] = Math.min(1, gb * q / REF_G[2]);
    tintF[o] = Math.min(1, fr * q / REF_F[0]); tintF[o + 1] = Math.min(1, fg * q / REF_F[1]); tintF[o + 2] = Math.min(1, fb * q / REF_F[2]);
  }
  return yTop;
}

let cur = null;
function quad(b, x, y, z, f, id, fi, tr, tg, tb, alpha, ox, i, hh, inset) {
  b.ensure(4);
  const base = b.nv;
  const n = FN[f];
  const jF = i + OFF[f];
  const sF = ps[jF], bF = pl[jF];
  const emit = EMIT[id];
  const uvo = id * 12 + fi * 4;
  const u0 = UV[uvo], v0 = UV[uvo + 1], u1 = UV[uvo + 2], v1 = UV[uvo + 3];
  const shade = FSHADE[f];
  for (let k = 0; k < 4; k++) {
    const t = AOT[f][k];
    const jA = jF + t[0], jB = jF + t[1], jC = jF + t[2];
    const oa = OPAQUE[pb[jA]], ob = OPAQUE[pb[jB]], oc = OPAQUE[pb[jC]];
    let ao;
    let sk, bl;
    if (oa && ob) { ao = 0; sk = sF * 4; bl = bF * 4; sk = (sF + sF + sF + sF); bl = (bF + bF + bF + bF); }
    else {
      ao = 3 - oa - ob - oc;
      sk = sF + (oa ? sF : ps[jA]) + (ob ? sF : ps[jB]) + (oc ? sF : ps[jC]);
      bl = bF + (oa ? bF : pl[jA]) + (ob ? bF : pl[jB]) + (oc ? bF : pl[jC]);
    }
    const v = FV[f][k];
    let px = x + v[0], py = y + v[1], pz = z + v[2];
    if (hh !== 1 && v[1]) py = y + hh;
    if (inset) {
      if (f < 2) px += n[0] * -inset; else if (f > 3) pz += n[2] * -inset;
      if (f >= 2 && f <= 3) { px += v[0] ? -inset : inset; pz += v[2] ? -inset : inset; }
      else if (f < 2) { pz += v[2] ? -inset : inset; }
      else { px += v[0] ? -inset : inset; }
    }
    const o = (base + k);
    b.pos[o * 3] = px; b.pos[o * 3 + 1] = py; b.pos[o * 3 + 2] = pz;
    const fuv = FUV[f][k];
    b.uv[o * 2] = fuv[0] ? u1 : u0;
    b.uv[o * 2 + 1] = fuv[1] ? v1 : v0;
    const m = shade * AO_F[ao] * 255;
    b.col[o * 4] = tr * m; b.col[o * 4 + 1] = tg * m; b.col[o * 4 + 2] = tb * m; b.col[o * 4 + 3] = alpha;
    let blv = bl * 0.25; if (blv < emit) blv = emit;
    b.lit[o * 4] = sk * 0.25 * 17; b.lit[o * 4 + 1] = blv * 17; b.lit[o * 4 + 2] = 0; b.lit[o * 4 + 3] = 0;
    // stash ao for flip decision
    AOV[k] = ao;
  }
  const ii = b.ni;
  if (AOV[0] + AOV[2] > AOV[1] + AOV[3]) {
    b.idx[ii] = base; b.idx[ii + 1] = base + 1; b.idx[ii + 2] = base + 2; b.idx[ii + 3] = base; b.idx[ii + 4] = base + 2; b.idx[ii + 5] = base + 3;
  } else {
    b.idx[ii] = base + 1; b.idx[ii + 1] = base + 2; b.idx[ii + 2] = base + 3; b.idx[ii + 3] = base + 1; b.idx[ii + 4] = base + 3; b.idx[ii + 5] = base;
  }
  b.ni += 6; b.nv += 4;
}
const AOV = [0, 0, 0, 0];

function cross(b, x, y, z, id, i, tr, tg, tb, wx, wz) {
  b.ensure(8);
  const base = b.nv;
  const sky = ps[i], blk = Math.max(pl[i], EMIT[id]);
  const uvo = id * 12 + 4;
  const u0 = UV[uvo], v0 = UV[uvo + 1], u1 = UV[uvo + 2], v1 = UV[uvo + 3];
  let jx = 0, jz = 0;
  const isTorch = id === BLOCK.torch;
  if (!isTorch && id !== BLOCK.fire && id !== BLOCK.sugar_cane) {
    const h = ((wx * 73856093) ^ (wz * 19349663)) >>> 0;
    jx = ((h & 255) / 255 - 0.5) * 0.3; jz = (((h >> 8) & 255) / 255 - 0.5) * 0.3;
  }
  const lo = isTorch ? 0.42 : 0.04, hi = isTorch ? 0.58 : 0.96;
  const m = 255 * 0.95;
  for (let p = 0; p < 2; p++) {
    const ax = lo, az = p ? hi : lo, bx = hi, bz = p ? lo : hi;
    const o = base + p * 4;
    const px = [ax, ax, bx, bx], pz = [az, az, bz, bz], py = [0, 1, 1, 0];
    const us = [u0, u0, u1, u1], vs = [v1, v0, v0, v1];
    for (let k = 0; k < 4; k++) {
      const q = o + k;
      b.pos[q * 3] = x + px[k] + jx; b.pos[q * 3 + 1] = y + py[k]; b.pos[q * 3 + 2] = z + pz[k] + jz;
      b.uv[q * 2] = us[k]; b.uv[q * 2 + 1] = vs[k];
      b.col[q * 4] = tr * m; b.col[q * 4 + 1] = tg * m; b.col[q * 4 + 2] = tb * m; b.col[q * 4 + 3] = 255;
      b.lit[q * 4] = sky * 17; b.lit[q * 4 + 1] = blk * 17; b.lit[q * 4 + 2] = 0; b.lit[q * 4 + 3] = 0;
    }
    const ii = b.ni;
    b.idx[ii] = o; b.idx[ii + 1] = o + 1; b.idx[ii + 2] = o + 2; b.idx[ii + 3] = o; b.idx[ii + 4] = o + 2; b.idx[ii + 5] = o + 3;
    b.idx[ii + 6] = o; b.idx[ii + 7] = o + 2; b.idx[ii + 8] = o + 1; b.idx[ii + 9] = o; b.idx[ii + 10] = o + 3; b.idx[ii + 11] = o + 2;
    b.ni += 12;
  }
  b.nv += 8;
}

function fluidTop(c, lx, y, lz, id, above) {
  if (LIQUID[above] && above === id) return 1;
  const lvl = c.fluid.get(lx + (lz << 4) + (y << 8)) || 0;
  if (lvl >= 8) return 0.95;
  const maxL = id === LAVA ? 4 : 8;
  return Math.max(0.14, 0.9 - (lvl / maxL) * 0.75);
}

export function meshChunk(world, c, lod = 0) {
  cur = c;
  const yTop = fillPadded(world, c);
  bufO.reset(); bufT.reset();
  const x0 = c.cx * CS, z0 = c.cz * CS;
  for (let y = 0; y <= yTop; y++) {
    for (let z = 0; z < CS; z++) {
      for (let x = 0; x < CS; x++) {
        const i = (y + 1) * SY + (z + 1) * SZ + (x + 1);
        const id = pb[i];
        if (id === 0) continue;
        const shape = SHAPE[id];
        const ti = (x + z * CS) * 3;
        if (shape === 1) {
          if (lod && id !== BLOCK.torch && id !== BLOCK.fire && id !== BLOCK.sugar_cane) continue;
          let tr = 1, tg = 1, tb = 1;
          if (TINT_GRASS[id]) { tr = tintG[ti]; tg = tintG[ti + 1]; tb = tintG[ti + 2]; }
          cross(bufO, x, y, z, id, i, tr, tg, tb, x0 + x, z0 + z);
          continue;
        }
        if (shape === 2) {
          const above = pb[i + SY];
          const hh = fluidTop(c, x, y, z, id, above);
          const buf = bufT;
          const alpha = id === WATER ? 170 : 255;
          for (let f = 0; f < 6; f++) {
            const nid = pb[i + OFF[f]];
            if (nid === id) continue;
            if (OPAQUE[nid]) continue;
            if (LIQUID[nid] && f !== 2) continue;
            quad(buf, x, y, z, f, id, f === 2 ? 0 : f === 3 ? 2 : 1, 1, 1, 1, alpha, 0, i, hh, 0);
          }
          continue;
        }
        // cube
        const opaque = OPAQUE[id];
        const buf = (opaque || LEAVES[id] || id === CACTUS) ? bufO : bufT;
        const inset = id === CACTUS ? 0.0625 : 0;
        for (let f = 0; f < 6; f++) {
          const nid = pb[i + OFF[f]];
          if (!visible(id, nid)) continue;
          let tr = 1, tg = 1, tb = 1;
          if (f === 2 && id === GRASS_TOP) { tr = tintG[ti]; tg = tintG[ti + 1]; tb = tintG[ti + 2]; }
          else if (TINT_FOLIAGE[id]) { tr = tintF[ti]; tg = tintF[ti + 1]; tb = tintF[ti + 2]; }
          quad(buf, x, y, z, f, id, f === 2 ? 0 : f === 3 ? 2 : 1, tr, tg, tb, 255, 0, i, 1, inset);
        }
      }
    }
  }
  return { opaque: bufO.finish(), trans: bufT.finish(), yTop };
}
