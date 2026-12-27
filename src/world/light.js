// Sky + block light: flood-fill propagation and removal across loaded chunks.
import { CHUNK_SIZE as CS, WORLD_HEIGHT as WH } from './constants.js';
import { OPAQUE, ATT, EMIT } from './blocktables.js';
import { chunkKey } from './chunk.js';

const SKY = 0, BLK = 1;
const DX = [1, -1, 0, 0, 0, 0], DY = [0, 0, 1, -1, 0, 0], DZ = [0, 0, 0, 0, 1, -1];

export class Lighting {
  constructor(world) {
    this.w = world;
    this.capQ = 1 << 16; this.capR = 1 << 14;
    this.qx = new Int32Array(this.capQ); this.qy = new Int32Array(this.capQ); this.qz = new Int32Array(this.capQ);
    this.head = 0; this.tail = 0;
    this.rx = new Int32Array(this.capR); this.ry = new Int32Array(this.capR); this.rz = new Int32Array(this.capR); this.rl = new Uint8Array(this.capR);
    this.rh = 0; this.rt = 0;
    this._c = null; this._ck = -1;
  }

  chunkAt(x, z) {
    const cx = x >> 4, cz = z >> 4;
    const k = chunkKey(cx, cz);
    if (k === this._ck) return this._c;
    const c = this.w.chunks.get(k) || null;
    this._ck = k; this._c = c;
    return c;
  }
  reset() { this._ck = -1; this._c = null; }

  _push(x, y, z) {
    if (this.tail >= this.capQ) {
      const n = this.capQ * 2;
      const g = (a) => { const b = new Int32Array(n); b.set(a); return b; };
      this.qx = g(this.qx); this.qy = g(this.qy); this.qz = g(this.qz); this.capQ = n;
    }
    this.qx[this.tail] = x; this.qy[this.tail] = y; this.qz[this.tail] = z; this.tail++;
  }
  _pushR(x, y, z, l) {
    if (this.rt >= this.capR) {
      const n = this.capR * 2;
      const g = (a, T) => { const b = new T(n); b.set(a); return b; };
      this.rx = g(this.rx, Int32Array); this.ry = g(this.ry, Int32Array); this.rz = g(this.rz, Int32Array); this.rl = g(this.rl, Uint8Array); this.capR = n;
    }
    this.rx[this.rt] = x; this.ry[this.rt] = y; this.rz[this.rt] = z; this.rl[this.rt] = l; this.rt++;
  }

  get(ch, x, y, z) {
    if (y < 0) return 0;
    if (y >= WH) return ch === SKY ? 15 : 0;
    const c = this.chunkAt(x, z);
    if (!c) return 0;
    const i = (x & 15) + ((z & 15) << 4) + (y << 8);
    return ch === SKY ? c.sky[i] : c.blk[i];
  }

  _set(ch, c, x, y, z, v) {
    const lx = x & 15, lz = z & 15;
    const i = lx + (lz << 4) + (y << 8);
    if (ch === SKY) c.sky[i] = v; else c.blk[i] = v;
    this.w.markDirty(c);
    if (lx === 0) this.w.markDirtyAt(c.cx - 1, c.cz);
    else if (lx === 15) this.w.markDirtyAt(c.cx + 1, c.cz);
    if (lz === 0) this.w.markDirtyAt(c.cx, c.cz - 1);
    else if (lz === 15) this.w.markDirtyAt(c.cx, c.cz + 1);
  }

  // spread light from everything in the add-queue
  propagate(ch) {
    while (this.head < this.tail) {
      const x = this.qx[this.head], y = this.qy[this.head], z = this.qz[this.head]; this.head++;
      const L = this.get(ch, x, y, z);
      if (L <= 1) continue;
      for (let d = 0; d < 6; d++) {
        const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d];
        if (ny < 0 || ny >= WH) continue;
        const c = this.chunkAt(nx, nz);
        if (!c) continue;
        const i = (nx & 15) + ((nz & 15) << 4) + (ny << 8);
        const id = c.blocks[i];
        if (OPAQUE[id]) continue;
        let nl = L - 1;
        if (ch === SKY && d === 3 && L === 15 && !ATT[id]) nl = 15;
        const cur = ch === SKY ? c.sky[i] : c.blk[i];
        if (nl > cur) { this._set(ch, c, nx, ny, nz, nl); this._push(nx, ny, nz); }
      }
    }
    this.head = this.tail = 0;
  }

  // remove light previously at (x,y,z) with value `old`, then re-spread boundary light
  remove(ch, x, y, z, old) {
    const c0 = this.chunkAt(x, z);
    if (!c0 || old <= 0) return;
    this._set(ch, c0, x, y, z, 0);
    this.rh = this.rt = 0;
    this._pushR(x, y, z, old);
    while (this.rh < this.rt) {
      const rx = this.rx[this.rh], ry = this.ry[this.rh], rz = this.rz[this.rh], rl = this.rl[this.rh]; this.rh++;
      for (let d = 0; d < 6; d++) {
        const nx = rx + DX[d], ny = ry + DY[d], nz = rz + DZ[d];
        if (ny < 0 || ny >= WH) continue;
        const c = this.chunkAt(nx, nz);
        if (!c) continue;
        const i = (nx & 15) + ((nz & 15) << 4) + (ny << 8);
        const nl = ch === SKY ? c.sky[i] : c.blk[i];
        if (nl === 0) continue;
        if (nl < rl || (ch === SKY && d === 3 && rl === 15 && nl === 15)) {
          this._set(ch, c, nx, ny, nz, 0);
          this._pushR(nx, ny, nz, nl);
        } else {
          this._push(nx, ny, nz);
        }
      }
    }
    this.rh = this.rt = 0;
  }

  // Call after a block changed from oldId to newId at world coords.
  blockChanged(x, y, z, oldId, newId) {
    const same = OPAQUE[oldId] === OPAQUE[newId] && !!ATT[oldId] === !!ATT[newId] && EMIT[oldId] === EMIT[newId];
    const c = this.chunkAt(x, z);
    if (!c) return;
    const lx = x & 15, lz = z & 15;
    // sky-height bookkeeping
    const blocksSky = OPAQUE[newId] || ATT[newId];
    const hcol = lx + (lz << 4);
    if (blocksSky) { if (y + 1 > c.height[hcol]) c.height[hcol] = y + 1; }
    else if (y + 1 === c.height[hcol]) c.recomputeColumnHeight(lx, lz);
    if (newId !== 0 && y + 1 > c.maxY) c.maxY = y + 1;
    if (same) return;
    for (let ch = 0; ch < 2; ch++) {
      const old = this.get(ch, x, y, z);
      if (old > 0) this.remove(ch, x, y, z, old);
      if (ch === BLK && EMIT[newId] > 0) { this._set(BLK, c, x, y, z, EMIT[newId]); this._push(x, y, z); }
      if (!OPAQUE[newId]) {
        for (let d = 0; d < 6; d++) {
          const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d];
          if (ny < 0 || ny >= WH) { if (ch === SKY && ny >= WH) { this._set(SKY, c, x, y, z, Math.max(this.get(SKY, x, y, z), 15)); this._push(x, y, z); } continue; }
          if (this.get(ch, nx, ny, nz) > 0) this._push(nx, ny, nz);
        }
        if (ch === SKY && y === WH - 1) { this._set(SKY, c, x, y, z, 15); this._push(x, y, z); }
      }
      this.propagate(ch);
    }
  }

  // Initial lighting for a freshly generated chunk (blocks and heights computed).
  initChunk(c) {
    const w = this.w;
    this.reset();
    c.computeHeights();
    const sky = c.sky, blk = c.blk, blocks = c.blocks;
    sky.fill(0); blk.fill(0);
    const x0 = c.cx * CS, z0 = c.cz * CS;
    this.head = this.tail = 0;
    const nW = w.chunks.get(chunkKey(c.cx - 1, c.cz)), nE = w.chunks.get(chunkKey(c.cx + 1, c.cz));
    const nN = w.chunks.get(chunkKey(c.cx, c.cz - 1)), nS = w.chunks.get(chunkKey(c.cx, c.cz + 1));
    const hAt = (lx, lz) => {
      if (lx < 0) return nW ? nW.height[15 + (lz << 4)] : 0;
      if (lx > 15) return nE ? nE.height[(lz << 4)] : 0;
      if (lz < 0) return nN ? nN.height[lx + (15 << 4)] : 0;
      if (lz > 15) return nS ? nS.height[lx] : 0;
      return c.height[lx + (lz << 4)];
    };
    for (let lz = 0; lz < CS; lz++) for (let lx = 0; lx < CS; lx++) {
      const col = lx + (lz << 4);
      const h = c.height[col];
      for (let y = h; y < WH; y++) sky[col + (y << 8)] = 15;
      if (h > 0 && h < WH + 1) {
        const id = blocks[col + ((h - 1) << 8)];
        if (!OPAQUE[id]) { sky[col + ((h - 1) << 8)] = 14; this._push(x0 + lx, h - 1, z0 + lz); }
      }
      const nh = Math.max(hAt(lx - 1, lz), hAt(lx + 1, lz), hAt(lx, lz - 1), hAt(lx, lz + 1));
      for (let y = h; y < nh && y < WH; y++) this._push(x0 + lx, y, z0 + lz);
    }
    // register before cross-chunk spreading
    w.chunks.set(c.key, c);
    this.reset();
    this.propagate(SKY);
    // block light emitters
    const maxY = c.maxY;
    for (let y = 0; y < maxY; y++) {
      const base = y << 8;
      for (let i = 0; i < 256; i++) {
        const e = EMIT[blocks[base + i]];
        if (!e) continue;
        const lx = i & 15, lz = i >> 4;
        // only emitters touching non-opaque space matter
        let exposed = y === 0 || y === WH - 1;
        if (!exposed) exposed = !OPAQUE[blocks[base + i + 256]] || !OPAQUE[blocks[base + i - 256]];
        if (!exposed) {
          for (let d = 0; d < 4 && !exposed; d++) {
            const nx = lx + DX[d], nz = lz + (d === 2 ? 1 : d === 3 ? -1 : 0);
            if (nx < 0 || nx > 15 || nz < 0 || nz > 15) exposed = true;
            else if (!OPAQUE[blocks[nx + (nz << 4) + (y << 8)]]) exposed = true;
          }
        }
        blk[base + i] = e;
        if (exposed) this._push(x0 + lx, y, z0 + lz);
      }
    }
    this.propagate(BLK);
    // pull light in from loaded neighbours / push ours out across borders
    this._borders(c, SKY); this._borders(c, BLK);
    c.lit = true;
    w.markDirty(c);
  }

  _borders(c, ch) {
    const arr = (cc) => (ch === SKY ? cc.sky : cc.blk);
    const x0 = c.cx * CS, z0 = c.cz * CS;
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dx, dz] of dirs) {
      const n = this.w.chunks.get(chunkKey(c.cx + dx, c.cz + dz));
      if (!n || !n.lit) continue;
      const na = arr(n), ca = arr(c);
      for (let y = 0; y < WH; y++) for (let t = 0; t < CS; t++) {
        // neighbour border cell and ours
        let nlx, nlz, clx, clz;
        if (dx) { nlx = dx < 0 ? 15 : 0; nlz = t; clx = dx < 0 ? 0 : 15; clz = t; }
        else { nlx = t; nlz = dz < 0 ? 15 : 0; clx = t; clz = dz < 0 ? 0 : 15; }
        const nv = na[nlx + (nlz << 4) + (y << 8)];
        if (nv > 1) this._push(n.cx * CS + nlx, y, n.cz * CS + nlz);
        const cv = ca[clx + (clz << 4) + (y << 8)];
        if (cv > 1) this._push(x0 + clx, y, z0 + clz);
      }
    }
    this.propagate(ch);
  }
}
