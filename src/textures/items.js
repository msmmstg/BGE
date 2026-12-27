// Item sprites (non-block items). Drawn with primitives, then bevelled + outlined for a hand-pixelled look.
import { TS, shade, mix, rgb } from './palette.js';

export const I = {};
const OUT = 0x141210;
const finish = (t, { bevel = true, outline = OUT } = {}) => { if (bevel) t.bevel(1.2, 0.78); if (outline !== null) t.outline(outline); return t; };

// ---------- tools ----------
const MAT = {
  wood: { l: 0xc09a58, m: 0xa07a3c, d: 0x6e5128 },
  stone: { l: 0xb4b4b4, m: 0x8c8c8c, d: 0x5e5e5e },
  iron: { l: 0xf2f2f2, m: 0xc8c8cc, d: 0x8e8e96 },
  gold: { l: 0xfff48a, m: 0xf6c82a, d: 0xb68414 },
  diamond: { l: 0xc4fffa, m: 0x4fe6d8, d: 0x1a9aa0 },
};
const HANDLE = { l: 0xa8803c, m: 0x84602c, d: 0x5a4020 };

function handle(t, x0, y0, x1, y1) {
  t.line(x0, y0, x1, y1, HANDLE.m);
  t.line(x0 + 1, y0, x1 + 1, y1, HANDLE.d);
  t.line(x0, y0 - 1, x1, y1 - 1, HANDLE.l);
}
const paint = (m) => (x, y) => (x + y) % 5 === 0 ? m.l : (x * 2 + y) % 7 === 0 ? m.d : m.m;

I.pickaxe = (t, m) => {
  handle(t, 2, 14, 10, 5);
  t.curve([2, 6], [9, -1], [14, 9], m.m, 2);
  t.curve([2, 5], [9, -2], [14, 8], m.l, 1);
  t.set(2, 6, m.d); t.set(14, 10, m.d); t.set(3, 7, m.d); t.set(13, 11, m.d);
  t.set(8, 2, m.l); t.set(9, 2, m.l);
  finish(t);
};
I.axe = (t, m) => {
  handle(t, 2, 14, 10, 6);
  t.poly([[7, 4], [9, 1], [13, 1], [15, 3], [14, 6], [15, 10], [12, 9], [9, 7]], paint(m));
  t.line(9, 2, 13, 2, m.l); t.line(14, 4, 14, 6, m.l); t.line(14, 7, 14, 9, m.d); t.line(11, 8, 13, 8, m.d); t.line(8, 4, 9, 6, m.l);
  finish(t);
};
I.shovel = (t, m) => {
  handle(t, 2, 14, 10, 6);
  const ell = [];
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, u = Math.cos(a) * 4.4, v = Math.sin(a) * 2.5; ell.push([12 + (u + v) * 0.707, 4 + (v - u) * 0.707]); }
  t.poly(ell, paint(m));
  t.set(11, 2, m.l); t.set(12, 2, m.l); t.set(10, 3, m.l); t.line(13, 7, 15, 5, m.d); t.set(10, 6, m.d);
  finish(t);
};
I.sword = (t, m) => {
  t.poly([[13, 1], [15, 3], [15, 4], [6, 12], [4, 10], [12, 2]], paint(m));
  t.line(14, 2, 5, 11, m.l); t.line(15, 4, 6, 12, m.d);
  t.thick(3, 9, 7, 13, 0x6a4a28); t.thick(3, 8, 7, 12, 0x8a6a3a);
  handle(t, 1, 15, 4, 12);
  t.set(2, 14, 0x6a4a28);
  finish(t);
};
I.hoe = (t, m) => {
  handle(t, 2, 14, 11, 5);
  t.poly([[6, 2], [12, 1], [14, 3], [14, 5], [12, 5], [11, 4], [7, 4], [5, 6], [5, 4]], paint(m));
  t.line(7, 2, 12, 2, m.l); t.line(13, 4, 12, 5, m.d);
  finish(t);
};
for (const [mn, m] of Object.entries(MAT)) {
  for (const type of ['pickaxe', 'axe', 'shovel', 'sword', 'hoe']) I[`${mn}_${type}`] = (t) => I[type](t, m);
}

I.stick = (t) => { t.line(3, 13, 12, 4, 0x8a6430); t.line(4, 13, 13, 4, 0x6a4a22); t.line(3, 12, 12, 3, 0xa8803c); finish(t); };
I.shears = (t) => {
  t.line(10, 1, 4, 9, 0xd8d8dc); t.line(11, 1, 5, 9, 0xa0a0a8); t.line(5, 1, 11, 9, 0xe8e8ec); t.line(4, 1, 10, 9, 0xb0b0b8);
  t.disc(4.5, 12.5, 2.4, 2.4, 0xc0392b); t.disc(11.5, 12.5, 2.4, 2.4, 0xc0392b); t.disc(4.5, 12.5, 1, 1, 0); t.disc(11.5, 12.5, 1, 1, 0);
  for (const [x, y] of [[4, 12], [4, 13], [5, 12], [5, 13], [11, 12], [11, 13], [12, 12], [12, 13]]) t.erase(x, y);
  t.set(8, 9, 0x606068);
  finish(t);
};
I.flint_and_steel = (t) => {
  t.curve([2, 14], [1, 5], [9, 5], 0xc4c4cc, 1); t.curve([3, 14], [2, 6], [9, 6], 0x80808a, 1); t.set(2, 13, 0xe8e8ee);
  t.poly([[8, 7], [14, 5], [15, 8], [12, 14], [8, 13]], (x, y) => ((x + y) % 4 === 0 ? 0x5a5a62 : 0x3a3a42));
  t.set(9, 8, 0x80808a); t.set(10, 8, 0x80808a); t.set(13, 7, 0x80808a);
  t.set(5, 3, 0xffd23a); t.set(4, 2, 0xff8a14); t.set(6, 2, 0xfff0a0);
  finish(t);
};
I.bow = (t) => {
  t.curve([4, 1], [14, 2], [14, 12], 0x8a6430, 2);
  t.curve([3, 1], [13, 1], [13, 11], 0xb48a44, 1);
  t.set(13, 7, 0x4a3418); t.set(14, 8, 0x4a3418); t.set(14, 7, 0x4a3418);
  finish(t);
  t.line(5, 2, 13, 13, 0xe4e0d4);
};
I.arrow = (t) => {
  t.line(3, 13, 12, 4, 0x8a6430); t.line(4, 13, 13, 4, 0x6a4a22);
  t.poly([[12, 1], [15, 1], [15, 4], [13, 4], [12, 3]], 0xb0b0b8); t.set(14, 2, 0xf0f0f4);
  t.poly([[1, 15], [1, 11], [4, 12], [5, 15]], 0xf4f4f0); t.poly([[0, 14], [2, 14], [3, 13], [1, 11]], 0xd8d8d0);
  finish(t);
};
const bucketBody = (t, fill) => {
  t.poly([[3, 4], [13, 4], [11, 14], [5, 14]], (x, y) => (x < 6 ? 0xdcdce2 : x > 10 ? 0x8e8e96 : 0xb8b8c0));
  t.rect(4, 4, 8, 2, fill ?? 0x2a2a30);
  if (fill) { t.rect(4, 4, 8, 2, fill); t.hline(4, 4, 8, shade(fill, 1.25)); }
  t.hline(3, 3, 10, 0xe8e8ee);
  finish(t);
};
I.bucket = (t) => bucketBody(t, null);
I.water_bucket = (t) => bucketBody(t, 0x3a66e0);
I.lava_bucket = (t) => bucketBody(t, 0xf27a10);

// ---------- materials ----------
const ingot = (m) => (t) => {
  t.poly([[2, 9], [5, 5], [14, 5], [11, 9]], m.l);
  t.poly([[2, 9], [11, 9], [11, 13], [2, 13]], m.m);
  t.poly([[11, 9], [14, 5], [14, 9], [11, 13]], m.d);
  t.hline(3, 9, 8, shade(m.l, 1.1)); t.set(6, 6, shade(m.l, 1.2)); t.set(7, 6, shade(m.l, 1.2));
  t.line(3, 10, 3, 12, shade(m.m, 1.12)); t.set(13, 7, shade(m.d, 0.85));
  finish(t, { bevel: false });
};
I.iron_ingot = ingot({ l: 0xf0f0f2, m: 0xc6c6cc, d: 0x8a8a94 });
I.gold_ingot = ingot({ l: 0xfff48a, m: 0xf6c82a, d: 0xb68414 });
I.copper_ingot = ingot({ l: 0xf0a878, m: 0xd47a4c, d: 0x8e4a2a });
I.diamond = (t) => {
  t.poly([[4, 3], [12, 3], [15, 7], [8, 14], [1, 7]], 0x4fe6d8);
  t.poly([[4, 3], [12, 3], [11, 7], [5, 7]], 0xa8fff6); t.poly([[1, 7], [5, 7], [8, 14]], 0x2fc4bc); t.poly([[15, 7], [11, 7], [8, 14]], 0x1a9aa0);
  t.line(5, 7, 8, 14, 0x3cd4c8); t.line(11, 7, 8, 14, 0x2aaeac); t.set(5, 4, 0xffffff); t.set(6, 4, 0xe8fffc); t.set(4, 5, 0xffffff);
  finish(t, { bevel: false });
};
I.emerald = (t) => {
  t.poly([[5, 1], [11, 1], [14, 4], [14, 11], [11, 14], [5, 14], [2, 11], [2, 4]], 0x1fc45e);
  t.poly([[5, 1], [11, 1], [10, 4], [6, 4]], 0x8af2ae); t.poly([[2, 4], [6, 4], [6, 11], [2, 11]], 0x14a048);
  t.poly([[10, 4], [14, 4], [14, 11], [10, 11]], 0x0e7c36); t.poly([[6, 11], [10, 11], [11, 14], [5, 14]], 0x0e8a3c);
  t.set(4, 3, 0xe8ffee); t.set(5, 2, 0xe8ffee); t.rect(6, 5, 4, 5, 0x2ed872);
  finish(t, { bevel: false });
};
I.coal = (t) => {
  t.poly([[3, 6], [6, 3], [11, 3], [14, 7], [13, 12], [8, 14], [4, 12]], 0x242428);
  t.poly([[6, 3], [11, 3], [10, 6], [6, 6]], 0x4a4a52); t.set(5, 5, 0x5a5a62); t.set(11, 9, 0x12121a); t.line(5, 10, 9, 12, 0x12121a); t.set(8, 7, 0x3a3a42);
  finish(t, { bevel: false });
};
I.charcoal = (t) => {
  t.poly([[3, 6], [6, 3], [11, 3], [14, 7], [13, 12], [8, 14], [4, 12]], 0x3a3028);
  t.poly([[6, 3], [11, 3], [10, 6], [6, 6]], 0x5e4e3c); t.line(4, 9, 12, 8, 0x241c16); t.line(5, 11, 11, 12, 0x241c16); t.set(5, 5, 0x76624a);
  finish(t, { bevel: false });
};
I.redstone = (t) => {
  t.poly([[2, 12], [6, 5], [10, 4], [14, 11], [11, 14], [5, 14]], 0xc81610);
  t.poly([[6, 6], [10, 5], [11, 9], [7, 10]], 0xe83020);
  for (const [x, y] of [[7, 7], [9, 8], [5, 11], [12, 11], [8, 12]]) t.set(x, y, 0xff6a50);
  for (const [x, y] of [[4, 12], [11, 12], [8, 13]]) t.set(x, y, 0x7a0a08);
  finish(t, { bevel: false });
};
I.lapis_lazuli = (t) => {
  for (const [cx, cy, r] of [[5.5, 6.5, 3.5], [10.5, 7, 3.2], [8, 11.5, 3.4]]) {
    t.disc(cx, cy, r, r * 0.9, 0x2b4fb8); t.disc(cx - 0.8, cy - 0.8, r * 0.55, r * 0.5, 0x4a72e0);
  }
  for (const [x, y] of [[4, 5], [9, 6], [7, 10], [12, 8]]) t.set(x, y, 0xa0baf8);
  for (const [x, y] of [[6, 8], [11, 9], [9, 13]]) t.set(x, y, 0x182a78);
  finish(t, { bevel: false });
};
I.flint = (t) => {
  t.poly([[3, 10], [6, 4], [9, 2], [13, 6], [12, 12], [7, 14]], 0x4a4a52);
  t.poly([[6, 4], [9, 2], [10, 6], [7, 7]], 0x72727c); t.line(8, 8, 12, 11, 0x303038); t.set(5, 8, 0x62626c);
  finish(t, { bevel: false });
};
I.string = (t) => {
  t.line(2, 13, 6, 5, 0xeeeeea); t.line(6, 5, 10, 12, 0xeeeeea); t.line(10, 12, 14, 3, 0xeeeeea);
  t.line(3, 13, 7, 5, 0xbcbcb4); t.line(7, 5, 11, 12, 0xbcbcb4); t.line(11, 12, 15, 3, 0xbcbcb4);
  finish(t, { bevel: false, outline: 0x3a3a38 });
};
I.feather = (t) => {
  t.poly([[2, 14], [3, 8], [8, 2], [14, 1], [13, 7], [8, 12]], (x, y) => (x + y) % 4 === 0 ? 0xdcdcd8 : 0xf4f4f0);
  t.line(2, 14, 13, 2, 0xb0b0aa); t.line(4, 9, 6, 9, 0xd0d0cc); t.line(8, 5, 10, 6, 0xd0d0cc); t.line(8, 11, 10, 8, 0xd0d0cc);
  finish(t, { bevel: false, outline: 0x4a4a48 });
};
I.leather = (t) => {
  t.poly([[3, 3], [13, 3], [14, 8], [12, 13], [4, 13], [2, 8]], 0xa05a2c);
  t.poly([[3, 3], [13, 3], [12, 6], [4, 6]], 0xc07a44); t.rect(4, 9, 8, 3, 0x7a421e);
  t.line(4, 7, 11, 7, 0x6a3818); t.set(5, 9, 0xc07a44);
  for (const x of [4, 6, 8, 10]) t.set(x, 7, 0xe0b080);
  finish(t, { bevel: false });
};
I.bone = (t) => {
  t.thick(4, 12, 11, 5, 0xeeeadb); t.line(3, 12, 10, 5, 0xfffff4); t.line(5, 12, 12, 5, 0xc8c4b0);
  for (const [x, y] of [[3, 11], [2, 13], [4, 13], [3, 14], [12, 3], [13, 4], [11, 3], [14, 3]]) t.set(x, y, 0xeeeadb);
  t.set(2, 14, 0xc8c4b0); t.set(14, 4, 0xc8c4b0);
  finish(t, { bevel: false, outline: 0x3a3830 });
};
const pile = (cols, outline) => (t) => {
  t.poly([[1, 13], [5, 6], [8, 3], [11, 6], [15, 13]], cols[1]);
  t.poly([[3, 12], [6, 7], [8, 5], [10, 7], [12, 12]], cols[0]);
  t.poly([[5, 11], [8, 6], [11, 11]], cols[2]);
  for (const [x, y] of [[8, 4], [6, 8], [4, 12], [10, 9]]) t.set(x, y, cols[3]);
  t.hline(2, 13, 12, cols[4]);
  finish(t, { bevel: false, outline });
};
I.bone_meal = pile([0xeeeeea, 0xcfcfc8, 0xffffff, 0xffffff, 0xa8a8a0], 0x3a3a38);
I.gunpowder = pile([0x6a6a6e, 0x4a4a50, 0x8a8a90, 0xa8a8b0, 0x303034], 0x141416);
I.sugar = pile([0xf2f2ee, 0xd0d4dc, 0xffffff, 0xffffff, 0xaab0bc], 0x3a3e48);
I.glowstone_dust = pile([0xf6c840, 0xd09420, 0xffe880, 0xfffbd0, 0x9a6a14], 0x4a300a);
I.paper = (t) => {
  t.poly([[3, 2], [12, 2], [13, 13], [4, 14]], 0xf0eee6);
  t.poly([[3, 2], [12, 2], [12, 4], [3, 4]], 0xfffffc);
  for (const y of [5, 7, 9, 11]) t.hline(5, y, y === 11 ? 4 : 6, 0xaaa89c);
  t.line(13, 3, 13, 13, 0xc8c6ba);
  finish(t, { bevel: false, outline: 0x3a382e });
};
I.book = (t) => {
  t.poly([[3, 2], [13, 2], [13, 14], [3, 14]], 0x7a3a1c);
  t.rect(3, 2, 2, 12, 0x5a2a12); t.rect(5, 3, 8, 10, 0x9a4e26); t.rect(5, 3, 8, 1, 0xb86a3a);
  t.rect(12, 3, 1, 10, 0xe8e0c4);
  t.rect(7, 6, 4, 3, 0xd8b84a); t.set(8, 7, 0x7a3a1c);
  finish(t, { bevel: false });
};
I.wheat = (t) => {
  for (const [tx, ty] of [[4, 4], [8, 2], [12, 4]]) {
    t.line(8, 14, tx, ty + 3, 0xb8963c);
    t.vline(tx, ty - 1, 4, 0xe8c448);
    for (let i = 0; i < 3; i++) { t.set(tx - 1, ty + i - 1, i % 2 ? 0xc89c30 : 0xf4d860); t.set(tx + 1, ty + i, i % 2 ? 0xf4d860 : 0xc89c30); }
    t.set(tx, ty - 2, 0xf4d860);
  }
  t.hline(5, 11, 7, 0x8a5a2a); t.hline(5, 12, 7, 0x6a4420);
  finish(t, { bevel: false });
};
I.wheat_seeds = (t) => {
  for (const [x, y] of [[4, 4], [9, 3], [11, 8], [5, 10], [9, 12], [7, 7]]) {
    t.rect(x, y, 2, 2, 0x7ab030); t.set(x, y, 0xa8d848); t.set(x + 1, y + 1, 0x4a7a1e);
  }
  finish(t, { bevel: false, outline: 0x1f3a0e });
};
I.clay_ball = (t) => { t.disc(8, 8, 5.4, 5.2, 0x9aa3b4); t.disc(7, 6.5, 3, 2.6, 0xb8c0d0); t.set(6, 5, 0xdce2ee); t.hline(5, 12, 6, 0x70788a); t.set(11, 9, 0x70788a); finish(t, { bevel: false }); };
I.brick = (t) => {
  t.poly([[2, 6], [14, 6], [14, 12], [2, 12]], 0xb24a30);
  t.hline(2, 6, 12, 0xd47058); t.hline(2, 11, 12, 0x7a2e1c); t.vline(13, 6, 6, 0x8a3a24);
  t.speckle(0, []); for (const [x, y] of [[4, 8], [8, 9], [11, 8], [6, 7]]) t.set(x, y, 0xc45a40);
  for (const [x, y] of [[5, 9], [10, 10]]) t.set(x, y, 0x8a3a24);
  finish(t, { bevel: false });
};
I.bowl = (t) => {
  t.poly([[2, 6], [14, 6], [12, 12], [4, 12]], 0x8a5a2e);
  t.rect(3, 5, 10, 2, 0x4a2c14); t.rect(2, 5, 12, 1, 0xa87444);
  t.hline(4, 11, 8, 0x5e3a1c); t.hline(5, 12, 6, 0x4a2c14); t.vline(3, 7, 3, 0xa87444);
  finish(t, { bevel: false });
};
I.spider_eye = (t) => {
  t.disc(8, 8, 5.4, 5.2, 0xa02848); t.disc(8, 8, 4, 3.8, 0xc83a5e); t.disc(8, 8, 2.2, 3, 0x240a14);
  t.set(6, 6, 0xf08aa0); t.set(7, 5, 0xf08aa0); t.set(9, 6, 0x6a1a30);
  t.set(8, 7, 0x3a1020);
  finish(t, { bevel: false });
};
I.snowball = (t) => {
  t.disc(8, 8, 5.6, 5.4, 0xe4eef8); t.disc(7, 7, 4, 3.8, 0xffffff); t.disc(10, 11, 3, 2, 0xb8cce4);
  t.set(5, 5, 0xffffff); t.set(6, 5, 0xffffff); t.set(5, 6, 0xffffff);
  t.hline(5, 12, 6, 0x9ab4d4); t.set(12, 9, 0xb8cce4);
  finish(t, { bevel: false, outline: 0x3a4a64 });
};
I.ender_pearl = (t) => {
  t.disc(8, 8, 5.6, 5.4, 0x0e3a34); t.disc(8, 8, 4.6, 4.4, 0x1a5e50); t.disc(7.5, 7.5, 3.2, 3, 0x2a8a72); t.disc(7, 7, 1.8, 1.7, 0x62d0a8);
  t.set(6, 6, 0xd8fff0); t.set(5, 7, 0xa8f0d4);
  t.set(11, 10, 0x0a2822); t.set(10, 11, 0x0a2822); t.set(9, 12, 0x0a2822);
  t.set(10, 5, 0x1a5e50); t.set(4, 10, 0x124a40);
  finish(t, { bevel: false, outline: 0x061816 });
};
I.egg = (t) => {
  t.poly([[8, 2], [11, 4], [13, 8], [12, 12], [8, 14], [4, 12], [3, 8], [5, 4]], 0xe8dcc0);
  t.poly([[6, 4], [9, 3], [9, 6], [6, 8], [5, 7]], 0xfff6e0);
  t.poly([[10, 9], [13, 8], [12, 12], [8, 14], [8, 12]], 0xc8b898);
  for (const [x, y] of [[7, 10], [10, 7], [6, 6]]) t.set(x, y, 0xa8946c);
  finish(t, { bevel: false, outline: 0x4a4030 });
};

// ---------- food ----------
const appleBase = (t, c, hi, lo) => {
  t.poly([[8, 4], [11, 3], [14, 6], [14, 10], [11, 14], [8, 13], [5, 14], [2, 10], [2, 6], [5, 3]], c);
  t.poly([[3, 7], [5, 4], [7, 5], [6, 8]], hi); t.set(4, 6, shade(hi, 1.3)); t.set(5, 5, shade(hi, 1.2));
  t.poly([[10, 10], [13, 8], [12, 12], [10, 13]], lo);
  t.set(8, 4, shade(c, 0.6)); t.set(8, 3, shade(c, 0.6));
  t.line(8, 3, 9, 1, 0x5a3a1c); t.set(10, 1, 0x4a9a2a); t.set(11, 2, 0x4a9a2a); t.set(10, 2, 0x6aba3a);
  finish(t, { bevel: false });
};
I.apple = (t) => appleBase(t, 0xd02a20, 0xf06a50, 0x8a1812);
I.golden_apple = (t) => { appleBase(t, 0xf2c428, 0xfff08a, 0xb88414); t.set(5, 6, 0xffffff); t.set(6, 7, 0xffffff); };
I.bread = (t) => {
  t.poly([[2, 8], [4, 5], [12, 5], [14, 8], [13, 12], [3, 12]], 0xc88a3c);
  t.poly([[4, 5], [12, 5], [13, 8], [3, 8]], 0xe8b05a);
  t.poly([[3, 10], [13, 10], [13, 12], [3, 12]], 0x9a6024);
  for (const x of [5, 8, 11]) t.line(x, 6, x - 1, 8, 0xa06a28);
  t.set(5, 5, 0xf8d488); t.set(7, 5, 0xf8d488);
  finish(t, { bevel: false });
};
I.carrot = (t) => {
  t.poly([[10, 4], [13, 7], [3, 15], [2, 14]], 0xe8761a);
  t.poly([[10, 4], [12, 6], [6, 11], [5, 9]], 0xff9a3a);
  t.poly([[13, 7], [11, 10], [3, 15]], 0xb45410);
  t.line(7, 8, 9, 10, 0xb45410); t.line(5, 11, 7, 13, 0xb45410);
  t.line(11, 4, 12, 1, 0x3a8a2a); t.line(12, 5, 15, 2, 0x4aa43a); t.line(11, 4, 14, 3, 0x2e7a22); t.set(10, 3, 0x5aba46);
  finish(t, { bevel: false });
};
I.potato = (t) => {
  t.poly([[4, 5], [9, 3], [13, 6], [14, 10], [10, 13], [5, 13], [2, 9]], 0xc89c58);
  t.poly([[4, 5], [9, 3], [11, 5], [6, 8], [3, 8]], 0xe0b872);
  for (const [x, y] of [[6, 10], [10, 9], [8, 6], [12, 11]]) t.set(x, y, 0x8a6430);
  t.set(5, 6, 0xf0d098);
  finish(t, { bevel: false });
};
I.baked_potato = (t) => {
  t.poly([[3, 6], [9, 3], [13, 6], [14, 10], [10, 13], [5, 13], [2, 9]], 0x9a5e22);
  t.poly([[4, 6], [9, 4], [12, 6], [9, 9], [5, 8]], 0xc88a3a);
  t.poly([[5, 6], [9, 5], [11, 6], [8, 8]], 0xf4e49a); t.line(6, 7, 10, 6, 0xfffbd0);
  for (const [x, y] of [[6, 11], [10, 10], [12, 9], [4, 9]]) t.set(x, y, 0x5e3410);
  finish(t, { bevel: false });
};
I.melon_slice = (t) => {
  t.poly([[2, 4], [14, 4], [12, 12], [8, 14], [4, 12]], 0x2e7a28);
  t.poly([[3, 4], [13, 4], [11, 11], [8, 13], [5, 11]], 0xe8f0c0);
  t.poly([[4, 4], [12, 4], [10, 10], [8, 12], [6, 10]], 0xe0402e);
  t.hline(2, 4, 12, 0x6ac040);
  for (const [x, y] of [[6, 6], [9, 6], [7, 9], [10, 8]]) { t.set(x, y, 0x1e1010); t.set(x, y + 1, 0x1e1010); }
  t.set(5, 5, 0xf47a60);
  finish(t, { bevel: false });
};
I.cookie = (t) => {
  t.disc(8, 8, 5.8, 5.6, 0xc08840); t.disc(7.5, 7.5, 4.6, 4.4, 0xd8a45a);
  t.hline(5, 12, 7, 0x8a5a24); t.set(12, 9, 0x8a5a24);
  for (const [x, y] of [[5, 6], [9, 5], [8, 8], [11, 8], [6, 10], [10, 11]]) { t.rect(x, y, 2, 2, 0x4a2a14); t.set(x, y, 0x6a3e1e); }
  finish(t, { bevel: false });
};
const meat = (t, main, hi, lo, fat, bone) => {
  t.poly([[3, 5], [8, 2], [13, 4], [14, 9], [11, 13], [5, 13], [2, 9]], main);
  t.poly([[3, 5], [8, 2], [12, 4], [7, 7], [4, 8]], hi);
  t.poly([[11, 13], [14, 9], [13, 12]], lo); t.hline(5, 13, 7, lo); t.vline(13, 5, 6, lo);
  if (fat) { t.hline(4, 6, 4, fat); t.hline(7, 9, 4, fat); t.set(10, 6, fat); t.set(5, 10, fat); t.set(9, 11, fat); }
  if (bone) { t.rect(8, 7, 3, 3, bone); t.set(9, 8, shade(bone, 0.6)); }
  finish(t, { bevel: false });
};
I.raw_porkchop = (t) => meat(t, 0xe88a86, 0xf8b4ae, 0xb85a58, 0xfbd8d2, 0xeeeadb);
I.cooked_porkchop = (t) => meat(t, 0xa0602e, 0xc88646, 0x6e3a1a, 0xe0a860, 0xeeeadb);
I.raw_beef = (t) => meat(t, 0xb02a2e, 0xd44a4a, 0x7a181c, 0xf0d8d0, null);
I.steak = (t) => { meat(t, 0x70381a, 0x98582e, 0x4a2410, 0xc88a50, null); t.line(5, 5, 11, 11, 0x341808); t.line(8, 4, 13, 9, 0x341808); t.line(3, 8, 8, 13, 0x341808); };
I.raw_mutton = (t) => { meat(t, 0xcc5a5e, 0xe88286, 0x8a363a, 0xf4e4e0, 0xeeeadb); t.vline(2, 4, 3, 0xeeeadb); };
I.cooked_mutton = (t) => { meat(t, 0x8a4a28, 0xb06a3c, 0x5a2e16, 0xd09a58, 0xeeeadb); t.vline(2, 4, 3, 0xeeeadb); };
const drumstick = (t, main, hi, lo) => {
  t.poly([[5, 3], [9, 2], [12, 5], [12, 9], [9, 11], [5, 10], [3, 7]], main);
  t.poly([[5, 3], [9, 2], [10, 4], [6, 6], [4, 6]], hi); t.poly([[12, 9], [9, 11], [6, 10], [10, 8]], lo);
  t.thick(9, 10, 12, 13, 0xeeeadb); t.rect(12, 12, 2, 2, 0xeeeadb); t.set(14, 14, 0xeeeadb); t.set(14, 12, 0xeeeadb); t.set(12, 14, 0xeeeadb);
  t.set(10, 11, 0xc8c4b0); t.set(13, 13, 0xc8c4b0);
  finish(t, { bevel: false });
};
I.raw_chicken = (t) => drumstick(t, 0xe8b09c, 0xfad4c4, 0xb87a68);
I.cooked_chicken = (t) => drumstick(t, 0xc07a28, 0xe8a850, 0x8a4e18);
I.rotten_flesh = (t) => {
  t.poly([[3, 5], [8, 3], [13, 5], [14, 10], [10, 13], [4, 12]], 0x8a6a3a);
  t.poly([[5, 4], [9, 4], [8, 7], [4, 7]], 0xa88a50);
  for (const [x, y, c] of [[9, 8, 0x5a7a2e], [11, 6, 0x5a7a2e], [6, 10, 0x4a6a24], [5, 8, 0x6a8a38], [10, 11, 0x5a2e1e], [8, 10, 0x5a2e1e]]) t.rect(x, y, 2, 1, c);
  t.set(12, 9, 0x5a2e1e);
  finish(t, { bevel: false });
};
I.mushroom_stew = (t) => {
  t.poly([[1, 6], [15, 6], [13, 13], [3, 13]], 0x8a5a2e);
  t.rect(2, 6, 12, 1, 0xa87444); t.rect(2, 7, 12, 1, 0xb0763a);
  t.poly([[3, 4], [13, 4], [15, 6], [1, 6]], 0xb87a40);
  t.rect(3, 4, 10, 2, 0xc08a50);
  t.rect(4, 3, 3, 2, 0xb84a30); t.rect(9, 3, 3, 2, 0x8a5a38); t.set(5, 3, 0xf0e8d8); t.set(10, 3, 0xd8c8a8);
  t.hline(4, 12, 8, 0x5e3a1c); t.vline(3, 8, 4, 0xa87444);
  finish(t, { bevel: false });
};
