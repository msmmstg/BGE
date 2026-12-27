import * as THREE from 'three';
import { MOBS, MOB_NAMES } from '../data/mobs.js';
import { Voxels } from './voxel.js';
import { Mob } from './mob.js';
import { Spawner } from './spawner.js';
import { Projectiles } from './projectiles.js';
import { explode } from './explosion.js';

const MAX_STEP = 0.05;
const _o = new THREE.Vector3();

export class Mobs {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.voxels = new Voxels(game);
    this.spawner = new Spawner(game, this);
    this.projectiles = new Projectiles(game, this);
    this.timers = [];
  }

  init() {}

  // Spawn a mob with feet at (x,y,z). y omitted => standing on the surface.
  // opts: { persistent, noAI, noBurn, yaw }
  spawn(species, x, y, z, opts = {}) {
    if (!MOBS[species]) throw new Error(`Unknown mob species: ${species}`);
    if (y === undefined || y === null) {
      const sy = this.voxels.surfaceStand(x, z);
      y = Number.isNaN(sy) ? 41 : sy + 0.01;
    }
    const mob = new Mob(this.game, this, species, x, y, z, opts);
    this.list.push(mob);
    return mob;
  }

  remove(mob) {
    if (mob.removed) return;
    mob.dispose();
  }

  count(speciesOrKind) {
    let n = 0;
    for (const m of this.list) if (!m.removed && (m.species === speciesOrKind || m.kind === speciesOrKind)) n++;
    return n;
  }

  // Nearest mob hit by a ray, or null. dir must be normalised.
  raycast(origin, dir, range = 5) {
    let best = null, bestT = range;
    for (const m of this.list) {
      if (m.dead || m.removed) continue;
      const hw = m.width / 2 + 0.1, p = m.position;
      const t = rayBox(origin, dir, p.x - hw, p.y - 0.05, p.z - hw, p.x + hw, p.y + m.height + 0.05, p.z + hw);
      if (t >= 0 && t < bestT) { best = m; bestT = t; }
    }
    if (!best) return null;
    const w = this.game.world;
    if (w?.raycast) {
      const hit = w.raycast(origin, dir, bestT);
      if (hit && hit.dist < bestT - 0.05 && this.game.world.isSolid?.(hit.x, hit.y, hit.z)) return null;
    }
    return { mob: best, dist: bestT };
  }

  mobAt(x, y, z) {
    for (const m of this.list) {
      if (m.dead || m.removed) continue;
      const hw = m.width / 2 + 0.1, p = m.position;
      if (x > p.x - hw && x < p.x + hw && z > p.z - hw && z < p.z + hw && y > p.y && y < p.y + m.height) return m;
    }
    return null;
  }

  nearby(pos, radius, filter) {
    const out = [];
    const r2 = radius * radius;
    for (const m of this.list) {
      if (m.removed) continue;
      const dx = m.position.x - pos.x, dy = m.position.y - pos.y, dz = m.position.z - pos.z;
      if (dx * dx + dy * dy + dz * dz <= r2 && (!filter || filter(m))) out.push(m);
    }
    return out;
  }

  // Hurt every living mob within radius; damage falls off linearly when falloff=true.
  damageInRadius(x, y, z, radius, damage, { attacker = null, falloff = false, knockback = true } = {}) {
    let n = 0;
    const r2 = radius * radius;
    for (const m of this.list) {
      if (m.dead || m.removed) continue;
      const dx = m.position.x - x, dy = m.position.y + m.height * 0.5 - y, dz = m.position.z - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) continue;
      const dmg = falloff ? Math.max(1, damage * (1 - Math.sqrt(d2) / radius)) : damage;
      const l = Math.hypot(dx, dz) || 1;
      _o.set(knockback ? dx / l : 0, 0, knockback ? dz / l : 0);
      if (m.hurt(dmg, _o, attacker)) n++;
    }
    return n;
  }

  // Wake neutral mobs of one species near `source` (wolf packs).
  provokeNearby(source, species, radius) {
    for (const m of this.list) {
      if (m === source || m.dead || m.species !== species) continue;
      if (m.position.distanceToSquared(source.position) < radius * radius) m.ai.angry = Math.max(m.ai.angry, 30);
    }
  }

  explode(x, y, z, radius = 3, opts = {}) { explode(this, x, y, z, radius, opts); }

  shootArrow(origin, dir, opts) { return this.projectiles.shoot(origin, dir, opts); }

  schedule(delay, fn) { this.timers.push({ t: delay, fn }); }

  killAll() {
    for (const m of this.list) if (!m.removed) m.dispose();
    this.list.length = 0;
    this.projectiles.clear();
  }

  update(dt) {
    if (this.timers.length) {
      for (let i = this.timers.length - 1; i >= 0; i--) {
        const t = this.timers[i];
        t.t -= dt;
        if (t.t <= 0) { this.timers.splice(i, 1); t.fn(); }
      }
    }
    let rest = dt;
    while (rest > 1e-6) {
      const step = Math.min(rest, MAX_STEP);
      rest -= step;
      for (let i = 0; i < this.list.length; i++) {
        const m = this.list[i];
        if (!m.removed) m.update(step);
      }
    }
    // compact
    let w = 0;
    for (let i = 0; i < this.list.length; i++) {
      const m = this.list[i];
      if (!m.removed) this.list[w++] = m;
    }
    this.list.length = w;
    this.projectiles.update(dt);
    this.spawner.update(dt);
  }

  dispose() { this.killAll(); }
}

function rayBox(o, d, x0, y0, z0, x1, y1, z1) {
  let tmin = 0, tmax = Infinity;
  const slab = (oo, dd, lo, hi) => {
    if (Math.abs(dd) < 1e-9) return oo >= lo && oo <= hi;
    let t0 = (lo - oo) / dd, t1 = (hi - oo) / dd;
    if (t0 > t1) { const s = t0; t0 = t1; t1 = s; }
    if (t0 > tmin) tmin = t0;
    if (t1 < tmax) tmax = t1;
    return tmin <= tmax;
  };
  if (!slab(o.x, d.x, x0, x1) || !slab(o.y, d.y, y0, y1) || !slab(o.z, d.z, z0, z1)) return -1;
  return tmin;
}

export { MOB_NAMES };
