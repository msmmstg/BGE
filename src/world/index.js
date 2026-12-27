import * as THREE from 'three';
import { BLOCKS, BLOCK, OPAQUE, SOLID, LIQUID, SHAPE, EMIT, FLAM, FIREDMG, PLANT, REPLACEABLE } from './blocktables.js';
import { CHUNK_SIZE as CS, WORLD_HEIGHT as WH, SEA_LEVEL, RENDER_DISTANCE } from './constants.js';
import { Chunk, chunkKey } from './chunk.js';
import { Lighting } from './light.js';
import { generateChunk } from './generator.js';
import { getTerrain } from './terrain.js';
import { BIOMES } from './biomes.js';
import { meshChunk, setAtlasLookup } from './mesher.js';
import { createWorldMaterials } from './shader.js';
import { Simulation } from './sim.js';

const BEDROCK = BLOCK.bedrock;

// Software rasterisers (SwiftShader/llvmpipe) are fill-rate bound; default to a shorter view there.
function isSoftwareGL(renderer) {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    return /swiftshader|llvmpipe|software|softpipe/i.test(name);
  } catch (e) { return false; }
}

export class World {
  constructor(game) {
    this.game = game;
    this.seed = game.seed | 0;
    this.chunks = new Map();
    this.saved = new Map(); // edited chunks that were unloaded
    this.renderDistance = RENDER_DISTANCE;
    const rd = Number(game.params?.get('rd') ?? game.params?.get('renderDistance'));
    if (rd >= 2) this.renderDistance = Math.min(16, rd | 0);
    else if (isSoftwareGL(game.renderer)) this.renderDistance = Math.min(this.renderDistance, 3);
    this.group = new THREE.Group();
    this.group.name = 'world';
    game.scene.add(this.group);
    this.light = new Lighting(this);
    this.terrain = getTerrain(this.seed);
    this.dirty = new Set();
    this.incoming = [];
    this.requested = new Set();
    this.budget = 6; // ms per frame for generation/lighting/meshing
    this.spawnPoint = { x: 0.5, y: 80, z: 0.5 };
    this._k = -1; this._c = null;
    this._pcx = 1e9; this._pcz = 1e9; this._wantRD = -1;
    this.wanted = [];
    this.workers = [];
    this.inflight = 0;
    this.meshCount = 0;
    this.stats = { chunks: 0, meshed: 0, queued: 0, pendingGen: 0, genMs: 0, meshMs: 0, lightMs: 0 };
    this.sim = new Simulation(this);
    this._materials = null;
    this._workersTried = false;
    this._tmpV = new THREE.Vector3();
  }

  // ---- lifecycle -----------------------------------------------------------
  _setupMaterials() {
    const tex = this.game.textures;
    let atlas = tex?.atlas;
    if (atlas && typeof tex.uv === 'function') {
      setAtlasLookup((id, face) => {
        if (typeof tex.blockFaceUV === 'function') return tex.blockFaceUV(id, face);
        const b = BLOCKS[id];
        return tex.uv(b.tex[face]);
      });
    } else {
      // flat-colour fallback atlas
      const c = document.createElement('canvas'); c.width = c.height = 16;
      const g = c.getContext('2d'); g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 16, 16);
      atlas = new THREE.CanvasTexture(c);
      atlas.magFilter = atlas.minFilter = THREE.NearestFilter; atlas.colorSpace = THREE.SRGBColorSpace;
      setAtlasLookup(() => ({ u0: 0.1, v0: 0.1, u1: 0.9, v1: 0.9 }));
    }
    atlas.magFilter = THREE.NearestFilter; atlas.minFilter = THREE.NearestFilter; atlas.generateMipmaps = false;
    this._materials = createWorldMaterials(atlas);
  }

  async init() {
    this._setupMaterials();
    const sp = this.terrain.findSpawn();
    const pcx = sp.x >> 4, pcz = sp.z >> 4;
    this.loadSync(pcx, pcz, 3);
    this.spawnPoint = this.findSafeSpawn(sp.x, sp.z);
    this._startWorkers();
  }

  // Nearest column (spiral from x,z) with open sky, two free blocks of headroom and solid, dry ground.
  findSafeSpawn(x, z) {
    for (let r = 0; r <= 24; r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const px = x + dx, pz = z + dz;
        if (!this.isLoaded(px, pz)) continue;
        const y = this.surfaceY(px, pz);
        if (y <= SEA_LEVEL || y > 110) continue;
        const below = this.getBlock(px, y - 1, pz);
        if (!SOLID[below] || LIQUID[below]) continue;
        if (SOLID[this.getBlock(px, y, pz)] || SOLID[this.getBlock(px, y + 1, pz)] || LIQUID[this.getBlock(px, y, pz)]) continue;
        if (this.skyLightAt(px, y + 1, pz) < 14) continue;
        return { x: px + 0.5, y, z: pz + 0.5 };
      }
    }
    return { x: x + 0.5, y: this.surfaceY(x, z), z: z + 0.5 };
  }

  _startWorkers() {
    if (this._workersTried) return;
    this._workersTried = true;
    try {
      const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL('./gen.worker.js', import.meta.url), { type: 'module' });
        w.onmessage = (e) => { this.inflight--; this.incoming.push(e.data); };
        w.onerror = (e) => { console.warn('[world] worker failed, falling back to main thread', e.message); this.workers = []; this.inflight = 0; this.requested.clear(); };
        this.workers.push(w);
      }
    } catch (e) { this.workers = []; }
  }

  dispose() {
    for (const w of this.workers) w.terminate();
    for (const c of this.chunks.values()) this._disposeMesh(c);
    this.game.scene.remove(this.group);
  }

  // ---- chunk management ------------------------------------------------------
  getChunk(cx, cz) { return this.chunks.get(chunkKey(cx, cz)) || null; }

  markDirty(c) { if (c && !c.dirty) { c.dirty = true; this.dirty.add(c); } }
  markDirtyAt(cx, cz) { const c = this.chunks.get(chunkKey(cx, cz)); if (c) this.markDirty(c); }

  _addChunk(data) {
    const key = chunkKey(data.cx, data.cz);
    if (this.chunks.has(key)) return null;
    const c = new Chunk(data.cx, data.cz, data.blocks, data.biomes);
    if (data.fluid) c.fluid = data.fluid;
    if (data.modified) c.modified = true;
    this._k = -1;
    const t0 = performance.now();
    this.light.initChunk(c);
    this.stats.lightMs = performance.now() - t0;
    this.sim.onChunkLoaded(c);
    return c;
  }

  _generate(cx, cz) {
    const key = chunkKey(cx, cz);
    const sv = this.saved.get(key);
    if (sv) { this.saved.delete(key); return { cx, cz, blocks: sv.blocks, biomes: sv.biomes, fluid: sv.fluid, modified: true }; }
    const t0 = performance.now();
    const r = generateChunk(this.seed, cx, cz);
    this.stats.genMs = performance.now() - t0;
    return { cx, cz, blocks: r.blocks, biomes: r.biomes };
  }

  // Synchronously generate, light and mesh everything within `radius` chunks (used at start-up and by tests).
  loadSync(pcx, pcz, radius) {
    const list = [];
    for (let dz = -radius - 1; dz <= radius + 1; dz++) for (let dx = -radius - 1; dx <= radius + 1; dx++) list.push([pcx + dx, pcz + dz, dx * dx + dz * dz]);
    list.sort((a, b) => a[2] - b[2]);
    for (const [cx, cz] of list) if (!this.chunks.has(chunkKey(cx, cz))) this._addChunk(this._generate(cx, cz));
    for (const [cx, cz] of list) {
      const c = this.getChunk(cx, cz);
      if (c && Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) <= radius && (c.dirty || !c.meshed)) this._mesh(c);
    }
  }

  _mesh(c) {
    const t0 = performance.now();
    const r = meshChunk(this, c);
    this._applyMesh(c, r);
    c.dirty = false; c.meshed = true;
    this.dirty.delete(c);
    this.stats.meshMs = performance.now() - t0;
  }

  _disposeMesh(c) {
    if (!c.mesh) return;
    for (const m of [c.mesh.opaque, c.mesh.trans]) if (m) { this.group.remove(m); m.geometry.dispose(); }
    c.mesh = null;
  }

  _makeMesh(d, material, c, order) {
    if (!d) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
    g.setAttribute('aColor', new THREE.BufferAttribute(d.col, 4, true));
    g.setAttribute('aLight', new THREE.BufferAttribute(d.lit, 4, true));
    g.setIndex(new THREE.BufferAttribute(d.idx, 1));
    const top = Math.max(16, c.maxY + 1);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(CS, top, CS));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(CS / 2, top / 2, CS / 2), Math.sqrt(CS * CS * 2 + top * top) / 2 + 1);
    const m = new THREE.Mesh(g, material);
    m.position.set(c.cx * CS, 0, c.cz * CS);
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.renderOrder = order;
    this.group.add(m);
    return m;
  }

  _applyMesh(c, r) {
    this._disposeMesh(c);
    c.mesh = {
      opaque: this._makeMesh(r.opaque, this._materials.opaque, c, 0),
      trans: this._makeMesh(r.trans, this._materials.trans, c, 1),
    };
  }

  setRenderDistance(n) { this.renderDistance = Math.max(2, Math.min(16, n | 0)); this._wantRD = -1; }

  _neighborsLit(c) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const n = this.chunks.get(chunkKey(c.cx + dx, c.cz + dz));
      if (!n || !n.lit) return false;
    }
    return true;
  }

  _updateWanted(pcx, pcz) {
    const rd = this.renderDistance;
    if (pcx === this._pcx && pcz === this._pcz && rd === this._wantRD) return;
    this._pcx = pcx; this._pcz = pcz; this._wantRD = rd;
    const list = [];
    const gr = rd + 1;
    for (let dz = -gr; dz <= gr; dz++) for (let dx = -gr; dx <= gr; dx++) {
      const d2 = dx * dx + dz * dz;
      if (d2 <= (gr + 0.5) * (gr + 0.5)) list.push([pcx + dx, pcz + dz, d2]);
    }
    list.sort((a, b) => a[2] - b[2]);
    this.wanted = list;
    // unload far chunks
    const ur = (rd + 3) * (rd + 3);
    for (const c of [...this.chunks.values()]) {
      const dx = c.cx - pcx, dz = c.cz - pcz;
      if (dx * dx + dz * dz > ur) this._unload(c);
    }
  }

  _unload(c) {
    if (c.modified) this.saved.set(c.key, { blocks: c.blocks, biomes: c.biomes, fluid: c.fluid });
    this._disposeMesh(c);
    this.sim.onChunkUnloaded(c);
    this.chunks.delete(c.key);
    this.dirty.delete(c);
    this._k = -1; this.light.reset();
  }

  update(dt) {
    const p = this.game.player?.position;
    const px = p ? p.x : this.spawnPoint.x, pz = p ? p.z : this.spawnPoint.z;
    const pcx = Math.floor(px / CS), pcz = Math.floor(pz / CS);
    this._updateWanted(pcx, pcz);
    const t0 = performance.now();
    const budget = this.budget;

    // 1. request generation
    const maxInflight = this.workers.length ? this.workers.length * 2 : 0;
    let sent = 0;
    for (const [cx, cz] of this.wanted) {
      const key = chunkKey(cx, cz);
      if (this.chunks.has(key) || this.requested.has(key)) continue;
      if (this.workers.length) {
        if (this.inflight >= maxInflight) break;
        if (this.saved.has(key)) { this.incoming.push(this._generate(cx, cz)); this.requested.add(key); continue; }
        this.requested.add(key);
        this.workers[(this.inflight + sent) % this.workers.length].postMessage({ cx, cz, seed: this.seed });
        this.inflight++; sent++;
      } else {
        // main-thread fallback: one chunk per iteration within budget
        this.requested.add(key);
        this.incoming.push(this._generate(cx, cz));
        if (performance.now() - t0 > budget * 0.4) break;
      }
    }

    // 2. integrate generated chunks (light init), nearest first
    if (this.incoming.length) {
      this.incoming.sort((a, b) => ((a.cx - pcx) ** 2 + (a.cz - pcz) ** 2) - ((b.cx - pcx) ** 2 + (b.cz - pcz) ** 2));
      let n = 0;
      while (this.incoming.length && (n === 0 || performance.now() - t0 < budget * 0.6)) {
        const d = this.incoming.shift();
        this.requested.delete(chunkKey(d.cx, d.cz));
        const dx = d.cx - pcx, dz = d.cz - pcz;
        if (dx * dx + dz * dz > (this.renderDistance + 3) ** 2) continue;
        this._addChunk(d); n++;
      }
    }

    // 3. mesh dirty chunks (nearest first, urgent edits first)
    if (this.dirty.size) {
      const rd2 = (this.renderDistance + 0.5) ** 2;
      let meshed = 0;
      while (this.dirty.size && (meshed === 0 || performance.now() - t0 < budget)) {
        let best = null, bd = Infinity;
        for (const c of this.dirty) {
          if (!c.lit) continue;
          const dx = c.cx - pcx, dz = c.cz - pcz;
          let d = dx * dx + dz * dz;
          if (d > rd2) continue;
          if (c.urgent) d = -1;
          if (d < bd && this._neighborsLit(c)) { bd = d; best = c; }
        }
        if (!best) break;
        best.urgent = false;
        this._mesh(best);
        meshed++;
      }
    }

    this.sim.update(dt);
    this._updateUniforms();
    this._cullFogged(px, pz);
    this.stats.chunks = this.chunks.size;
    this.stats.queued = this.dirty.size;
    this.stats.pendingGen = this.incoming.length + this.requested.size;
  }

  // chunks entirely inside opaque fog are not drawn
  _cullFogged(px, pz) {
    const far = this._materials ? this._materials.U.uFogFar.value : 1e9;
    for (const c of this.chunks.values()) {
      if (!c.mesh) continue;
      const dx = Math.max(0, Math.abs(c.cx * CS + 8 - px) - 8), dz = Math.max(0, Math.abs(c.cz * CS + 8 - pz) - 8);
      const vis = dx * dx + dz * dz < far * far;
      if (c.mesh.opaque) c.mesh.opaque.visible = vis;
      if (c.mesh.trans) c.mesh.trans.visible = vis;
    }
  }

  _updateUniforms() {
    if (!this._materials) return;
    const U = this._materials.U, env = this.game.env;
    if (env) {
      U.uSky.value = env.skyBrightness ?? 1;
      if (env.skyTint) U.uSkyTint.value.copy(env.skyTint);
      if (env.fogColor) U.uFogColor.value.copy(env.fogColor);
      U.uFogNear.value = env.fogNear ?? this.renderDistance * 12;
      U.uFogFar.value = env.fogFar ?? this.renderDistance * 16;
    } else {
      U.uFogNear.value = this.renderDistance * 12; U.uFogFar.value = this.renderDistance * 16;
    }
  }

  // true once streaming has nothing left to do around the player
  isIdle() {
    return !this.incoming.length && this.requested.size === 0 && ![...this.dirty].some((c) => c.lit && this._neighborsLit(c) && this._inRange(c));
  }
  _inRange(c) { return (c.cx - this._pcx) ** 2 + (c.cz - this._pcz) ** 2 <= (this.renderDistance + 0.5) ** 2; }

  // Debug/test helper: load and mesh a region synchronously around a world position.
  loadAround(x, z, radius = 3) { this.loadSync(Math.floor(x / CS), Math.floor(z / CS), radius); }

  // ---- queries ---------------------------------------------------------------
  getBlock(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (y < 0) return BEDROCK;
    if (y >= WH) return 0;
    const cx = x >> 4, cz = z >> 4;
    const k = (cx + 32768) * 65536 + (cz + 32768);
    let c;
    if (k === this._k) c = this._c; else { c = this.chunks.get(k) || null; this._k = k; this._c = c; }
    if (!c) return 0;
    return c.blocks[(x & 15) + ((z & 15) << 4) + (y << 8)];
  }
  getBlockDef(x, y, z) { return BLOCKS[this.getBlock(x, y, z)]; }

  isLoaded(x, z) { const c = this.chunks.get(chunkKey(Math.floor(x) >> 4, Math.floor(z) >> 4)); return !!(c && c.lit); }
  isSolid(x, y, z) { return SOLID[this.getBlock(x, y, z)] === 1; }
  isOpaque(x, y, z) { return OPAQUE[this.getBlock(x, y, z)] === 1; }
  isLiquid(x, y, z) { return LIQUID[this.getBlock(x, y, z)] === 1; }

  getBiome(x, z) {
    x = Math.floor(x); z = Math.floor(z);
    const c = this.chunks.get(chunkKey(x >> 4, z >> 4));
    if (c) return BIOMES[c.biomes[(x & 15) + ((z & 15) << 4)]];
    this.terrain.column(x, z);
    return BIOMES[this.terrain.biome];
  }
  getBiomeAt(x, z) { return this.getBiome(x, z).name; }

  // y where an entity standing on the terrain would have its feet (ignores leaves, logs and plants)
  surfaceY(x, z) {
    x = Math.floor(x); z = Math.floor(z);
    const c = this.chunks.get(chunkKey(x >> 4, z >> 4));
    if (!c) { this.terrain.column(x, z); return Math.max(this.terrain.h, SEA_LEVEL) + 1; }
    const b = c.blocks, col = (x & 15) + ((z & 15) << 4);
    for (let y = Math.min(WH - 1, c.maxY); y >= 0; y--) {
      const id = b[col + (y << 8)];
      if (id === 0) continue;
      if (BLOCKS[id].name.endsWith('_leaves') || BLOCKS[id].name.endsWith('_log')) continue;
      if (SOLID[id] || LIQUID[id]) return y + 1;
    }
    return 1;
  }

  skyLightAt(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (y >= WH) return 15; if (y < 0) return 0;
    const c = this.chunks.get(chunkKey(x >> 4, z >> 4));
    return c ? c.sky[(x & 15) + ((z & 15) << 4) + (y << 8)] : 15;
  }
  blockLightAt(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (y >= WH || y < 0) return 0;
    const c = this.chunks.get(chunkKey(x >> 4, z >> 4));
    return c ? c.blk[(x & 15) + ((z & 15) << 4) + (y << 8)] : 0;
  }
  // combined light 0..15 (sky light scaled by time of day)
  getLight(x, y, z) {
    const dl = this.game.env ? this.game.env.daylight : 1;
    return Math.max(this.blockLightAt(x, y, z), Math.floor(this.skyLightAt(x, y, z) * dl));
  }

  getFluidLevel(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    const c = this.chunks.get(chunkKey(x >> 4, z >> 4));
    if (!c) return 0;
    return c.fluid.get((x & 15) + ((z & 15) << 4) + (y << 8)) || 0;
  }

  // ---- mutation --------------------------------------------------------------
  setBlock(x, y, z, id, opts) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (y < 0 || y >= WH) return false;
    const c = this.chunks.get(chunkKey(x >> 4, z >> 4));
    if (!c) return false;
    const lx = x & 15, lz = z & 15, i = lx + (lz << 4) + (y << 8);
    const old = c.blocks[i];
    if (old === id && !(opts && opts.force)) return false;
    c.blocks[i] = id;
    if (opts && opts.level) c.fluid.set(i, opts.level); else c.fluid.delete(i);
    c.modified = true;
    this.light.reset();
    this.light.blockChanged(x, y, z, old, id);
    // remesh self + neighbours that see this cell
    this.markDirty(c); c.urgent = true;
    const ex = lx === 0 ? -1 : lx === 15 ? 1 : 0, ez = lz === 0 ? -1 : lz === 15 ? 1 : 0;
    if (ex) this._urgentAt(c.cx + ex, c.cz);
    if (ez) this._urgentAt(c.cx, c.cz + ez);
    if (ex && ez) this._urgentAt(c.cx + ex, c.cz + ez);
    if (!(opts && opts.silent)) this.game.events.emit('blockChanged', { x, y, z, id, old });
    this.sim.onBlockChanged(x, y, z, old, id, opts);
    return true;
  }
  _urgentAt(cx, cz) { const n = this.chunks.get(chunkKey(cx, cz)); if (n) { this.markDirty(n); n.urgent = true; } }

  // ---- raycast ----------------------------------------------------------------
  raycast(origin, dir, maxDist = 5, opts) {
    const liquids = !!(opts && opts.liquids);
    let ox = origin.x, oy = origin.y, oz = origin.z;
    let dx = dir.x, dy = dir.y, dz = dir.z;
    const len = Math.hypot(dx, dy, dz);
    if (len === 0) return null;
    dx /= len; dy /= len; dz /= len;
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity, tdz = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tx = dx !== 0 ? ((dx > 0 ? x + 1 - ox : ox - x) * tdx) : Infinity;
    let ty = dy !== 0 ? ((dy > 0 ? y + 1 - oy : oy - y) * tdy) : Infinity;
    let tz = dz !== 0 ? ((dz > 0 ? z + 1 - oz : oz - z) * tdz) : Infinity;
    let nx = 0, ny = 0, nz = 0, t = 0;
    for (let n = 0; n < 256; n++) {
      const id = this.getBlock(x, y, z);
      if (id !== 0 && (liquids || !LIQUID[id])) {
        return { x, y, z, id, nx, ny, nz, dist: t };
      }
      if (tx < ty && tx < tz) { t = tx; if (t > maxDist) return null; x += sx; tx += tdx; nx = -sx; ny = 0; nz = 0; }
      else if (ty < tz) { t = ty; if (t > maxDist) return null; y += sy; ty += tdy; nx = 0; ny = -sy; nz = 0; }
      else { t = tz; if (t > maxDist) return null; z += sz; tz += tdz; nx = 0; ny = 0; nz = -sz; }
    }
    return null;
  }

  // AABB (min/max Vector3-like) overlaps any solid block?
  collideAABB(min, max) {
    const x0 = Math.floor(min.x), x1 = Math.floor(max.x - 1e-6), y0 = Math.floor(min.y), y1 = Math.floor(max.y - 1e-6), z0 = Math.floor(min.z), z1 = Math.floor(max.z - 1e-6);
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (SOLID[this.getBlock(x, y, z)]) return true;
    return false;
  }

  // ---- entity-environment helpers (point = {x,y,z}) -----------------------------
  inWater(p) { return this.getBlock(p.x, p.y, p.z) === BLOCK.water; }
  inLava(p) { return this.getBlock(p.x, p.y, p.z) === BLOCK.lava; }
  // max fire damage/sec of blocks overlapping the AABB (fire, lava, ...)
  fireDamageAt(min, max) {
    let d = 0;
    const x0 = Math.floor(min.x), x1 = Math.floor(max.x - 1e-6), y0 = Math.floor(min.y), y1 = Math.floor(max.y - 1e-6), z0 = Math.floor(min.z), z1 = Math.floor(max.z - 1e-6);
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const f = FIREDMG[this.getBlock(x, y, z)]; if (f > d) d = f; }
    return d;
  }
  onFire(p) { return FIREDMG[this.getBlock(p.x, p.y, p.z)] > 0; }
  ignite(x, y, z) { return this.sim.ignite(x, y, z); }
  extinguish(x, y, z) { if (this.getBlock(x, y, z) === BLOCK.fire) this.setBlock(x, y, z, 0); }
  explode(x, y, z, radius = 3) { this.sim.explode({ x, y, z, radius }); }
}
