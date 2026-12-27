// Break-crack overlays, particles, sky sprites and utility tiles.
import { TS, mulberry32, hashStr, shade } from './palette.js';

export const E = {};

// ---------- cracks: 10 progressive stages ----------
function crackPixels() {
  const r = mulberry32(hashStr('cracks'));
  const px = new Map();
  const walk = (x, y, dx, dy, len) => {
    for (let i = 0; i < len; i++) {
      const k = y * TS + x;
      if (x < 0 || y < 0 || x >= TS || y >= TS) return;
      if (!px.has(k)) px.set(k, Math.hypot(x - 7.5, y - 7.5) + r() * 1.5);
      const q = r();
      if (q < 0.5) x += dx; else if (q < 0.8) y += dy; else { x += dx; y += dy; }
      if (r() < 0.12) { dx = r() < 0.5 ? -dx : dx; dy = r() < 0.5 ? -dy : dy; }
    }
  };
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  for (const [dx, dy] of dirs) walk(7 + (dx > 0 ? 1 : 0), 7 + (dy > 0 ? 1 : 0), dx || (r() < 0.5 ? 1 : -1), dy || (r() < 0.5 ? 1 : -1), 12);
  for (let i = 0; i < 6; i++) walk(r() * 16 | 0, r() * 16 | 0, r() < 0.5 ? 1 : -1, r() < 0.5 ? 1 : -1, 5);
  return [...px.entries()].sort((a, b) => a[1] - b[1]).map(([k]) => k);
}
const CRACK_ORDER = crackPixels();
for (let s = 0; s < 10; s++) {
  E[`crack_${s}`] = (t) => {
    const n = Math.round(((s + 1) / 10) ** 1.15 * CRACK_ORDER.length * 0.95);
    for (let i = 0; i < n; i++) {
      const k = CRACK_ORDER[i], x = k % TS, y = (k / TS) | 0;
      t.set(x, y, i % 3 === 0 ? 0x000000 : 0x1a1a1a, i % 4 === 0 ? 150 : 215);
    }
  };
}

// ---------- utility tiles ----------
E.missing = (t) => { for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) t.set(x, y, ((x >> 3) + (y >> 3)) % 2 ? 0x101010 : 0xf800f8); };
E.white = (t) => t.fill(0xffffff);

// ---------- particles (small shapes centred in the tile; tint with vertex colour) ----------
E.particle_smoke = (t) => {
  t.disc(8, 8, 5, 5, 0xb4b4b4, 150); t.disc(8, 8, 3.4, 3.4, 0xd2d2d2, 190); t.disc(7.5, 7.5, 1.6, 1.6, 0xf0f0f0, 210);
};
E.particle_flame = (t) => { t.rect(6, 6, 4, 4, 0xff8a14); t.rect(7, 5, 2, 6, 0xffb02a); t.rect(7, 7, 2, 2, 0xfff0a0); };
E.particle_bubble = (t) => {
  t.disc(8, 8, 3.4, 3.4, 0xa8c8ff, 110); t.disc(8, 8, 2.2, 2.2, 0x000000, 0);
  for (const [x, y] of [[6, 5], [5, 6], [7, 5], [10, 8], [9, 10], [8, 10], [5, 7], [10, 7]]) t.set(x, y, 0xd8ecff, 230);
  t.set(6, 6, 0xffffff);
};
E.particle_splash = (t) => { t.rect(6, 6, 4, 4, 0x4a78e8, 220); t.rect(7, 5, 2, 6, 0x6a94f4, 220); t.set(7, 6, 0xcfe0ff); };
E.particle_drip = (t) => { t.rect(7, 5, 2, 5, 0x3a66e0); t.set(7, 5, 0xa8c4ff); t.set(7, 10, 0x2848b0); t.set(8, 10, 0x2848b0); };
E.particle_heart = (t) => {
  t.stamp(4, 4, ['.XX..XX.', 'XXXXXXXX', 'XXXXXXXX', '.XXXXXX.', '..XXXX..', '...XX...'], { X: 0xe02828 });
  t.set(5, 5, 0xff8a8a); t.set(6, 5, 0xff8a8a); t.set(5, 6, 0xff6a6a); t.outline(0x4a0a0a);
};
E.particle_crit = (t) => {
  t.vline(8, 3, 10, 0xffe45a); t.hline(3, 8, 10, 0xffe45a); t.line(5, 5, 11, 11, 0xffd23a); t.line(11, 5, 5, 11, 0xffd23a);
  t.rect(7, 7, 3, 3, 0xffffff);
};
E.particle_portal = (t) => { t.rect(6, 6, 4, 4, 0xb040f0); t.rect(7, 5, 2, 6, 0xd070ff); t.rect(5, 7, 6, 2, 0xd070ff); t.set(7, 7, 0xfbe8ff); };
E.particle_spark = (t) => { t.rect(7, 7, 2, 2, 0xffffff); t.set(8, 5, 0xfff0a0); t.set(8, 10, 0xfff0a0); t.set(5, 8, 0xfff0a0); t.set(10, 8, 0xfff0a0); };
E.particle_explosion = (t) => {
  t.disc(8, 8, 6.2, 6.2, 0x6a6a6a, 190); t.disc(8, 8, 4.8, 4.8, 0xa8a8a8, 210); t.disc(7, 7, 3, 3, 0xe4e4e4, 230);
  for (const [x, y] of [[10, 5], [11, 9], [6, 11], [4, 8]]) t.set(x, y, 0xffa020);
};
E.particle_snow = (t) => { t.rect(7, 7, 2, 2, 0xffffff); t.set(8, 6, 0xdce8f4); t.set(6, 8, 0xdce8f4); t.set(9, 9, 0xdce8f4); };
E.particle_xp = (t) => { t.disc(8, 8, 3.5, 3.5, 0x8ae82a); t.disc(7.5, 7.5, 1.8, 1.8, 0xe8ff8a); t.outline(0x2a5a0a); };

// ---------- sky sprites (atlas tile versions; bigger canvases in skyCanvas) ----------
E.sun = (t) => {
  t.rect(2, 2, 12, 12, 0xffe06a); t.rect(3, 3, 10, 10, 0xfff3a0); t.rect(5, 5, 6, 6, 0xffffe0);
  t.frame(2, 2, 12, 12, 0xffc030);
};
E.moon = (t) => {
  t.rect(2, 2, 12, 12, 0xd8dce8); t.rect(3, 3, 10, 10, 0xeceff6);
  for (const [x, y, w, h] of [[4, 4, 3, 2], [9, 6, 3, 3], [5, 9, 2, 2], [10, 11, 2, 1]]) t.rect(x, y, w, h, 0xb4b9c8);
  t.frame(2, 2, 12, 12, 0xbcc2d2);
};
E.cloud = (t) => {
  t.rect(1, 6, 14, 6, 0xffffff, 235); t.rect(4, 3, 7, 3, 0xffffff, 235); t.rect(2, 11, 12, 2, 0xdfe6ee, 235);
  t.rect(10, 4, 4, 2, 0xffffff, 235);
};

/** Larger sky canvases drawn with crisp square pixels. */
export function makeSkyCanvas(name, doc = document) {
  const mk = (w, h) => { const c = doc.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
  const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
  if (name === 'sun') {
    const [c, g] = mk(32, 32);
    g.fillStyle = hex(0xffb830); g.fillRect(2, 2, 28, 28);
    g.fillStyle = hex(0xffd84a); g.fillRect(3, 3, 26, 26);
    g.fillStyle = hex(0xffeb7a); g.fillRect(5, 5, 22, 22);
    g.fillStyle = hex(0xfff6b0); g.fillRect(8, 8, 16, 16);
    g.fillStyle = hex(0xfffde8); g.fillRect(11, 11, 10, 10);
    return c;
  }
  if (name === 'moon') {
    const [c, g] = mk(32, 32);
    g.fillStyle = hex(0xb2b8cc); g.fillRect(2, 2, 28, 28);
    g.fillStyle = hex(0xdde1ee); g.fillRect(3, 3, 26, 26);
    g.fillStyle = hex(0xeef1f8); g.fillRect(4, 4, 24, 24);
    g.fillStyle = hex(0xbfc5d6);
    for (const [x, y, w, h] of [[7, 6, 6, 5], [18, 9, 7, 7], [9, 17, 5, 5], [20, 21, 5, 3], [14, 13, 3, 2]]) g.fillRect(x, y, w, h);
    g.fillStyle = hex(0xa6adc2);
    for (const [x, y, w, h] of [[7, 10, 6, 1], [18, 15, 7, 1], [9, 21, 5, 1]]) g.fillRect(x, y, w, h);
    return c;
  }
  if (name === 'cloud') {
    const [c, g] = mk(64, 32);
    const r = mulberry32(hashStr('cloud'));
    g.fillStyle = '#ffffff';
    for (const [x, y, w, h] of [[2, 14, 60, 10], [8, 8, 22, 8], [24, 4, 22, 12], [42, 9, 16, 7], [0, 18, 64, 4]]) g.fillRect(x, y, w, h);
    g.fillStyle = hex(0xdfe6ee); g.fillRect(2, 22, 60, 2);
    g.fillStyle = hex(0xeef2f8);
    for (let i = 0; i < 18; i++) g.fillRect((r() * 60) | 0, (14 + r() * 8) | 0, 2, 2);
    return c;
  }
  if (name === 'stars') {
    const [c, g] = mk(128, 128);
    const r = mulberry32(hashStr('stars'));
    for (let i = 0; i < 70; i++) {
      const b = 150 + ((r() * 105) | 0);
      g.fillStyle = `rgb(${b},${b},${Math.min(255, b + 20)})`;
      const big = r() < 0.12;
      g.fillRect((r() * 126) | 0, (r() * 126) | 0, big ? 2 : 1, big ? 2 : 1);
    }
    return c;
  }
  return null;
}
