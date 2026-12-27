// Pure chunk generator: (seed, cx, cz) -> { blocks, biomes }. Runs in a worker or on the main thread.
import { BLOCK as K } from '../data/blocks.js';
import { hash3, rand3, mulberry32 } from './noise.js';
import { CHUNK_SIZE as CS, WORLD_HEIGHT as WH, SEA_LEVEL as SEA, CHUNK_VOL } from './constants.js';
import { getTerrain } from './terrain.js';
import { BIOME as B } from './biomes.js';

const R = 5; // tree margin
const W = CS + R * 2;
const STONES = new Uint8Array(256);
for (const n of ['stone', 'andesite', 'granite', 'diorite']) STONES[K[n]] = 1;

const ORES = [
  { id: K.coal_ore, count: 20, size: 8, min: 5, max: 100 },
  { id: K.iron_ore, count: 14, size: 6, min: 4, max: 64 },
  { id: K.copper_ore, count: 8, size: 6, min: 16, max: 60 },
  { id: K.gold_ore, count: 3, size: 6, min: 4, max: 32 },
  { id: K.redstone_ore, count: 6, size: 6, min: 2, max: 16 },
  { id: K.lapis_ore, count: 2, size: 5, min: 4, max: 30 },
  { id: K.diamond_ore, count: 3, size: 5, min: 2, max: 15 },
];

function blob(blocks, rnd, ox, oy, oz, size, id, replace) {
  // random-walk cluster clipped to the chunk
  let x = ox, y = oy, z = oz;
  for (let i = 0; i < size; i++) {
    if (x >= 0 && x < CS && z >= 0 && z < CS && y > 0 && y < WH) {
      const idx = x + (z << 4) + (y << 8);
      if (replace[blocks[idx]]) blocks[idx] = id;
    }
    const d = (rnd() * 6) | 0;
    if (d === 0) x++; else if (d === 1) x--; else if (d === 2) z++; else if (d === 3) z--; else if (d === 4) y++; else y--;
  }
}
function sphere(blocks, cx, cy, cz, r, id, replace) {
  const r2 = r * r;
  for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dy * dy + dz * dz > r2) continue;
    const x = cx + dx, y = cy + dy, z = cz + dz;
    if (x < 0 || x >= CS || z < 0 || z >= CS || y < 1 || y >= WH) continue;
    const idx = x + (z << 4) + (y << 8);
    if (replace[blocks[idx]]) blocks[idx] = id;
  }
}
const STONE_ONLY = new Uint8Array(256); STONE_ONLY[K.stone] = 1;

// ---- trees -----------------------------------------------------------------
const TREE_DEF = {
  plains: [0.0012, [['oak', 1]]],
  forest: [0.05, [['oak', 0.62], ['birch', 0.18], ['dark_oak', 0.2]]],
  birch_forest: [0.045, [['birch', 0.9], ['oak', 0.1]]],
  taiga: [0.04, [['spruce', 1]]],
  snowy_tundra: [0.004, [['spruce', 1]]],
  savanna: [0.007, [['acacia', 0.9], ['oak', 0.1]]],
  jungle: [0.075, [['jungle', 1]]],
  swamp: [0.014, [['oak', 1]]],
  mountains: [0.004, [['spruce', 1]]],
};
const TREE_BY_BIOME = [];
import { BIOMES } from './biomes.js';
for (const b of BIOMES) TREE_BY_BIOME[b.id] = TREE_DEF[b.name] || null;
const TREE_GROUND = new Uint8Array(256);
for (const n of ['grass_block', 'dirt', 'podzol', 'snow_block', 'coarse_dirt']) TREE_GROUND[K[n]] = 1;

function leafBlock(t) { return K[t + '_leaves']; }
function logBlock(t) { return K[t + '_log']; }

// put(dx,dy,dz,id,isLog) – dy relative to ground block (trunk starts at dy=1)
function buildTree(type, rnd, put) {
  const LOG = logBlock(type), LEAF = leafBlock(type);
  const disc = (cy, r, skipCorners, rr) => {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (skipCorners && Math.abs(dx) === r && Math.abs(dz) === r && (r === 1 || rr() < 0.5)) continue;
      put(dx, cy, dz, LEAF, false);
    }
  };
  if (type === 'oak' || type === 'birch') {
    const h = (type === 'oak' ? 4 : 5) + ((rnd() * 3) | 0);
    for (let y = h - 3; y <= h + 1; y++) {
      const r = y >= h ? 1 : 2;
      disc(y + 1, r, true, rnd);
    }
    for (let y = 1; y <= h; y++) put(0, y, 0, LOG, true);
  } else if (type === 'spruce') {
    const h = 6 + ((rnd() * 4) | 0);
    const seq = [0, 1, 2, 1, 2, 3, 2, 3, 3];
    let i = 0;
    for (let y = h + 2; y >= 3; y--, i++) {
      const r = seq[Math.min(i, seq.length - 1)];
      disc(y, r, r > 1, rnd);
    }
    for (let y = 1; y <= h + 1; y++) put(0, y, 0, LOG, true);
  } else if (type === 'jungle') {
    if (rnd() < 0.3) {
      const h = 4 + ((rnd() * 3) | 0);
      for (let y = h - 2; y <= h + 1; y++) disc(y + 1, y >= h ? 1 : 2, true, rnd);
      for (let y = 1; y <= h; y++) put(0, y, 0, LOG, true);
    } else {
      const h = 10 + ((rnd() * 9) | 0);
      disc(h - 1, 2, true, rnd); disc(h, 3, true, rnd); disc(h + 1, 3, true, rnd); disc(h + 2, 2, true, rnd); disc(h + 3, 1, true, rnd);
      for (let y = 1; y <= h + 2; y++) put(0, y, 0, LOG, true);
      // mossy side buttress
      put(1, 1, 0, LOG, true); put(-1, 1, 0, LOG, true); put(0, 1, 1, LOG, true); put(0, 1, -1, LOG, true);
    }
  } else if (type === 'acacia') {
    const h = 5 + ((rnd() * 2) | 0);
    const dir = (rnd() * 4) | 0;
    const dx = dir === 0 ? 1 : dir === 1 ? -1 : 0, dz = dir === 2 ? 1 : dir === 3 ? -1 : 0;
    const bend = h - 2;
    let x = 0, z = 0, y = 1;
    for (; y <= bend; y++) put(x, y, z, LOG, true);
    for (let s = 0; s < 3; s++, y++) { x += dx; z += dz; put(x, y, z, LOG, true); }
    disc2(put, x, y - 1, z, 3, LEAF, rnd);
    disc2(put, x, y, z, 2, LEAF, rnd);
    // short second branch
    const bx = -dx * 2, bz = -dz * 2;
    put(-dx, bend, -dz, LOG, true); put(bx, bend + 1, bz, LOG, true);
    disc2(put, bx, bend + 2, bz, 2, LEAF, rnd);
  } else if (type === 'dark_oak') {
    const h = 6 + ((rnd() * 3) | 0);
    for (let y = h - 2; y <= h + 1; y++) {
      const r = y >= h ? 2 : 3;
      for (let dz = -r; dz <= r + 1; dz++) for (let dx = -r; dx <= r + 1; dx++) {
        const ax = dx < 0 ? -dx : dx > 1 ? dx - 1 : 0, az = dz < 0 ? -dz : dz > 1 ? dz - 1 : 0;
        if (ax === r && az === r && rnd() < 0.7) continue;
        put(dx, y + 1, dz, LEAF, false);
      }
    }
    for (let y = 1; y <= h; y++) { put(0, y, 0, LOG, true); put(1, y, 0, LOG, true); put(0, y, 1, LOG, true); put(1, y, 1, LOG, true); }
  }
}
function disc2(put, cx, cy, cz, r, LEAF, rnd) {
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (Math.abs(dx) === r && Math.abs(dz) === r && (r === 1 || rnd() < 0.5)) continue;
    put(cx + dx, cy, cz + dz, LEAF, false);
  }
}

// ---- main ------------------------------------------------------------------
const FLOWERS = {
  plains: ['dandelion', 'poppy', 'azure_bluet', 'oxeye_daisy', 'cornflower', 'red_tulip', 'orange_tulip', 'allium'],
  forest: ['lily_of_the_valley', 'poppy', 'dandelion', 'allium', 'cornflower'],
  birch_forest: ['oxeye_daisy', 'azure_bluet', 'lily_of_the_valley', 'dandelion'],
  swamp: ['blue_orchid', 'blue_orchid', 'azure_bluet'],
  taiga: ['dandelion', 'poppy'],
  savanna: ['dandelion', 'orange_tulip'],
  jungle: ['poppy', 'allium', 'blue_orchid'],
  mountains: ['cornflower', 'azure_bluet'],
  mushroom_fields: [],
  snowy_tundra: [],
};
const FLOWER_IDS = {};
for (const k of Object.keys(FLOWERS)) FLOWER_IDS[k] = FLOWERS[k].map((n) => K[n]);

export function generateChunk(seed, cx, cz) {
  const T = getTerrain(seed);
  const blocks = new Uint8Array(CHUNK_VOL);
  const biomes = new Uint8Array(CS * CS);
  const x0 = cx * CS, z0 = cz * CS;
  const Hs = new Int16Array(W * W), Bs = new Uint8Array(W * W);
  const temps = new Float32Array(CS * CS);
  const rivers = new Float32Array(CS * CS);
  for (let dz = 0; dz < W; dz++) for (let dx = 0; dx < W; dx++) {
    const h = T.column(x0 + dx - R, z0 + dz - R);
    Hs[dx + dz * W] = h; Bs[dx + dz * W] = T.biome;
    if (dx >= R && dx < R + CS && dz >= R && dz < R + CS) {
      const o = (dx - R) + (dz - R) * CS;
      biomes[o] = T.biome; temps[o] = T.temp; rivers[o] = T.river;
    }
  }
  const nS = T.nS, nCave = T.nCave, nCave2 = T.nCave2, nCave3 = T.nCave3;
  const rnd = mulberry32(hash3(seed, cx, cz, 4242));

  // 1. base terrain + caves
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const o = x + z * CS;
    const wx = x0 + x, wz = z0 + z;
    const h = Hs[(x + R) + (z + R) * W];
    const bi = biomes[o];
    const bn = BIOMES[bi].name;
    const sn = nS.n2(wx * 0.08, wz * 0.08);
    const sn2 = nS.n2(wx * 0.03 + 50, wz * 0.03 - 50);
    let top, fill, under = K.stone;
    let depth = 3 + (hash3(seed, wx, 7, wz) & 1);
    const wet = h < SEA;
    if (wet && bn !== 'mushroom_fields') {
      if (bn === 'ocean' || bn === 'deep_ocean') {
        top = bn === 'deep_ocean' ? K.gravel : (sn2 > 0.35 ? K.clay : sn > 0.25 ? K.gravel : K.sand);
        fill = top === K.clay ? K.clay : K.sand;
        if (bn === 'deep_ocean') fill = K.gravel;
      } else { top = sn2 > 0.2 ? K.clay : sn > 0.3 ? K.gravel : (bn === 'swamp' ? K.dirt : K.sand); fill = bn === 'swamp' ? K.dirt : K.sand; }
    } else switch (bn) {
      case 'desert': top = K.sand; fill = K.sand; under = K.sandstone; break;
      case 'beach': top = K.sand; fill = K.sand; under = K.sandstone; depth = 4; break;
      case 'badlands': top = K.red_sand; fill = K.terracotta; under = K.terracotta; depth = 6; break;
      case 'snowy_tundra': top = K.snow_block; fill = K.dirt; break;
      case 'taiga': top = sn > 0.3 ? K.podzol : K.grass_block; fill = K.dirt; break;
      case 'mushroom_fields': top = K.mycelium; fill = K.dirt; break;
      case 'mountains':
        if (h > 88 + sn * 6) { top = K.snow_block; fill = K.stone; depth = 2; }
        else if (h > 66 + sn * 4) { top = sn2 > 0.3 ? K.gravel : K.stone; fill = K.stone; }
        else { top = K.grass_block; fill = K.dirt; }
        break;
      case 'savanna': top = sn > 0.4 ? K.coarse_dirt : K.grass_block; fill = K.dirt; break;
      default: top = K.grass_block; fill = K.dirt;
    }
    let base = (h + 1) << 8;
    // fill column
    blocks[x + (z << 4)] = K.bedrock;
    if (hash3(seed, wx, 1, wz) & 1) blocks[x + (z << 4) + 256] = K.bedrock;
    else blocks[x + (z << 4) + 256] = K.stone;
    for (let y = 2; y <= h; y++) {
      let id;
      if (y === h) id = top;
      else if (y > h - depth) id = fill;
      else id = under === K.stone ? K.stone : (y > h - depth - 3 ? under : K.stone);
      if (bn === 'badlands' && y > SEA - 6 && y < h && id !== K.stone) id = ((y + ((sn * 2) | 0)) % 5 === 0) ? K.red_sandstone : K.terracotta;
      blocks[x + (z << 4) + (y << 8)] = id;
    }
    // water fill
    if (h < SEA) {
      const ice = temps[o] < -0.5 && (bn === 'ocean' || bn === 'river' || bn === 'deep_ocean');
      for (let y = h + 1; y <= SEA; y++) blocks[x + (z << 4) + (y << 8)] = (ice && y === SEA) ? K.ice : K.water;
    }
    // caves
    const mouth = nCave3.n2(wx * 0.012 + 33, wz * 0.012) > 0.3;
    const yMax = h - 1;
    const skipTop = (h < SEA ? 8 : (mouth ? 0 : 3));
    for (let y = 3; y <= yMax - skipTop; y++) {
      const dpt = h - y;
      let carve = false;
      const ch = nCave.n3(wx * 0.022, y * 0.035, wz * 0.022);
      if (ch > 0.42 + (dpt < 12 ? 0.12 : 0) + (y > 60 ? 0.05 : 0)) carve = true;
      else {
        const a = nCave2.n3(wx * 0.018, y * 0.026, wz * 0.018);
        const aa = a < 0 ? -a : a;
        if (aa < 0.075) {
          const b = nCave3.n3(wx * 0.018 + 71.3, y * 0.026, wz * 0.018 - 19.7);
          const ab = b < 0 ? -b : b;
          if (ab < 0.075 * (dpt < 6 ? 0.7 : 1)) carve = true;
        }
      }
      if (carve) {
        const i = x + (z << 4) + (y << 8);
        if (blocks[i] !== K.bedrock) blocks[i] = y <= 10 ? K.lava : 0;
      }
    }
  }

  // 2. stone variants + ores
  const VAR = [K.andesite, K.granite, K.diorite, K.gravel, K.dirt];
  for (let v = 0; v < VAR.length; v++) {
    const n = v < 3 ? 6 : 4;
    for (let i = 0; i < n; i++) {
      sphere(blocks, (rnd() * CS) | 0, 5 + ((rnd() * (v === 4 ? 80 : 60)) | 0), (rnd() * CS) | 0, v < 3 ? 3 : 2, VAR[v], STONE_ONLY);
    }
  }
  const ORE_REPL = new Uint8Array(256);
  for (const n of ['stone', 'andesite', 'granite', 'diorite']) ORE_REPL[K[n]] = 1;
  for (const o of ORES) {
    for (let i = 0; i < o.count; i++) {
      blob(blocks, rnd, (rnd() * CS) | 0, o.min + ((rnd() * (o.max - o.min)) | 0), (rnd() * CS) | 0, o.size, o.id, ORE_REPL);
    }
  }
  for (let i = 0; i < 10; i++) {
    const x = (rnd() * CS) | 0, z = (rnd() * CS) | 0;
    if (biomes[x + z * CS] === B.mountains) blob(blocks, rnd, x, 4 + ((rnd() * 56) | 0), z, 2, K.emerald_ore, ORE_REPL);
  }

  // 3. decoration (own chunk columns)
  const rd = mulberry32(hash3(seed, cx, cz, 777));
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const o = x + z * CS;
    const wx = x0 + x, wz = z0 + z;
    const h = Hs[(x + R) + (z + R) * W];
    if (h < SEA || h >= WH - 20) continue;
    const bi = biomes[o], bn = BIOMES[bi].name;
    const gi = x + (z << 4) + (h << 8);
    const ground = blocks[gi];
    if (blocks[gi + 256] !== 0) continue;
    const r = rd();
    let put = 0;
    const grassy = ground === K.grass_block || ground === K.podzol || ground === K.coarse_dirt;
    if (grassy) {
      let gchance = 0, fchance = 0.004;
      switch (bn) {
        case 'plains': gchance = 0.2; fchance = 0.012; break;
        case 'forest': gchance = 0.09; fchance = 0.006; break;
        case 'birch_forest': gchance = 0.09; fchance = 0.006; break;
        case 'savanna': gchance = 0.3; fchance = 0.002; break;
        case 'jungle': gchance = 0.25; fchance = 0.005; break;
        case 'taiga': gchance = 0.08; fchance = 0.002; break;
        case 'swamp': gchance = 0.12; fchance = 0.01; break;
        case 'mountains': gchance = 0.02; fchance = 0.002; break;
        default: gchance = 0.02;
      }
      const fl = FLOWER_IDS[bn];
      const patch = nS.n2(wx * 0.06 + 9, wz * 0.06 - 9);
      if (fl && fl.length && patch > 0.35 && rd() < 0.35) {
        const cell = hash3(seed, (wx / 8) | 0, 5, (wz / 8) | 0);
        put = fl[cell % fl.length];
        if (bn === 'plains' && (cell >> 8) % 11 === 0) put = K.sunflower;
      } else if (r < fchance && fl && fl.length) put = fl[(rd() * fl.length) | 0];
      else if (r < fchance + gchance) {
        put = (bn === 'taiga' || bn === 'snowy_tundra' || (bn === 'jungle' && rd() < 0.35)) ? K.fern : K.tall_grass;
        if (bn === 'taiga' && rd() < 0.5) put = K.fern;
      } else if ((bn === 'forest' || bn === 'taiga' || bn === 'swamp') && r > 0.996) put = rd() < 0.5 ? K.red_mushroom : K.brown_mushroom;
      else if ((bn === 'plains' || bn === 'forest') && r > 0.9992) put = K.pumpkin;
      else if (bn === 'jungle' && r > 0.994) put = K.melon;
    } else if (ground === K.mycelium) {
      if (r < 0.05) put = rd() < 0.5 ? K.red_mushroom : K.brown_mushroom;
    } else if (ground === K.sand || ground === K.red_sand) {
      if (bn === 'desert' || bn === 'badlands') {
        if (r < 0.012) put = K.dead_bush;
        else if (r > 0.9965) {
          const hh = 1 + ((rd() * 3) | 0);
          for (let k = 1; k <= hh; k++) blocks[x + (z << 4) + ((h + k) << 8)] = K.cactus;
        }
      }
    }
    if (ground === K.sand || ground === K.grass_block || ground === K.dirt) {
      if (h === SEA && rd() < 0.12) {
        const n1 = Hs[(x + R + 1) + (z + R) * W] < SEA || Hs[(x + R - 1) + (z + R) * W] < SEA || Hs[(x + R) + (z + R + 1) * W] < SEA || Hs[(x + R) + (z + R - 1) * W] < SEA;
        if (n1) { const hh = 1 + ((rd() * 3) | 0); for (let k = 1; k <= hh; k++) blocks[x + (z << 4) + ((h + k) << 8)] = K.sugar_cane; put = 0; }
      }
    }
    if (put) blocks[x + (z << 4) + ((h + 1) << 8)] = put;
  }

  // 4. trees (origins from a margin around the chunk so canopies cross borders consistently)
  for (let tz = -R; tz < CS + R; tz++) for (let tx = -R; tx < CS + R; tx++) {
    const wx = x0 + tx, wz = z0 + tz;
    const ci = (tx + R) + (tz + R) * W;
    const h = Hs[ci];
    const def = TREE_BY_BIOME[Bs[ci]];
    if (!def || h < SEA || h > 95) continue;
    const hv = hash3(seed ^ 0x7ee, wx, 3, wz);
    const hr = hv / 4294967296;
    if (hr >= def[0]) continue;
    // spacing: skip if a neighbour also qualifies with a smaller hash
    let skip = false;
    for (let dz = -1; dz <= 1 && !skip; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nh = hash3(seed ^ 0x7ee, wx + dx, 3, wz + dz) / 4294967296;
      if (nh < def[0] && nh < hr) { skip = true; break; }
    }
    if (skip) continue;
    // choose type
    let pick = ((hv >>> 3) & 1023) / 1024;
    let type = def[1][0][0];
    for (const [t, p] of def[1]) { if (pick < p) { type = t; break; } pick -= p; }
    if (type === 'dark_oak' && (tx + 1 >= CS + R || tz + 1 >= CS + R)) type = 'oak';
    // ground must exist in the generated terrain model (no cave hole) – evaluate from terrain, not from chunk
    const gb = groundBlockAt(T, seed, wx, wz, h, Bs[ci]);
    if (!gb) continue;
    const trnd = mulberry32(hash3(seed, wx, 9, wz));
    buildTree(type, trnd, (dx, dy, dz, id, isLog) => {
      const lx = tx + dx, lz = tz + dz, y = h + dy;
      if (lx < 0 || lx >= CS || lz < 0 || lz >= CS || y >= WH) return;
      const i = lx + (lz << 4) + (y << 8);
      const cur = blocks[i];
      if (isLog) { if (cur === 0 || LEAFTAB[cur] || PLANTTAB[cur] || cur === K.snow_block && false) blocks[i] = id; }
      else if (cur === 0 || PLANTTAB[cur]) blocks[i] = id;
    });
    // ground under dark oak/jungle trunk and under trunk -> dirt
  }
  return { blocks, biomes };
}

const LEAFTAB = new Uint8Array(256), PLANTTAB = new Uint8Array(256);
for (const n of Object.keys(K)) {
  if (n.endsWith('_leaves')) LEAFTAB[K[n]] = 1;
}
for (const n of ['tall_grass', 'fern', 'dead_bush', 'dandelion', 'poppy', 'blue_orchid', 'allium', 'azure_bluet', 'red_tulip', 'orange_tulip', 'oxeye_daisy', 'cornflower', 'lily_of_the_valley', 'sunflower', 'red_mushroom', 'brown_mushroom']) PLANTTAB[K[n]] = 1;

// Is the surface block at (x,h,z) something a tree may grow on, and not carved by a cave?
function groundBlockAt(T, seed, wx, wz, h, biome) {
  const bn = BIOMES[biome].name;
  if (bn === 'desert' || bn === 'badlands' || bn === 'beach' || bn === 'mushroom_fields') return 0;
  if (bn === 'mountains' && h > 66) return 0;
  const nCave3 = T.nCave3;
  if (nCave3.n2(wx * 0.012 + 33, wz * 0.012) > 0.3) {
    // mouth area: surface may be carved – require no cave at the ground cell
    const ch = T.nCave.n3(wx * 0.022, h * 0.035, wz * 0.022);
    if (ch > 0.42) return 0;
    const a = T.nCave2.n3(wx * 0.018, h * 0.026, wz * 0.018);
    if (Math.abs(a) < 0.075) return 0;
  }
  return 1;
}
