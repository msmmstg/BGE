import { MOBS } from '../data/mobs.js';
import { BLOCK } from '../data/blocks.js';

const CAPS = { passive: 18, neutral: 4, hostileNight: 22, hostileDay: 6 };
const GROUP = {
  pig: [1, 3], sheep: [2, 4], cow: [2, 3], chicken: [2, 4], wolf: [2, 3],
  zombie: [1, 3], skeleton: [1, 2], creeper: [1, 1], spider: [1, 2], enderman: [1, 1],
};
const WEIGHT = {
  pig: 10, sheep: 12, cow: 8, chicken: 10, wolf: 4,
  zombie: 10, skeleton: 6, creeper: 6, spider: 5, enderman: 1,
};
const PASSIVE_GROUND = new Set([BLOCK.grass_block, BLOCK.dirt, BLOCK.podzol, BLOCK.mycelium, BLOCK.snow_block, BLOCK.coarse_dirt]);
const DESPAWN_FAR = 90;
const rand = (a, b) => a + Math.random() * (b - a);

export class Spawner {
  constructor(game, mobs) {
    this.game = game;
    this.mobs = mobs;
    this.v = mobs.voxels;
    this.timer = 1;
    this.despawnTimer = 1;
    this.enabled = !['0', 'false', 'off'].includes(game.params?.get?.('mobs') ?? '') && !game.params?.has?.('nomobs');
    this.counts = { passive: 0, neutral: 0, hostile: 0 };
  }

  update(dt) {
    const pl = this.game.player;
    if (!pl?.position) return;
    this.despawnTimer -= dt;
    if (this.despawnTimer <= 0) { this.despawnTimer = 1; this.despawn(pl.position); }
    if (!this.enabled || this.game.state?.inMenu === 'death') return;
    this.timer -= dt;
    if (this.timer > 0) return;
    const c = this.counts;
    c.passive = c.neutral = c.hostile = 0;
    for (const m of this.mobs.list) if (!m.dead) c[m.kind]++;
    const day = this.game.env?.daylight ?? 1;
    const night = day < 0.35;
    this.timer = (c.passive < 6 && day > 0.3) || (night && c.hostile < 8) ? 0.15 : 0.6;
    const hostileCap = night ? CAPS.hostileNight : CAPS.hostileDay;

    const options = [];
    if (c.passive < CAPS.passive && day > 0.3) options.push('passive');
    if (c.neutral < CAPS.neutral && Math.random() < 0.35) options.push('neutral');
    if (c.hostile < hostileCap) options.push('hostile', 'hostile');
    if (!options.length) return;
    for (let i = 0; i < 3; i++) this.attempt(options[Math.floor(Math.random() * options.length)], pl.position, day, night);
  }

  attempt(kind, pp, day, night) {
    const v = this.v;
    let spot = null;
    const cave = kind === 'hostile' && (!night || Math.random() < 0.5);
    if (cave) {
      const ang = Math.random() * Math.PI * 2, r = rand(12, 36);
      const x = pp.x + Math.cos(ang) * r, z = pp.z + Math.sin(ang) * r;
      if (!v.loaded(x, z)) return;
      const y = v.floorBelow(x, z, pp.y + rand(-14, 6), 8);
      if (Number.isNaN(y)) return;
      spot = { x: Math.floor(x) + 0.5, y, z: Math.floor(z) + 0.5 };
    } else {
      const ang = Math.random() * Math.PI * 2;
      const r = kind === 'passive' ? rand(14, 44) : rand(22, 48);
      const x = pp.x + Math.cos(ang) * r, z = pp.z + Math.sin(ang) * r;
      if (!v.loaded(x, z)) return;
      const y = v.surfaceStand(x, z);
      if (Number.isNaN(y)) return;
      spot = { x: Math.floor(x) + 0.5, y, z: Math.floor(z) + 0.5 };
    }
    const species = this.pickSpecies(kind, spot, day, night, cave);
    if (!species) return;
    if (!this.validSpot(species, spot.x, spot.y, spot.z, cave, day)) return;
    const g = GROUP[species] ?? [1, 1];
    const n = g[0] + Math.floor(Math.random() * (g[1] - g[0] + 1));
    for (let i = 0; i < n; i++) {
      const x = i === 0 ? spot.x : spot.x + rand(-3, 3);
      const z = i === 0 ? spot.z : spot.z + rand(-3, 3);
      const y = i === 0 ? spot.y : (cave ? v.floorBelow(x, z, spot.y + 1, 4) : v.surfaceStand(x, z));
      if (Number.isNaN(y) || !this.validSpot(species, x, y, z, cave, day)) continue;
      this.mobs.spawn(species, x, y + 0.01, z);
    }
  }

  pickSpecies(kind, spot, day, night, cave) {
    const biome = this.v.biome(spot.x, spot.z);
    const isDay = day > 0.4;
    let total = 0;
    const cands = [];
    for (const name in MOBS) {
      const d = MOBS[name];
      if (d.kind !== kind) continue;
      const sp = d.spawn ?? {};
      if (!cave) {
        if (sp.time === 'day' && !isDay) continue;
        if (sp.time === 'night' && isDay) continue;
      }
      if (biome && sp.biomes && !sp.biomes.includes('*') && !sp.biomes.includes(biome)) continue;
      if (this.mobs.count(name) >= (name === 'enderman' ? 2 : 12)) continue;
      const w = WEIGHT[name] ?? 5;
      total += w;
      cands.push([name, w]);
    }
    if (!cands.length) return null;
    let r = Math.random() * total;
    for (const [name, w] of cands) { r -= w; if (r <= 0) return name; }
    return cands[0][0];
  }

  validSpot(species, x, y, z, cave, day) {
    const v = this.v, def = MOBS[species];
    const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
    if (v.collides(x, y + 0.01, z, def.size[0], def.size[1])) return false;
    if (v.liquid(bx, by, bz) || v.liquid(bx, by - 1, bz) || v.harmful(bx, by, bz)) return false;
    const below = v.block(bx, by - 1, bz);
    const pp = this.game.player.position;
    const minD = def.kind === 'passive' ? 10 : 18;
    if ((x - pp.x) ** 2 + (z - pp.z) ** 2 + (y - pp.y) ** 2 < minD * minD) return false;
    if (def.kind === 'passive') {
      if (!PASSIVE_GROUND.has(below)) return false;
      return v.light(bx, by, bz) >= 9 || (!v.ready && day > 0.4);
    }
    if (def.kind === 'neutral' && species === 'wolf') {
      return PASSIVE_GROUND.has(below) && v.light(bx, by, bz) >= 9;
    }
    // hostile / enderman need darkness
    return v.light(bx, by, bz) <= (cave ? 7 : 8) || !v.ready;
  }

  despawn(pp) {
    const day = this.game.env?.daylight ?? 1;
    const list = this.mobs.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i];
      if (m.persistent || m.dead) continue;
      const dx = m.position.x - pp.x, dz = m.position.z - pp.z;
      const d = Math.hypot(dx, dz);
      let chance = 0;
      if (d > DESPAWN_FAR) chance = 1;
      else if (m.kind === 'passive') chance = d > 64 ? 0.08 : 0;
      else if (d > 48) chance = 0.12;
      else if (d > 24 && day > 0.6 && !m.def.burnsInSun && m.kind === 'hostile') chance = 0.04;
      if (chance > 0 && Math.random() < chance) this.mobs.remove(m);
    }
  }
}
