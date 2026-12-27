import * as THREE from 'three';
import { BLOCKS, BLOCK } from '../data/blocks.js';

const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _k = new THREE.Vector3();
const MAX_HARDNESS = 30;

function exposure(game, x, y, z, tx, ty, tz) {
  const w = game.world;
  if (!w?.raycast) return 1;
  _o.set(x, y, z);
  _d.set(tx - x, ty - y, tz - z);
  const dist = _d.length();
  if (dist < 0.5) return 1;
  _d.divideScalar(dist);
  const hit = w.raycast(_o, _d, dist);
  return hit && hit.dist < dist - 0.5 && BLOCKS[hit.id]?.solid ? 0.35 : 1;
}

// Destroys blocks in a noisy sphere, damages player and mobs, emits `explosion`.
export function explode(mobs, x, y, z, radius = 3, opts = {}) {
  const game = mobs.game, world = game.world, v = mobs.voxels;
  const r2 = radius * radius;
  const breakBlocks = opts.blocks !== false;
  const chain = [];
  if (breakBlocks && world?.setBlock) {
    const x0 = Math.floor(x - radius), x1 = Math.floor(x + radius);
    const y0 = Math.max(1, Math.floor(y - radius)), y1 = Math.min(126, Math.floor(y + radius));
    const z0 = Math.floor(z - radius), z1 = Math.floor(z + radius);
    for (let by = y0; by <= y1; by++) {
      for (let bx = x0; bx <= x1; bx++) {
        for (let bz = z0; bz <= z1; bz++) {
          const dx = bx + 0.5 - x, dy = by + 0.5 - y, dz = bz + 0.5 - z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > r2 * (0.55 + Math.random() * 0.45)) continue;
          const id = v.block(bx, by, bz);
          if (id === 0) continue;
          const b = BLOCKS[id];
          if (!b || b.hardness < 0 || b.hardness >= MAX_HARDNESS) continue;
          if (b.liquid) continue;
          if (id === BLOCK.tnt) { chain.push([bx + 0.5, by + 0.5, bz + 0.5]); world.setBlock(bx, by, bz, 0); continue; }
          if (b.id === BLOCK.fire) { world.setBlock(bx, by, bz, 0); continue; }
          world.setBlock(bx, by, bz, 0);
          if (Math.random() < 0.3) game.drops?.dropFromBlock?.(id, bx, by, bz, 0);
        }
      }
    }
  }

  // Player damage
  const pl = game.player;
  if (pl?.position && opts.hurtPlayer !== false) {
    const px = pl.position.x, py = pl.position.y + 0.9, pz = pl.position.z;
    const d = Math.hypot(px - x, py - y, pz - z);
    if (d < radius * 2) {
      const impact = (1 - d / (radius * 2)) * exposure(game, x, y, z, px, py, pz);
      const dmg = Math.max(0, Math.round(impact * 18));
      if (dmg > 0) {
        const r = game.stats?.damage?.(dmg, opts.source ?? 'explosion');
        game.events.emit('attack', { attacker: opts.source ?? 'explosion', target: 'player', damage: dmg });
        if (r !== false && r !== 0) {
          const l = d || 1;
          _k.set(((px - x) / l) * impact * 12, 2 + impact * 6, ((pz - z) / l) * impact * 12);
          pl.knockback?.(_k);
        }
      }
    }
  }
  // Mob damage
  for (const m of mobs.list) {
    if (m.dead || m.removed) continue;
    const mx = m.position.x, my = m.position.y + m.height * 0.5, mz = m.position.z;
    const d = Math.hypot(mx - x, my - y, mz - z);
    if (d >= radius * 2) continue;
    const impact = 1 - d / (radius * 2);
    const l = d || 1;
    _d.set((mx - x) / l, 0, (mz - z) / l);
    m.hurt(Math.max(1, Math.round(impact * 18)), _d, opts.source ?? 'explosion');
  }
  game.events.emit('explosion', { x, y, z, radius });
  for (const [cx, cy, cz] of chain) mobs.schedule(0.15 + Math.random() * 0.4, () => explode(mobs, cx, cy, cz, 4, opts));
}
