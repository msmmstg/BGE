// Voxel world access for mobs. Falls back to a flat world while World is still a stub.
import { BLOCKS, BLOCK } from '../data/blocks.js';

const FALLBACK_GROUND = 40;
const EPS = 1e-4;
const FIRE_BLOCKS = new Set(BLOCKS.filter((b) => b.fireDamage > 0).map((b) => b.id));

export const WATER = BLOCK.water;
export const LAVA = BLOCK.lava;

export class Voxels {
  constructor(game) { this.game = game; }

  get ready() { return !!this.game.world?.getBlock; }

  block(x, y, z) {
    const w = this.game.world;
    if (!w?.getBlock) return y < FALLBACK_GROUND ? BLOCK.stone : 0;
    return w.getBlock(x, y, z) | 0;
  }

  solid(x, y, z) {
    const w = this.game.world;
    if (w?.isSolid) return !!w.isSolid(x, y, z);
    return !!BLOCKS[this.block(x, y, z)]?.solid;
  }

  liquid(x, y, z) {
    const id = this.block(x, y, z);
    return id === WATER || id === LAVA;
  }

  harmful(x, y, z) {
    return FIRE_BLOCKS.has(this.block(x, y, z));
  }

  loaded(x, z) {
    const w = this.game.world;
    return w?.isLoaded ? !!w.isLoaded(Math.floor(x), Math.floor(z)) : true;
  }

  biome(x, z) {
    return this.game.world?.getBiomeAt?.(Math.floor(x), Math.floor(z)) ?? null;
  }

  light(x, y, z) {
    const w = this.game.world;
    if (w?.getLight) return w.getLight(x, y, z);
    return this.skyExposed(x, y, z) ? Math.round(15 * (this.game.env?.daylight ?? 1)) : 0;
  }

  skyExposed(x, y, z) {
    const top = Math.min(y + 48, 127);
    for (let yy = y; yy <= top; yy++) {
      if (this.solid(x, yy, z) || this.block(x, yy, z) === WATER) return false;
    }
    return true;
  }

  // True when an AABB (centre x/z, feet y) overlaps a solid voxel.
  collides(px, py, pz, width, height) {
    const hw = width / 2;
    const x0 = Math.floor(px - hw + EPS), x1 = Math.floor(px + hw - EPS);
    const y0 = Math.floor(py + EPS), y1 = Math.floor(py + height - EPS);
    const z0 = Math.floor(pz - hw + EPS), z1 = Math.floor(pz + hw - EPS);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) if (this.solid(x, y, z)) return true;
      }
    }
    return false;
  }

  // Highest standable y (top of a solid block) at or below startY within maxDown cells, else NaN.
  floorBelow(x, z, startY, maxDown = 24) {
    const bx = Math.floor(x), bz = Math.floor(z);
    for (let y = Math.floor(startY), n = 0; n <= maxDown && y >= 0; y--, n++) {
      if (this.solid(bx, y, bz)) return y + 1;
    }
    return NaN;
  }

  // Surface standing height at x,z: scans down from just above surfaceY.
  surfaceStand(x, z) {
    const w = this.game.world;
    let start = FALLBACK_GROUND + 4;
    if (w?.surfaceY) start = w.surfaceY(Math.floor(x), Math.floor(z)) + 3;
    return this.floorBelow(x, z, Math.min(start, 126), 20);
  }
}

export const angleDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export { EPS };
