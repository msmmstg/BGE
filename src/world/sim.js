// World simulation: fluids, fire, falling blocks, plant support, TNT/explosions.
import * as THREE from 'three';
import { BLOCKS, BLOCK, SOLID, LIQUID, FLAM, GRAV, PLANT, REPLACEABLE } from './blocktables.js';
import { WORLD_HEIGHT as WH } from './constants.js';

const WATER = BLOCK.water, LAVA = BLOCK.lava, FIRE = BLOCK.fire, TNT = BLOCK.tnt, TORCH = BLOCK.torch;
const CACTUS = BLOCK.cactus, CANE = BLOCK.sugar_cane;
const HDIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIRS6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

const ck = (x, y, z) => ((x + 1048576) * 2097152 + (z + 1048576)) * 128 + y;
function unck(k, out) {
  const y = k % 128; const r = (k - y) / 128; const zz = r % 2097152;
  out.y = y; out.z = zz - 1048576; out.x = (r - zz) / 2097152 - 1048576;
}
const U = { x: 0, y: 0, z: 0 };

export class Simulation {
  constructor(world) {
    this.w = world;
    this.time = 0;
    this.fluidQ = new Map(); // key -> due time
    this.blockQ = new Set();
    this.fires = new Map(); // key -> { next, age }
    this.falling = [];
    this.timers = [];
    this.geoCache = new Map();
    this.enabled = true;
  }

  onChunkLoaded() {}
  onChunkUnloaded() {}

  // ---- hooks ---------------------------------------------------------------------
  onBlockChanged(x, y, z, old, id) {
    if (!this.enabled) return;
    if (old === FIRE && id !== FIRE) this.fires.delete(ck(x, y, z));
    if (id === FIRE) this.fires.set(ck(x, y, z), { next: this.time + 0.5 + Math.random(), age: 0 });
    this._touch(x, y, z);
    for (const d of DIRS6) this._touch(x + d[0], y + d[1], z + d[2]);
  }

  _touch(x, y, z) {
    if (y < 0 || y >= WH) return;
    const id = this.w.getBlock(x, y, z);
    if (LIQUID[id]) { const k = ck(x, y, z); if (!this.fluidQ.has(k)) this.fluidQ.set(k, this.time + (id === WATER ? 0.2 : 1.0)); }
    else if (GRAV[id] || PLANT[id] || id === CACTUS || id === FIRE) this.blockQ.add(ck(x, y, z));
  }

  // ---- main update ----------------------------------------------------------------
  update(dt) {
    this.time += dt;
    const t = this.time;
    if (this.timers.length) {
      for (let i = this.timers.length - 1; i >= 0; i--) if (this.timers[i].t <= t) { const f = this.timers[i].fn; this.timers.splice(i, 1); f(); }
    }
    if (this.blockQ.size) {
      let n = 0;
      for (const k of this.blockQ) {
        this.blockQ.delete(k);
        unck(k, U); this._blockUpdate(U.x, U.y, U.z);
        if (++n > 300) break;
      }
    }
    if (this.fluidQ.size) {
      let n = 0;
      for (const [k, due] of this.fluidQ) {
        if (due > t) continue;
        this.fluidQ.delete(k);
        unck(k, U); this._tickFluid(U.x, U.y, U.z);
        if (++n > 250) break;
      }
    }
    if (this.fires.size) {
      let n = 0;
      for (const [k, f] of this.fires) {
        if (f.next > t) continue;
        unck(k, U); this._tickFire(k, f, U.x, U.y, U.z);
        if (++n > 60) break;
      }
    }
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.t += dt;
      const p = Math.min(1, f.t / f.T);
      f.mesh.position.y = f.y0 + (f.y1 - f.y0) * (p * p);
      if (p >= 1) { this._land(f); this.falling.splice(i, 1); }
    }
  }

  // ---- block updates (support, gravity) --------------------------------------------------
  _blockUpdate(x, y, z) {
    const w = this.w;
    const id = w.getBlock(x, y, z);
    if (id === 0) return;
    if (GRAV[id]) {
      const below = w.getBlock(x, y - 1, z);
      if (y > 0 && !SOLID[below]) this._startFall(x, y, z, id);
      return;
    }
    if (id === FIRE) {
      const below = w.getBlock(x, y - 1, z);
      if (!SOLID[below] && !this._flamNeighbor(x, y, z)) this._remove(x, y, z, false);
      return;
    }
    if (PLANT[id] || id === CACTUS) {
      const below = w.getBlock(x, y - 1, z);
      let ok = SOLID[below] === 1;
      if (id === TORCH && !ok) ok = !!(SOLID[w.getBlock(x + 1, y, z)] || SOLID[w.getBlock(x - 1, y, z)] || SOLID[w.getBlock(x, y, z + 1)] || SOLID[w.getBlock(x, y, z - 1)]);
      if (id === CANE && below === CANE) ok = true;
      if (!ok) this._remove(x, y, z, true);
    }
  }

  _remove(x, y, z, drop) {
    const w = this.w, id = w.getBlock(x, y, z);
    w.setBlock(x, y, z, 0);
    if (drop) {
      w.game.drops?.dropFromBlock?.(id, x, y, z, null);
      w.game.events.emit('blockBroken', { x, y, z, id, byPlayer: false });
    }
  }

  _flamNeighbor(x, y, z) {
    for (const d of DIRS6) if (FLAM[this.w.getBlock(x + d[0], y + d[1], z + d[2])]) return true;
    return false;
  }

  // ---- falling blocks --------------------------------------------------------------------------
  _startFall(x, y, z, id) {
    const w = this.w;
    let y1 = y;
    while (y1 > 0 && !SOLID[w.getBlock(x, y1 - 1, z)]) y1--;
    if (y1 === y) return;
    w.setBlock(x, y, z, 0);
    const mesh = new THREE.Mesh(this._geo(id), this._fallMat());
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    w.group.add(mesh);
    this.falling.push({ mesh, x, z, id, y0: y + 0.5, y1: y1 + 0.5, t: 0, T: Math.max(0.12, Math.sqrt(2 * (y - y1) / 22)), ty: y1 });
  }

  _land(f) {
    const w = this.w;
    w.group.remove(f.mesh);
    const at = w.getBlock(f.x, f.ty, f.z);
    if (w.isLoaded(f.x, f.z) && !SOLID[at]) w.setBlock(f.x, f.ty, f.z, f.id);
    else w.game.drops?.dropFromBlock?.(f.id, f.x, f.ty + 1, f.z, null);
  }

  _fallMat() {
    if (!this._fm) this._fm = new THREE.MeshBasicMaterial({ map: this.w._materials?.U.map.value, color: 0xdddddd });
    return this._fm;
  }

  _geo(id) {
    let g = this.geoCache.get(id);
    if (g) return g;
    g = new THREE.BoxGeometry(1, 1, 1);
    const tex = this.w.game.textures;
    const uv = g.attributes.uv;
    const face = (f) => { const b = BLOCKS[id]; try { return tex.uv(b.tex[f]); } catch { return { u0: 0, v0: 0, u1: 1, v1: 1 }; } };
    // BoxGeometry order: +x,-x,+y,-y,+z,-z (4 verts each); atlas v runs top-down (flipY = false)
    for (let i = 0; i < 24; i++) {
      const f = face(i >= 8 && i < 12 ? 'top' : i >= 12 && i < 16 ? 'bottom' : 'side');
      const u = uv.getX(i), v = uv.getY(i);
      uv.setXY(i, f.u0 + u * (f.u1 - f.u0), f.v1 + v * (f.v0 - f.v1));
    }
    this.geoCache.set(id, g);
    return g;
  }

  // ---- fluids ------------------------------------------------------------------------------------
  _setFluid(x, y, z, id, level) { return this.w.setBlock(x, y, z, id, { force: true, level }); }
  _lvl(x, y, z) { return this.w.getFluidLevel(x, y, z); }

  _tickFluid(x, y, z) {
    const w = this.w;
    const id = w.getBlock(x, y, z);
    if (!LIQUID[id]) return;
    if (!w.isLoaded(x, z)) return;
    const isWater = id === WATER;
    const maxL = isWater ? 7 : 3;
    let level = this._lvl(x, y, z);

    if (!isWater) {
      for (const d of DIRS6) {
        if (w.getBlock(x + d[0], y + d[1], z + d[2]) === WATER) {
          w.setBlock(x, y, z, level === 0 ? BLOCK.obsidian : BLOCK.cobblestone);
          w.game.events.emit('splash', { pos: { x: x + 0.5, y: y + 0.5, z: z + 0.5 } });
          return;
        }
      }
      if (Math.random() < 0.25) this._lavaIgnite(x, y, z);
    }

    if (level !== 0) {
      let nl = Infinity;
      if (w.getBlock(x, y + 1, z) === id) nl = 8;
      else {
        let srcs = 0;
        for (const [dx, dz] of HDIRS) {
          if (w.getBlock(x + dx, y, z + dz) !== id) continue;
          const lv = this._lvl(x + dx, y, z + dz);
          if (lv === 0) srcs++;
          const eff = lv === 8 ? 0 : lv;
          if (eff + 1 < nl) nl = eff + 1;
        }
        if (isWater && srcs >= 2) {
          const below = w.getBlock(x, y - 1, z);
          if (SOLID[below] || (below === id && this._lvl(x, y - 1, z) === 0)) nl = 0;
        }
      }
      if (nl === Infinity || (nl !== 8 && nl > maxL)) { w.setBlock(x, y, z, 0); return; }
      if (nl !== level) { this._setFluid(x, y, z, id, nl); level = nl; }
    }

    const below = w.getBlock(x, y - 1, z);
    if (y > 0) {
      if (below === 0 || (REPLACEABLE[below] && !LIQUID[below]) || (PLANT[below] && !SOLID[below])) {
        this._setFluid(x, y - 1, z, id, 8);
        return;
      }
      if (LIQUID[below] && below !== id) {
        if (isWater) w.setBlock(x, y - 1, z, this._lvl(x, y - 1, z) === 0 ? BLOCK.obsidian : BLOCK.cobblestone);
        else w.setBlock(x, y, z, BLOCK.stone);
        return;
      }
    }
    const eff = level === 8 ? 0 : level;
    const solidBelow = SOLID[below] || below === id;
    if (!solidBelow && y > 0 && level !== 0 && level !== 8) return;
    const nl = eff + 1;
    if (nl > maxL) return;
    for (const [dx, dz] of HDIRS) {
      const nx = x + dx, nz = z + dz;
      const n = w.getBlock(nx, y, nz);
      if (n === 0 || (REPLACEABLE[n] && !LIQUID[n]) || (PLANT[n] && !SOLID[n])) {
        if (PLANT[n]) w.game.drops?.dropFromBlock?.(n, nx, y, nz, null);
        this._setFluid(nx, y, nz, id, nl);
      } else if (n === id) {
        const l2 = this._lvl(nx, y, nz);
        if (l2 > nl && l2 !== 8) this._setFluid(nx, y, nz, id, nl);
      } else if (LIQUID[n]) {
        if (isWater) w.setBlock(nx, y, nz, this._lvl(nx, y, nz) === 0 ? BLOCK.obsidian : BLOCK.cobblestone);
        else w.setBlock(x, y, z, BLOCK.cobblestone);
      }
    }
  }

  _lavaIgnite(x, y, z) {
    const w = this.w;
    const tx = x + ((Math.random() * 3) | 0) - 1, tz = z + ((Math.random() * 3) | 0) - 1, ty = y + 1 + ((Math.random() * 2) | 0);
    if (w.getBlock(tx, ty, tz) === 0 && this._flamNeighbor(tx, ty, tz)) this.ignite(tx, ty, tz);
  }

  // ---- fire -------------------------------------------------------------------------------------------
  ignite(x, y, z) {
    const w = this.w;
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    const id = w.getBlock(x, y, z);
    if (id === TNT) { w.setBlock(x, y, z, 0); this.primeTNT(x, y, z); return true; }
    if (id === FIRE || LIQUID[id] || !(id === 0 || REPLACEABLE[id])) return false;
    if (!SOLID[w.getBlock(x, y - 1, z)] && !this._flamNeighbor(x, y, z)) return false;
    w.setBlock(x, y, z, FIRE);
    w.game.events.emit('fireStarted', { x, y, z });
    return true;
  }

  _tickFire(k, f, x, y, z) {
    const w = this.w;
    if (w.getBlock(x, y, z) !== FIRE) { this.fires.delete(k); return; }
    if (!w.isLoaded(x, z)) { f.next = this.time + 2; return; }
    f.age++;
    f.next = this.time + 0.6 + Math.random() * 0.9;
    let maxFlam = 0;
    for (const d of DIRS6) {
      const nx = x + d[0], ny = y + d[1], nz = z + d[2];
      const nid = w.getBlock(nx, ny, nz);
      const fl = FLAM[nid];
      if (!fl) continue;
      if (fl > maxFlam) maxFlam = fl;
      if (Math.random() * 100 < fl * 0.6 + 1) {
        if (nid === TNT) { w.setBlock(nx, ny, nz, 0); this.primeTNT(nx, ny, nz); continue; }
        if (Math.random() < 0.45 && d[1] !== -1) w.setBlock(nx, ny, nz, FIRE);
        else w.setBlock(nx, ny, nz, 0);
      }
    }
    if (this.fires.size < 500) {
      for (let i = 0; i < 3; i++) {
        const tx = x + ((Math.random() * 3) | 0) - 1, ty = y + ((Math.random() * 4) | 0) - 1, tz = z + ((Math.random() * 3) | 0) - 1;
        if (w.getBlock(tx, ty, tz) !== 0) continue;
        let best = 0;
        for (const d of DIRS6) { const fl = FLAM[w.getBlock(tx + d[0], ty + d[1], tz + d[2])]; if (fl > best) best = fl; }
        if (best && Math.random() * 100 < best * 0.5) this.ignite(tx, ty, tz);
      }
    }
    if (w.getBlock(x, y, z) !== FIRE) return;
    const below = w.getBlock(x, y - 1, z);
    if (!maxFlam && f.age > 3 + Math.random() * 5) w.setBlock(x, y, z, 0);
    else if (!SOLID[below] && !maxFlam) w.setBlock(x, y, z, 0);
    else if (f.age > 200) w.setBlock(x, y, z, 0);
  }

  // ---- TNT / explosions ---------------------------------------------------------------------------------
  primeTNT(x, y, z, fuse = 3) {
    const w = this.w;
    this.timers.push({
      t: this.time + fuse,
      fn: () => {
        const m = w.game.mobs;
        if (m?.explode) m.explode(x + 0.5, y + 0.5, z + 0.5, 4, { source: 'tnt' }); // breaks blocks, hurts, emits `explosion`
        else { this.explode({ x: x + 0.5, y: y + 0.5, z: z + 0.5, radius: 4, source: 'tnt' }); w.game.events.emit('explosion', { x: x + 0.5, y: y + 0.5, z: z + 0.5, radius: 4, source: 'tnt' }); }
      },
    });
    w.game.events.emit('fuseLit', { x, y, z });
  }

  explode(e) {
    const w = this.w;
    const r = Math.min(10, e.radius || 3);
    const cx = Math.floor(e.x), cy = Math.floor(e.y), cz = Math.floor(e.z);
    const R = Math.ceil(r);
    for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > r) continue;
      const x = cx + dx, y = cy + dy, z = cz + dz;
      const id = w.getBlock(x, y, z);
      if (id === 0 || id === BLOCK.bedrock || id === BLOCK.obsidian || LIQUID[id]) continue;
      if (Math.random() > 1.1 - (d / r) * 0.8) continue;
      if (id === TNT) { w.setBlock(x, y, z, 0); this.primeTNT(x, y, z, 0.3 + Math.random() * 0.5); continue; }
      w.setBlock(x, y, z, 0);
      if (Math.random() < 0.25) w.game.drops?.dropFromBlock?.(id, x, y, z, null);
      if (e.source === 'tnt' && Math.random() < 0.04) this.ignite(x, y, z);
    }
  }
}
