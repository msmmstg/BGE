// Flat lookup tables derived from the block registry (fast for meshing/light/physics).
import { BLOCKS, BLOCK } from '../data/blocks.js';

const N = 256;
export const OPAQUE = new Uint8Array(N);
export const SOLID = new Uint8Array(N);
export const LIQUID = new Uint8Array(N);
export const SHAPE = new Uint8Array(N); // 0 cube, 1 cross, 2 fluid
export const EMIT = new Uint8Array(N);
export const ATT = new Uint8Array(N); // extra light attenuation (non-opaque)
export const FLAM = new Uint8Array(N);
export const GRAV = new Uint8Array(N);
export const REPLACEABLE = new Uint8Array(N);
export const LEAVES = new Uint8Array(N);
export const LOG = new Uint8Array(N);
export const PLANT = new Uint8Array(N); // cross-shaped plants that need support
export const FIREDMG = new Float32Array(N);

for (const b of BLOCKS) {
  OPAQUE[b.id] = b.opaque ? 1 : 0;
  SOLID[b.id] = b.solid ? 1 : 0;
  LIQUID[b.id] = b.liquid ? 1 : 0;
  SHAPE[b.id] = b.shape === 'cube' ? 0 : b.shape === 'cross' ? 1 : 2;
  EMIT[b.id] = b.light | 0;
  FLAM[b.id] = b.flammable | 0;
  GRAV[b.id] = b.gravity ? 1 : 0;
  FIREDMG[b.id] = b.fireDamage || 0;
  if (b.name.endsWith('_leaves')) { LEAVES[b.id] = 1; ATT[b.id] = 1; }
  if (b.name.endsWith('_log')) LOG[b.id] = 1;
}
ATT[BLOCK.water] = 1;
ATT[BLOCK.ice] = 1;
for (const n of ['air', 'tall_grass', 'fern', 'dead_bush', 'fire', 'water', 'lava']) REPLACEABLE[BLOCK[n]] = 1;
for (const b of BLOCKS) {
  if (b.shape === 'cross' && b.id !== BLOCK.air && b.id !== BLOCK.fire) PLANT[b.id] = 1;
}
export const SUGAR_CANE = BLOCK.sugar_cane;
export const CACTUS = BLOCK.cactus;
export { BLOCK, BLOCKS };
