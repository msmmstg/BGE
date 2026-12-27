// Terrain, stone, wood and ore tile generators. Each generator draws into a seeded 16x16 Tex.
import { TS, shade, mix, ramp, rgb, makeNoise } from './palette.js';

export const G = {};

// ---------- helpers ----------
function voronoi(t, n) {
  const seeds = [];
  for (let i = 0; i < n; i++) seeds.push([t.r() * TS, t.r() * TS, 0.85 + t.r() * 0.3]);
  const id = new Array(TS * TS);
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    let best = 1e9, bi = 0;
    seeds.forEach(([sx, sy], i) => {
      for (const ox of [-TS, 0, TS]) for (const oy of [-TS, 0, TS]) {
        const d = (x - sx - ox) ** 2 + (y - sy - oy) ** 2;
        if (d < best) { best = d; bi = i; }
      }
    });
    id[y * TS + x] = bi;
  }
  return { id, seeds };
}

function cobble(t, base, edgeF = 0.62) {
  const { id, seeds } = voronoi(t, 9);
  const tones = seeds.map(() => 0.82 + t.r() * 0.34);
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    const c = id[y * TS + x];
    const r = id[y * TS + ((x + 1) % TS)], d = id[((y + 1) % TS) * TS + x];
    let f = tones[c] * (0.94 + t.r() * 0.12);
    if (r !== c || d !== c) f *= edgeF;
    else if (id[y * TS + ((x + TS - 1) % TS)] !== c || id[((y + TS - 1) % TS) * TS + x] !== c) f *= 1.12;
    t.set(x, y, shade(base, f));
  }
}

function stoneBase(t, base = 0x7d7d7d, spread = 0.2) {
  t.noiseFill(ramp(base, 5, spread), { period: 4, grain: 0.45 });
}

// ---------- terrain ----------
G.stone = (t) => { stoneBase(t); t.speckle(6, [shade(0x7d7d7d, 0.78)]); };
G.cobblestone = (t) => cobble(t, 0x7b7b7b);
G.mossy_cobblestone = (t) => {
  cobble(t, 0x7b7b7b);
  const nz = makeNoise(t.rand, 3);
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    const v = nz(x, y);
    if (v > 0.55) t.set(x, y, mix(t.get(x, y), [58 + t.ri(0, 30), 120 + t.ri(0, 40), 40], 0.75));
  }
};
G.stone_bricks = (t) => {
  stoneBase(t, 0x808080, 0.1);
  const mortar = 0x555555;
  for (const y of [0, 7, 8, 15]) t.hline(0, y, 16, mortar);
  t.vline(7, 1, 6, mortar); t.vline(3, 8, 7, mortar); t.vline(11, 8, 7, mortar);
  for (let y = 1; y < 15; y++) for (let x = 0; x < 16; x++) if (t.get(x, y)[0] !== 0x55 && y % 8 === 1) t.set(x, y, shade(t.get(x, y), 1.1));
};
G.bricks = (t) => {
  const base = [0xa4452f, 0xb04f37, 0x973c29, 0xb85a40];
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) t.set(x, y, t.pick(base));
  const mortar = 0xb8b0a4;
  for (let row = 0; row < 4; row++) {
    t.hline(0, row * 4 + 3, 16, mortar);
    const off = row % 2 ? 4 : 0;
    for (let x = off; x < 16; x += 8) t.vline(x, row * 4, 3, mortar);
  }
};
G.andesite = (t) => { t.noiseFill(ramp(0x8a8a88, 5, 0.18), { period: 3, grain: 0.35 }); t.speckle(8, [0x6c6c6a, 0x9e9e9b]); };
G.granite = (t) => { t.noiseFill(ramp(0x9a6a58, 5, 0.18), { period: 4, grain: 0.4 }); t.speckle(16, [0xc08c78, 0x6e4638, 0xd2a898]); };
G.diorite = (t) => { t.noiseFill(ramp(0xbdbdbb, 4, 0.1), { period: 4, grain: 0.4 }); t.speckle(14, [0x7e7e7e, 0x555555, 0xe4e4e2]); };

const sandTile = (t, base, dark) => { t.noiseFill(ramp(base, 4, 0.07), { period: 4, grain: 0.7 }); t.speckle(5, [dark]); };
G.sand = (t) => sandTile(t, 0xdccf8f, 0xc2b374);
G.red_sand = (t) => sandTile(t, 0xbe6a2c, 0x9c5220);
const sandstone = (t, base, dark, part) => {
  t.noiseFill(ramp(base, 4, 0.05), { period: 4, grain: 0.6 });
  if (part === 'side') {
    t.hline(0, 0, 16, shade(base, 1.08)); t.hline(0, 3, 16, dark); t.hline(0, 4, 16, shade(base, 0.9));
    t.hline(0, 11, 16, shade(base, 0.9)); t.hline(0, 15, 16, dark);
  } else if (part === 'top') {
    t.frame(0, 0, 16, 16, shade(base, 0.93)); t.speckle(8, [dark]);
  }
};
G.sandstone_top = (t) => sandstone(t, 0xd9cb8a, 0xb8aa6c, 'top');
G.sandstone_side = (t) => sandstone(t, 0xd9cb8a, 0xb8aa6c, 'side');
G.sandstone_bottom = (t) => sandstone(t, 0xd2c383, 0xb8aa6c, 'bottom');
G.red_sandstone_top = (t) => sandstone(t, 0xb5602a, 0x8f4a1e, 'top');
G.red_sandstone_side = (t) => sandstone(t, 0xb5602a, 0x8f4a1e, 'side');
G.red_sandstone_bottom = (t) => sandstone(t, 0xab5826, 0x8f4a1e, 'bottom');

G.obsidian = (t) => {
  t.noiseFill([0x0e0a18, 0x150f26, 0x1c1434, 0x241a42], { period: 4, grain: 0.5 });
  t.speckle(6, [0x3b2a6a, 0x4a3786]);
  for (let i = 0; i < 3; i++) { const x = t.ri(1, 12), y = t.ri(1, 12); t.line(x, y, x + 2, y + 1, 0x5a45a0); }
};
G.bedrock = (t) => {
  t.noiseFill([0x1e1e1e, 0x2e2e2e, 0x434343, 0x5a5a5a, 0x727272], { period: 4, grain: 0.7 });
  for (let i = 0; i < 6; i++) t.rect(t.ri(0, 13), t.ri(0, 13), t.ri(2, 3), t.ri(1, 3), t.pick([0x151515, 0x6a6a6a]));
};

G.dirt = (t) => {
  t.noiseFill(ramp(0x866043, 5, 0.18), { period: 4, grain: 0.55 });
  t.speckle(7, [0x6a4a30, 0x9b7653]);
  for (let i = 0; i < 3; i++) t.set(t.ri(0, 15), t.ri(0, 15), 0x5d4128);
};
G.coarse_dirt = (t) => {
  G.dirt(t);
  for (let i = 0; i < 12; i++) { const x = t.ri(0, 14), y = t.ri(0, 14); const c = t.pick([0x9a9a94, 0x7c7c78, 0xb0aaa0]); t.rect(x, y, 2, 1 + (i % 2), c); }
};
G.grass_top = (t) => {
  t.noiseFill([0x4c8f2c, 0x55a032, 0x5fb03a, 0x6bbd44, 0x46862a], { period: 4, grain: 0.55 });
  t.speckle(6, [0x3d7a22, 0x79c94f]);
};
function grassSide(t, topPal, dirtGen = G.dirt) {
  dirtGen(t);
  const h = [];
  for (let x = 0; x < TS; x++) h.push(2 + (t.r() < 0.45 ? 1 : 0) + (t.r() < 0.18 ? 1 : 0));
  for (let x = 0; x < TS; x++) for (let y = 0; y < h[x]; y++) {
    t.set(x, y, y === h[x] - 1 && h[x] > 2 ? shade(topPal[1], 0.88) : t.pick(topPal));
  }
}
G.grass_side = (t) => grassSide(t, [0x55a032, 0x5fb03a, 0x4c8f2c, 0x6bbd44]);
G.podzol_top = (t) => {
  t.noiseFill(ramp(0x6a4524, 5, 0.2), { period: 4, grain: 0.5 });
  t.speckle(14, [0x8a5a24, 0x4a3016, 0xa87238, 0x5a3c1a]);
};
G.podzol_side = (t) => grassSide(t, [0x6a4524, 0x7a5028, 0x5a3a1c, 0x8a5a24]);
G.mycelium_top = (t) => {
  t.noiseFill([0x6a5e72, 0x756982, 0x82768f, 0x5e5366], { period: 4, grain: 0.55 });
  t.speckle(8, [0x9b8fa8, 0x4d4358]);
};
G.mycelium_side = (t) => grassSide(t, [0x6a5e72, 0x756982, 0x82768f, 0x5e5366]);
G.gravel = (t) => {
  const { id, seeds } = voronoi(t, 14);
  const pal = [0x84807f, 0x6e6b6a, 0x9a9695, 0x5f5c5b, 0xa8a4a0, 0x777371];
  const tones = seeds.map(() => t.pick(pal));
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    const c = id[y * TS + x];
    const edge = id[y * TS + ((x + 1) % TS)] !== c || id[((y + 1) % TS) * TS + x] !== c;
    t.set(x, y, edge ? shade(tones[c], 0.7) : shade(tones[c], 0.95 + t.r() * 0.1));
  }
};
G.clay = (t) => { t.noiseFill(ramp(0x9ca3b0, 4, 0.06), { period: 4, grain: 0.7 }); t.speckle(4, [0xb4bac6]); };
G.snow_block = (t) => { t.noiseFill([0xf0f5f8, 0xf8fbfd, 0xffffff, 0xe6eef4], { period: 4, grain: 0.6 }); };
G.ice = (t) => {
  t.noiseFill([0x8fbaf2, 0x9cc4f6, 0xa8cdf8, 0x86b2ec], { period: 3, grain: 0.3 });
  t.line(2, 13, 9, 6, 0xd8ecff); t.line(9, 6, 13, 6, 0xd8ecff); t.line(5, 3, 7, 5, 0xc4e0ff); t.set(12, 11, 0xe8f4ff);
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) { const p = t.get(x, y); t.set(x, y, p, 205); }
  t.frame(0, 0, 16, 16, 0xbad6fb, 235);
};
G.packed_ice = (t) => {
  t.noiseFill([0x7aa8e8, 0x86b2ee, 0x93bdf2, 0x6f9de0], { period: 4, grain: 0.35 });
  t.line(1, 10, 6, 5, 0xc7e0ff); t.line(8, 14, 14, 8, 0xc7e0ff); t.speckle(5, [0xe0f0ff]);
};
G.terracotta = (t) => { t.noiseFill(ramp(0x9a6046, 4, 0.06), { period: 4, grain: 0.7 }); };

// ---------- ores ----------
const blob = (t, x, y, shape, [main, light, dark]) => {
  const px = { sq: [[0, 0], [1, 0], [0, 1], [1, 1]], plus: [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]], wide: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1]], tall: [[0, 0], [0, 1], [1, 1], [0, 2], [1, 2]], dot: [[0, 0]], pair: [[0, 0], [1, 0]] }[shape];
  px.forEach(([dx, dy], i) => t.set(x + dx, y + dy, i === 0 ? light : i === px.length - 1 ? dark : main));
};
const ore = (t, pal, layout) => {
  stoneBase(t);
  t.speckle(5, [shade(0x7d7d7d, 0.78)]);
  for (const [x, y, shape, p] of layout) blob(t, x, y, shape, pal[p ?? 0]);
};
const C = (m, l, d) => [rgb(m), rgb(l), rgb(d)];
G.coal_ore = (t) => ore(t, [C(0x1d1d1d, 0x4a4a4a, 0x0a0a0a)], [[2, 2, 'wide'], [9, 1, 'sq'], [6, 6, 'plus'], [11, 9, 'wide'], [2, 10, 'tall'], [8, 12, 'sq']]);
G.iron_ore = (t) => ore(t, [C(0xd8a888, 0xf0cdb4, 0x9a6a4c)], [[2, 3, 'pair'], [8, 2, 'sq'], [5, 7, 'dot'], [11, 6, 'pair'], [3, 11, 'sq'], [9, 11, 'pair'], [13, 13, 'dot'], [1, 8, 'dot']]);
G.gold_ore = (t) => ore(t, [C(0xf5d13a, 0xfff7a0, 0xb98a14)], [[3, 2, 'sq'], [10, 3, 'sq'], [6, 7, 'sq'], [2, 10, 'sq'], [11, 10, 'sq'], [8, 13, 'dot']]);
G.copper_ore = (t) => {
  ore(t, [C(0xc87a4a, 0xe8a070, 0x8a4a2a), C(0x3fb594, 0x74e0c0, 0x1f7a62)], [[2, 2, 'sq'], [9, 2, 'wide'], [5, 7, 'sq', 1], [11, 8, 'sq'], [2, 11, 'wide'], [9, 12, 'dot', 1], [13, 5, 'dot', 1]]);
};
G.diamond_ore = (t) => ore(t, [C(0x4ee6e0, 0xcffffb, 0x1f9fa6)], [[2, 2, 'plus'], [10, 1, 'plus'], [6, 7, 'plus'], [11, 9, 'plus'], [1, 11, 'plus']]);
G.redstone_ore = (t) => {
  ore(t, [C(0xd81a14, 0xff6a50, 0x7a0a08)], [[2, 3, 'dot'], [4, 2, 'dot'], [8, 3, 'pair'], [12, 2, 'dot'], [3, 7, 'pair'], [7, 8, 'dot'], [10, 7, 'sq'], [13, 10, 'dot'], [2, 11, 'dot'], [5, 12, 'pair'], [9, 12, 'dot'], [12, 13, 'pair'], [6, 5, 'dot']]);
};
G.lapis_ore = (t) => ore(t, [C(0x2b4fb8, 0x6f8fe8, 0x14297a)], [[1, 2, 'wide'], [9, 1, 'sq'], [5, 6, 'tall'], [11, 6, 'wide'], [2, 11, 'sq'], [8, 11, 'wide']]);
G.emerald_ore = (t) => ore(t, [C(0x19c25a, 0x9bf5b8, 0x0a7a34)], [[3, 3, 'tall'], [10, 2, 'tall'], [7, 9, 'tall'], [1, 10, 'sq'], [12, 11, 'sq']]);

// ---------- mineral blocks ----------
function mineral(t, base, { light = 1.2, dark = 0.78, pattern = 'panels', accent = 0xffffff } = {}) {
  t.noiseFill(ramp(base, 4, 0.06), { period: 4, grain: 0.7 });
  if (pattern === 'panels') {
    t.frame(0, 0, 16, 16, shade(base, dark)); t.frame(3, 3, 10, 10, shade(base, light));
    t.frame(4, 4, 8, 8, shade(base, dark * 1.05));
  } else if (pattern === 'ingots') {
    for (const [x, y] of [[1, 1], [8, 1], [1, 8], [8, 8]]) {
      t.rect(x, y, 7, 6, shade(base, 1.05)); t.hline(x, y, 7, shade(base, light)); t.vline(x, y, 6, shade(base, light));
      t.hline(x, y + 5, 7, shade(base, dark)); t.vline(x + 6, y, 6, shade(base, dark));
    }
  } else if (pattern === 'facets') {
    t.frame(0, 0, 16, 16, shade(base, dark));
    t.line(1, 14, 14, 1, shade(base, light)); t.line(1, 10, 10, 1, shade(base, 1.1)); t.line(5, 14, 14, 5, shade(base, 1.1));
    t.line(3, 1, 14, 12, shade(base, dark)); t.speckle(5, [accent]);
  } else if (pattern === 'spots') {
    t.speckle(26, [shade(base, 1.3), shade(base, 0.7), shade(base, 1.15)]); t.edge(0.82);
  } else if (pattern === 'chunks') {
    t.noiseFill([0x1a1a1a, 0x222222, 0x2c2c2c, 0x111111], { period: 4, grain: 0.5 });
    for (let i = 0; i < 9; i++) t.rect(t.ri(0, 13), t.ri(0, 13), t.ri(2, 4), t.ri(2, 3), t.pick([0x363636, 0x0c0c0c, 0x444444]));
    t.edge(0.7);
  }
}
G.coal_block = (t) => mineral(t, 0x1b1b1b, { pattern: 'chunks' });
G.iron_block = (t) => mineral(t, 0xd6d6d6, { pattern: 'panels', light: 1.1, dark: 0.72 });
G.gold_block = (t) => mineral(t, 0xf5cf2e, { pattern: 'ingots', light: 1.25, dark: 0.74 });
G.copper_block = (t) => { mineral(t, 0xc4704a, { pattern: 'panels', light: 1.2, dark: 0.7 }); t.speckle(5, [0x3fb594, 0x2f8f78]); };
G.diamond_block = (t) => mineral(t, 0x44d8d8, { pattern: 'facets', light: 1.35, dark: 0.7, accent: 0xe8ffff });
G.emerald_block = (t) => mineral(t, 0x1fbf5c, { pattern: 'facets', light: 1.35, dark: 0.65, accent: 0xc8ffd8 });
G.lapis_block = (t) => mineral(t, 0x2d4fb0, { pattern: 'spots' });
G.redstone_block = (t) => { mineral(t, 0xb01810, { pattern: 'spots' }); t.speckle(8, [0xff4030]); };

// ---------- wood ----------
const WOODS = {
  oak: { plank: 0xb48a4e, bark: 0x6a5233, barkDark: 0x4a3720, leaf: [0x2f7a1f, 0x3d8c28, 0x4a9e32, 0x266a18] },
  birch: { plank: 0xd8cc94, bark: 0xe6e2d6, barkDark: 0x2b2b2b, leaf: [0x6a9a3c, 0x78aa48, 0x86ba54, 0x5a8a30] },
  spruce: { plank: 0x7a5a34, bark: 0x4a3622, barkDark: 0x2e2012, leaf: [0x1f4a30, 0x285a3a, 0x31694a, 0x183e28] },
  jungle: { plank: 0xb07e56, bark: 0x58461d, barkDark: 0x3a2d10, leaf: [0x1f8a14, 0x2a9c1c, 0x38b026, 0x187a10] },
  acacia: { plank: 0xb85e32, bark: 0x6e665c, barkDark: 0x4a443c, leaf: [0x6a9420, 0x7aa42a, 0x8ab434, 0x5a8418] },
  dark_oak: { plank: 0x46301a, bark: 0x30220f, barkDark: 0x1c1408, leaf: [0x1f5a18, 0x286a20, 0x327a28, 0x184c12] },
};

function planks(t, base) {
  for (let b = 0; b < 4; b++) {
    const y0 = b * 4, tone = 0.94 + t.r() * 0.12;
    for (let y = 0; y < 3; y++) for (let x = 0; x < TS; x++) t.set(x, y0 + y, shade(base, tone * (0.97 + t.r() * 0.06)));
    for (let x = 0; x < TS; x++) t.set(x, y0 + 3, shade(base, 0.7));
    for (let i = 0; i < 3; i++) {
      const gy = y0 + t.ri(0, 2), gx = t.ri(0, 12), gl = t.ri(3, 8);
      t.hline(gx, gy, gl, shade(base, 0.86));
    }
    const jx = t.ri(2, 13);
    t.vline(jx, y0, 3, shade(base, 0.72));
    t.set(jx - 1, y0, shade(base, 1.1)); t.set(jx + 1, y0 + 1, shade(base, 1.08));
  }
}
function logSide(t, bark, dark, kind) {
  for (let x = 0; x < TS; x++) {
    const col = 0.82 + t.r() * 0.36;
    for (let y = 0; y < TS; y++) t.set(x, y, shade(bark, col * (0.94 + t.r() * 0.12)));
  }
  if (kind === 'birch') {
    for (let i = 0; i < 7; i++) { const x = t.ri(0, 12), y = t.ri(0, 15); t.hline(x, y, t.ri(2, 4), dark); }
    for (let x = 0; x < TS; x++) t.set(x, 15, shade(bark, 0.85));
  } else {
    for (let i = 0; i < 6; i++) t.vline(t.ri(0, 15), t.ri(0, 12), t.ri(3, 6), dark);
    if (kind === 'jungle') for (let i = 0; i < 6; i++) t.set(t.ri(0, 15), t.ri(0, 15), 0x3c7a24);
  }
}
function logTop(t, bark, wood, kind) {
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    const rd = Math.hypot(x - 7.5, y - 7.5);
    if (d >= 6.5) t.set(x, y, shade(bark, 0.85 + t.r() * 0.3));
    else {
      const ring = Math.floor(rd * 0.9) % 2;
      t.set(x, y, shade(wood, (ring ? 0.88 : 1.02) * (0.97 + t.r() * 0.06)));
    }
  }
  t.set(7, 7, shade(wood, 0.7)); t.set(8, 8, shade(wood, 0.72));
  if (kind === 'birch') for (let i = 0; i < 4; i++) t.set(t.ri(0, 15), t.pick([0, 15]), 0x2b2b2b);
}
function leaves(t, pal) {
  const nz = makeNoise(t.rand, 4);
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    const v = Math.min(0.999, nz(x, y) * 0.55 + t.r() * 0.45);
    t.set(x, y, pal[Math.floor(v * pal.length)]);
  }
  const holes = [];
  for (let i = 0; i < 20; i++) holes.push([t.ri(0, 15), t.ri(0, 15)]);
  for (const [x, y] of holes) { t.erase(x, y); if (t.r() < 0.35) t.erase(x + 1, y); }
  const src = t.d.slice();
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    if (src[(y * TS + x) * 4 + 3] === 0) continue;
    const below = y + 1 < TS ? src[((y + 1) * TS + x) * 4 + 3] : 255;
    if (below === 0) t.set(x, y, shade(t.get(x, y), 0.72));
  }
}
for (const [w, o] of Object.entries(WOODS)) {
  G[`${w}_planks`] = (t) => planks(t, o.plank);
  G[`${w}_log_side`] = (t) => logSide(t, o.bark, o.barkDark, w);
  G[`${w}_log_top`] = (t) => logTop(t, o.bark, o.plank, w);
  G[`${w}_leaves`] = (t) => leaves(t, o.leaf.map(rgb));
}
export { planks, logSide, logTop, leaves, cobble, stoneBase, mineral };
