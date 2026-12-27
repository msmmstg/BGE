// Plants, crops, fluids, fire and crafted/decorative block tiles.
import { TS, shade, mix, ramp, rgb, makeNoise } from './palette.js';
import { G, planks, cobble, stoneBase } from './blocks.js';

const STEM = 0x3f8a2c, STEM_L = 0x5cb03c, STEM_D = 0x2b6a1c;

// ---------- plants (transparent background) ----------
const stem = (t, x, y0, y1, c = STEM) => { t.vline(x, y0, y1 - y0 + 1, c); };
const leafPair = (t, x, y) => { t.set(x - 1, y, STEM_L); t.set(x - 2, y - 1, STEM); t.set(x + 1, y + 1, STEM_L); t.set(x + 2, y, STEM); };

G.tall_grass = (t) => {
  const blades = [[2, 9], [4, 12], [5, 7], [7, 13], [8, 10], [10, 14], [11, 8], [13, 11], [14, 6]];
  for (const [x, h] of blades) {
    const lean = t.pick([-1, 0, 0, 1]);
    for (let i = 0; i < h; i++) t.set(x + (i > h * 0.6 ? lean : 0), 15 - i, i > h * 0.75 ? STEM_L : i % 3 === 0 ? STEM_D : STEM);
  }
  t.outline && 0;
};
G.fern = (t) => {
  const frond = (dx, len, c) => {
    for (let i = 0; i < len; i++) {
      const x = 8 + Math.round(dx * i * 0.45), y = 15 - Math.round(i * 0.95 + Math.abs(dx) * 0.0);
      t.set(x, y, c);
      if (i > 1) { t.set(x - 1, y, STEM_D); t.set(x + 1, y, STEM_D); }
    }
  };
  frond(0, 14, 0x2f7a22); frond(-1, 12, 0x3a8c2a); frond(1, 12, 0x3a8c2a); frond(-2, 9, 0x2f7a22); frond(2, 9, 0x2f7a22); frond(-3.4, 6, 0x3a8c2a); frond(3.4, 6, 0x3a8c2a);
  t.vline(8, 12, 4, 0x246018);
};
G.dead_bush = (t) => {
  const wood = [0x6e4e2a, 0x7e5c34, 0x5a3e20];
  t.line(8, 15, 8, 10, wood[0]); t.line(8, 10, 4, 5, wood[1]); t.line(8, 10, 12, 4, wood[1]); t.line(8, 12, 5, 9, wood[2]);
  t.line(8, 11, 11, 8, wood[2]); t.line(4, 5, 3, 3, wood[0]); t.line(4, 5, 6, 3, wood[0]); t.line(12, 4, 13, 2, wood[0]); t.line(12, 4, 10, 2, wood[0]);
  t.line(5, 9, 3, 8, wood[1]); t.line(11, 8, 14, 8, wood[1]);
};
const flowerBase = (t, stemX = 8, top = 7) => { stem(t, stemX, top, 15); leafPair(t, stemX, 12); t.set(stemX, 15, STEM_D); };
G.dandelion = (t) => {
  flowerBase(t, 8, 7);
  t.rect(6, 4, 5, 4, 0xf4d21a); t.rect(7, 3, 3, 1, 0xf4d21a); t.rect(7, 8, 3, 1, 0xf4d21a);
  t.set(6, 4, 0xfbea5a); t.set(8, 5, 0xc89a0a); t.set(9, 6, 0xd8ac10); t.set(7, 6, 0xd8ac10); t.set(10, 7, 0xc89a0a);
};
G.poppy = (t) => {
  flowerBase(t, 8, 7);
  t.rect(5, 3, 7, 5, 0xd42a1c); t.rect(6, 2, 5, 1, 0xd42a1c); t.rect(6, 8, 5, 1, 0xd42a1c);
  t.rect(7, 4, 3, 2, 0x2a1a1a); t.set(5, 3, 0xe8503a); t.set(6, 2, 0xe8503a); t.set(11, 7, 0xa01810); t.set(10, 8, 0xa01810);
};
G.blue_orchid = (t) => {
  flowerBase(t, 8, 8);
  t.rect(4, 4, 8, 4, 0x4fc4e8); t.rect(5, 3, 6, 1, 0x7ce0f8); t.rect(5, 8, 6, 1, 0x3aa8d0);
  t.rect(7, 5, 2, 2, 0xe8fbff); t.set(4, 4, 0x9aeeff); t.set(11, 7, 0x2a88b0); t.set(3, 5, 0x4fc4e8); t.set(12, 6, 0x4fc4e8);
};
G.allium = (t) => {
  stem(t, 8, 8, 15); leafPair(t, 8, 13);
  t.disc(8, 5, 4, 3.6, 0xb464e0);
  t.speckle(0, []);
  for (const [x, y, c] of [[6, 3, 0xd890f4], [9, 3, 0xd890f4], [7, 5, 0xd890f4], [10, 5, 0x8a40b8], [5, 6, 0x8a40b8], [8, 7, 0x8a40b8], [7, 2, 0xe8b0ff], [9, 6, 0xe8b0ff]]) t.set(x, y, c);
};
G.azure_bluet = (t) => {
  stem(t, 6, 8, 15); stem(t, 10, 6, 15); leafPair(t, 8, 13);
  for (const [cx, cy] of [[6, 7], [10, 5]]) {
    t.rect(cx - 2, cy - 1, 5, 3, 0xf4f4f0); t.rect(cx - 1, cy - 2, 3, 5, 0xf4f4f0); t.set(cx, cy, 0xf0d040); t.set(cx - 2, cy + 1, 0xc8c8c4);
  }
};
const tulip = (t, main, light, dark) => {
  stem(t, 8, 7, 15); leafPair(t, 8, 12);
  t.rect(6, 3, 5, 5, main); t.set(6, 3, light); t.set(8, 3, dark); t.set(10, 3, light); t.set(7, 2, main); t.set(9, 2, main);
  t.vline(8, 4, 3, dark); t.set(6, 7, dark); t.set(10, 7, dark); t.set(7, 8, dark); t.set(9, 8, dark); t.set(7, 4, light);
};
G.red_tulip = (t) => tulip(t, 0xd02020, 0xf05a4a, 0x8a1010);
G.orange_tulip = (t) => tulip(t, 0xe88020, 0xffaa50, 0xa85010);
G.oxeye_daisy = (t) => {
  flowerBase(t, 8, 7);
  for (const [x, y] of [[8, 1], [8, 5], [11, 3], [5, 3], [10, 2], [6, 2], [10, 5], [6, 5]]) t.rect(x - 1, y - 1, 2, 2, 0xf6f6f0);
  t.rect(7, 3, 3, 2, 0xf0b820); t.set(7, 3, 0xf8d848); t.set(5, 3, 0xd4d4cc); t.set(11, 4, 0xd4d4cc);
};
G.cornflower = (t) => {
  flowerBase(t, 8, 6);
  for (const [x, y] of [[8, 2], [6, 3], [10, 3], [5, 5], [11, 5], [8, 5], [7, 4], [9, 4], [8, 3]]) t.set(x, y, 0x4a6ae0);
  for (const [x, y] of [[5, 4], [11, 4], [8, 1], [7, 6], [9, 6]]) t.set(x, y, 0x7a94f4);
  t.set(8, 4, 0x2a3aa0);
};
G.lily_of_the_valley = (t) => {
  t.curve([8, 15], [8, 6], [11, 2], 0x3f8a2c, 1); t.line(8, 13, 4, 10, STEM_L); t.line(4, 10, 3, 9, STEM_L);
  t.line(8, 12, 12, 10, STEM_L);
  for (const [x, y] of [[10, 3], [11, 5], [10, 7], [9, 4]]) { t.rect(x - 1, y, 3, 2, 0xf8f8f4); t.set(x - 1, y + 1, 0xc8d4c0); t.set(x + 1, y + 1, 0xc8d4c0); }
};
G.sunflower = (t) => {
  stem(t, 8, 7, 15, 0x4a8a2a); t.set(7, 11, STEM_L); t.set(6, 10, STEM); t.set(9, 12, STEM_L); t.set(10, 11, STEM);
  t.disc(8, 4.5, 5.4, 4.6, 0xf4c820);
  for (const [x, y] of [[8, 0], [3, 1], [13, 1], [3, 8], [13, 8], [8, 9]]) t.set(x, y, 0xf4c820);
  t.disc(8, 4.5, 2.6, 2.4, 0x6a4018);
  t.speckle(0, []);
  for (const [x, y] of [[7, 3], [9, 5], [8, 4]]) t.set(x, y, 0x4a2c10);
  for (const [x, y] of [[4, 2], [11, 2], [4, 7], [11, 7], [7, 0], [9, 8]]) t.set(x, y, 0xfce45a);
};
G.red_mushroom = (t) => {
  t.rect(7, 9, 3, 6, 0xe8e0c8); t.vline(9, 9, 6, 0xc8c0a8);
  t.rect(3, 4, 10, 5, 0xd62a22); t.rect(4, 3, 8, 1, 0xd62a22); t.rect(5, 2, 6, 1, 0xd62a22);
  t.hline(3, 8, 10, 0xa01a16);
  for (const [x, y] of [[5, 4], [9, 3], [11, 5], [7, 6], [4, 7]]) t.rect(x, y, 2, 1, 0xf8f4ec);
};
G.brown_mushroom = (t) => {
  t.rect(7, 9, 3, 6, 0xd8cdb0); t.vline(9, 9, 6, 0xb8ad90);
  t.rect(3, 5, 10, 4, 0x9a6a3a); t.rect(4, 4, 8, 1, 0x9a6a3a); t.rect(5, 3, 6, 1, 0xa87846);
  t.hline(3, 8, 10, 0x6e4624);
  for (const [x, y] of [[5, 5], [9, 4], [11, 6], [7, 6]]) t.set(x, y, 0xb88a56);
};
G.sugar_cane = (t) => {
  for (const [x, h] of [[3, 16], [8, 14], [12, 15]]) {
    for (let i = 0; i < h; i++) {
      const y = 15 - i, joint = i % 5 === 4;
      t.set(x, y, joint ? 0x6e9c3a : 0x8ccc4a); t.set(x + 1, y, joint ? 0x4a7a22 : 0x6aaa34);
      if (!joint && i % 5 === 1) t.set(x, y, 0xa8e060);
    }
  }
  t.set(2, 9, 0x8ccc4a); t.set(10, 6, 0x8ccc4a); t.set(11, 7, 0x6aaa34);
};

// ---------- cactus / pumpkin / melon ----------
G.cactus_top = (t) => {
  t.fill(0x2e7a2a); t.frame(0, 0, 16, 16, 0x1f5a1e); t.frame(2, 2, 12, 12, 0x3a9034);
  t.rect(5, 5, 6, 6, 0x4aa840); t.speckle(8, [0x1f5a1e, 0x58bb4a]);
};
G.cactus_side = (t) => {
  for (let x = 0; x < TS; x++) for (let y = 0; y < TS; y++) t.set(x, y, [0x2e7a2a, 0x3a9034, 0x2e7a2a, 0x3a9034, 0x2a6e26][x % 5] ?? 0x2e7a2a);
  t.vline(0, 0, 16, 0x1f5a1e); t.vline(15, 0, 16, 0x1f5a1e); t.vline(7, 0, 16, 0x246a24); t.vline(8, 0, 16, 0x4aa840);
  for (const [x, y] of [[3, 2], [11, 4], [4, 8], [12, 11], [2, 13], [9, 6], [7, 12], [14, 7], [5, 5], [10, 14]]) { t.set(x, y, 0xe8f0d0); t.set(x + 1, y + 1, 0x1f5a1e); }
};
G.cactus_bottom = (t) => { t.fill(0x2e7a2a); t.frame(0, 0, 16, 16, 0x1f5a1e); t.speckle(14, [0x246a24, 0x3a9034]); };
G.pumpkin_top = (t) => {
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) t.set(x, y, shade(0xd8841a, 0.88 + 0.12 * Math.cos((x - 7.5) * 0.8) + t.r() * 0.06));
  t.frame(0, 0, 16, 16, 0xa05a10); t.rect(6, 6, 4, 4, 0x6a8a2a); t.rect(7, 7, 2, 2, 0x4a6a1a); t.set(6, 6, 0x8aaa3a);
};
G.pumpkin_side = (t) => {
  for (let x = 0; x < TS; x++) {
    const f = [0.8, 0.9, 1.0, 1.08, 1.0, 0.9, 0.78, 0.7][x % 8 > 3 ? 7 - (x % 8) : x % 8] ?? 0.9;
    for (let y = 0; y < TS; y++) t.set(x, y, shade(0xe08c1e, (x % 8 === 0 ? 0.7 : f) * (0.97 + t.r() * 0.06)));
  }
  t.hline(0, 0, 16, 0xa05a10); t.hline(0, 15, 16, 0xa05a10);
};
G.melon_top = (t) => {
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) t.set(x, y, (x + (y >> 2)) % 5 < 2 ? 0x3c8a30 : 0x5ca83c);
  t.frame(0, 0, 16, 16, 0x2a6a22); t.speckle(8, [0x80c050]);
};
G.melon_side = (t) => {
  for (let x = 0; x < TS; x++) for (let y = 0; y < TS; y++) t.set(x, y, [0x4a9a34, 0x5ca83c, 0x2e7428, 0x2e7428, 0x4a9a34, 0x6cb844][(x + (y > 7 ? 1 : 0)) % 6] * 1);
  t.speckle(10, [0x80c050, 0x286a22]); t.hline(0, 0, 16, 0x2a6a22); t.hline(0, 15, 16, 0x2a6a22);
};

// ---------- fluids / fire / torch ----------
function waterFrame(t, f) {
  const base = [0x2850c8, 0x2e5ad2, 0x3466dc, 0x2c58cc];
  const nz = makeNoise(t.rand, 4);
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    const v = nz(x + f * 4, y + (f % 2) * 4 - f * 3);
    const w = Math.sin((x + f * 3) * 0.7 + Math.sin(y * 0.5 + f)) * 0.5 + 0.5;
    const k = Math.min(0.999, v * 0.65 + w * 0.35);
    const c = shade(base[Math.floor(k * 4)], 1);
    t.set(x, y, c, 175 + Math.floor(k * 30));
  }
  for (let i = 0; i < 5; i++) { const x = (i * 7 + f * 5) % 16, y = (i * 5 + f * 3 + 2) % 16; t.set(x, y, 0x7aa4f6, 205); t.set((x + 1) % 16, y, 0x7aa4f6, 205); }
}
function lavaFrame(t, f) {
  const nz = makeNoise(t.rand, 4);
  const pal = [0x9a1c00, 0xd4400a, 0xf27a10, 0xffa820, 0xffd040];
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    const v = nz(x + f * 3, y - f * 2) * 0.7 + (Math.sin((x - f * 2) * 0.9 + y * 0.6) * 0.5 + 0.5) * 0.3;
    t.set(x, y, pal[Math.min(4, Math.floor(v * 5.4))]);
  }
}
function fireFrame(t, f) {
  const rnd = t.rand;
  const cols = [0xc8200a, 0xe84a0c, 0xff8a14, 0xffc42a, 0xfff0a0];
  const tongues = [[3, 9], [6, 13], [9, 15], [12, 11], [5, 6], [10, 7], [8, 10], [1, 6], [14, 7]];
  for (const [x0, h0] of tongues) {
    const h = Math.max(3, Math.round(h0 + Math.sin(f * 1.7 + x0) * 2 + (rnd() - 0.5) * 2));
    for (let i = 0; i < h; i++) {
      const y = 15 - i, sway = Math.round(Math.sin(i * 0.5 + f * 1.3 + x0) * (i / h) * 1.5);
      const k = i / h;
      const c = k < 0.25 ? cols[4] : k < 0.5 ? cols[3] : k < 0.75 ? cols[2] : k < 0.9 ? cols[1] : cols[0];
      const w = k < 0.5 ? 2 : 1;
      for (let dx = 0; dx < w; dx++) t.set(x0 + sway + dx, y, c);
    }
  }
  for (let x = 2; x < 14; x++) if (t.alpha(x, 14) === 0) t.set(x, 15, cols[(x + f) % 3 + 1]);
}
G.water = (t) => waterFrame(t, 0);
G.lava = (t) => lavaFrame(t, 0);
G.fire = (t) => fireFrame(t, 0);
for (let i = 0; i < 4; i++) {
  G[`water_${i}`] = (t) => waterFrame(t, i);
  G[`lava_${i}`] = (t) => lavaFrame(t, i);
  G[`fire_${i}`] = (t) => fireFrame(t, i);
}
G.torch = (t) => {
  t.rect(7, 7, 2, 9, 0x7a5a2c); t.vline(7, 7, 9, 0x946e36); t.vline(8, 8, 8, 0x5e4420);
  t.rect(6, 3, 4, 4, 0xf08a1a); t.rect(7, 2, 2, 1, 0xffd23a); t.rect(7, 3, 2, 3, 0xffe45a); t.set(7, 4, 0xfff6b0); t.set(6, 6, 0xc84a0a); t.set(9, 6, 0xc84a0a);
  t.set(6, 3, 0xd8620c); t.set(9, 3, 0xd8620c); t.set(8, 1, 0xf08a1a);
};

// ---------- crafted / decorative ----------
G.glass = (t) => {
  t.frame(0, 0, 16, 16, 0xd4ecf4, 255);
  t.set(2, 2, 0xffffff, 230); t.set(3, 3, 0xffffff, 200); t.set(2, 3, 0xe8f6fa, 180); t.set(3, 2, 0xe8f6fa, 180);
  t.line(6, 2, 4, 4, 0xffffff, 150); t.set(12, 12, 0xcfe8f0, 160); t.set(13, 11, 0xcfe8f0, 120); t.set(11, 13, 0xcfe8f0, 120);
  t.rect(1, 1, 14, 14, 0xe8f6fa, 28);
  t.frame(0, 0, 16, 16, 0xcfe8f2, 255);
};
G.crafting_table_top = (t) => {
  planks(t, 0xa87a44);
  t.frame(0, 0, 16, 16, 0x5a3a1c);
  for (const p of [5, 10]) { t.vline(p, 1, 14, 0x6e4c28); t.hline(1, p, 14, 0x6e4c28); }
  t.rect(1, 1, 3, 3, 0xc8a062); t.rect(11, 11, 4, 4, 0xc8a062);
  t.rect(6, 6, 4, 4, 0x8a6030);
};
G.crafting_table_side = (t) => {
  planks(t, 0xa87a44);
  t.rect(0, 0, 16, 4, 0x5e4020); t.hline(0, 3, 16, 0x3e2a14); t.hline(0, 0, 16, 0x7a5630);
  t.rect(2, 5, 4, 8, 0x2e2e2e); t.rect(3, 6, 2, 3, 0xb0b4b8); t.rect(3, 9, 2, 4, 0x6a4a28);
  t.rect(8, 6, 6, 6, 0x6a4a28); t.rect(9, 7, 4, 4, 0x8a6a40); t.hline(8, 12, 6, 0x3e2a14);
  t.frame(0, 4, 16, 12, 0x5a3a1c, 0);
  t.vline(0, 4, 12, 0x6e4c28); t.vline(15, 4, 12, 0x6e4c28);
};
G.furnace_top = (t) => {
  stoneBase(t, 0x8a8a8a, 0.12); t.frame(0, 0, 16, 16, 0x5a5a5a); t.frame(2, 2, 12, 12, 0x707070); t.rect(4, 4, 8, 8, 0x4a4a4a); t.rect(5, 5, 6, 6, 0x303030);
};
G.furnace_side = (t) => {
  cobble(t, 0x858585, 0.72);
  t.frame(0, 0, 16, 16, 0x4a4a4a);
  t.rect(3, 3, 10, 5, 0x1e1e1e); t.hline(3, 3, 10, 0x0a0a0a); t.rect(4, 4, 8, 3, 0x2a2a2a);
  t.rect(3, 9, 10, 5, 0x1e1e1e); t.rect(4, 10, 8, 3, 0xc84a10); t.rect(5, 11, 6, 2, 0xf29a24); t.set(6, 11, 0xffd24a); t.set(9, 12, 0xffd24a);
  t.hline(3, 9, 10, 0x6a6a6a); t.hline(3, 14, 10, 0x6a6a6a);
};
G.chest_top = (t) => {
  planks(t, 0x9a6a30); t.frame(0, 0, 16, 16, 0x4a2e12); t.frame(1, 1, 14, 14, 0xb48040);
  t.vline(2, 2, 12, 0x7a5224); t.vline(13, 2, 12, 0x7a5224);
};
G.chest_side = (t) => {
  planks(t, 0x9a6a30);
  t.frame(0, 0, 16, 16, 0x4a2e12); t.hline(1, 1, 14, 0xb48040); t.hline(0, 5, 16, 0x3a220c); t.hline(0, 6, 16, 0x6a4420);
  t.rect(7, 4, 2, 5, 0x1e1e1e); t.rect(7, 5, 2, 3, 0xd8d4c8); t.set(7, 5, 0xffffff); t.set(8, 7, 0x8a8678);
  t.vline(1, 7, 8, 0x7a5224); t.vline(14, 7, 8, 0x7a5224);
};
G.bookshelf = (t) => {
  planks(t, 0xb48a4e);
  const cols = [0xa83a2a, 0x2a6aa8, 0x3a8a3a, 0x8a5a2a, 0x7a3a98, 0xc8a02a, 0x4a4a52, 0xb44a6a];
  for (const [y0, h] of [[1, 5], [9, 5]]) {
    t.rect(1, y0, 14, h, 0x2a1c10);
    let x = 1;
    while (x < 15) {
      const w = t.ri(1, 3), hh = h - t.ri(0, 1), c = t.pick(cols);
      for (let i = 0; i < w && x + i < 15; i++) { t.vline(x + i, y0 + h - hh, hh, i === 0 ? shade(c, 1.2) : c); }
      if (x + w < 15) t.vline(x + w, y0, h, 0x2a1c10);
      x += w + 1;
    }
  }
  t.hline(0, 0, 16, 0x6a4c26); t.hline(0, 7, 16, 0x6a4c26); t.hline(0, 8, 16, 0x6a4c26); t.hline(0, 15, 16, 0x6a4c26);
};
G.tnt_top = (t) => {
  t.noiseFill(ramp(0xb8aa90, 4, 0.08), { period: 4, grain: 0.6 }); t.frame(0, 0, 16, 16, 0x8a7c64);
  t.rect(6, 6, 4, 4, 0x4a3a2a); t.rect(7, 7, 2, 2, 0x1e1810); t.vline(8, 3, 4, 0xe8e0c8); t.set(8, 2, 0xff8a14); t.set(7, 2, 0xffd23a); t.set(9, 3, 0xf0b020);
};
G.tnt_side = (t) => {
  t.noiseFill(ramp(0xc02c20, 4, 0.1), { period: 4, grain: 0.6 });
  t.rect(0, 5, 16, 7, 0xe8e2d0); t.hline(0, 5, 16, 0xb8b2a0); t.hline(0, 11, 16, 0xb8b2a0);
  for (const x of [0, 4, 8, 12]) t.vline(x + 3, 0, 16, 0x9a2018);
  t.hline(0, 0, 16, 0x8a1a12); t.hline(0, 15, 16, 0x8a1a12);
  const glyph = { T: ['XXX', '.X.', '.X.', '.X.', '.X.'], N: ['X.X', 'XXX', 'XXX', 'X.X', 'X.X'] };
  const put = (ch, x0) => glyph[ch].forEach((row, j) => { for (let i = 0; i < 3; i++) if (row[i] === 'X') t.set(x0 + i, 6 + j, 0x2a2a2a); });
  put('T', 2); put('N', 6); put('T', 11);
  for (let j = 0; j < 5; j++) { t.set(5, 6 + j, 0xe8e2d0); }
  t.set(9, 6, 0xe8e2d0);
};
G.tnt_bottom = (t) => { t.noiseFill(ramp(0xb02a1e, 4, 0.08), { period: 4, grain: 0.6 }); t.frame(0, 0, 16, 16, 0x8a1a12); t.rect(6, 6, 4, 4, 0x6a1a12); };
G.hay_top = (t) => {
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    const d = Math.floor(Math.hypot(x - 7.5, y - 7.5));
    t.set(x, y, shade(0xd4aa28, d % 2 ? 0.88 : 1.04) );
  }
  t.frame(0, 0, 16, 16, 0xa27c14); t.speckle(12, [0xe8c848, 0xb08a1c]);
};
G.hay_side = (t) => {
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) t.set(x, y, shade(0xd4aa28, 0.9 + t.r() * 0.2));
  for (let i = 0; i < 18; i++) t.vline(t.ri(0, 15), t.ri(0, 13), t.ri(2, 4), t.pick([0xe8c848, 0xb08a1c]));
  for (const y of [3, 11]) { t.hline(0, y, 16, 0x7a4e1a); t.hline(0, y + 1, 16, 0x5c3a14); }
  t.hline(0, 0, 16, 0xa27c14); t.hline(0, 15, 16, 0xa27c14);
};
G.glowstone = (t) => {
  const { } = {};
  t.noiseFill([0xc88820, 0xe4a830, 0xf4c448, 0xffe070, 0xd49a28], { period: 4, grain: 0.5 });
  for (let i = 0; i < 7; i++) { const x = t.ri(1, 13), y = t.ri(1, 13); t.rect(x, y, 2, 2, t.pick([0xfff2a8, 0xffe888, 0xa8681a])); }
  t.speckle(10, [0xfff8c8, 0x8a5a14]);
};
const wool = (t, base) => {
  t.noiseFill(ramp(base, 4, 0.09), { period: 4, grain: 0.7 });
  for (let i = 0; i < 24; i++) t.set(t.ri(0, 15), t.ri(0, 15), shade(base, t.r() < 0.5 ? 0.86 : 1.12));
  for (let y = 1; y < 16; y += 4) for (let x = (y >> 2) % 2 * 2; x < 16; x += 4) t.set(x, y, shade(base, 0.9));
};
G.white_wool = (t) => wool(t, 0xe8e8e8);
G.red_wool = (t) => wool(t, 0xb02e26);
G.orange_wool = (t) => wool(t, 0xf07613);
G.yellow_wool = (t) => wool(t, 0xf8c627);
G.green_wool = (t) => wool(t, 0x5e7c16);
G.blue_wool = (t) => wool(t, 0x3c44aa);
G.pink_wool = (t) => wool(t, 0xf38baa);
G.black_wool = (t) => wool(t, 0x2a2a30);
