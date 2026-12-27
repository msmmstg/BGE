// Species definitions for the ten mobs. Dimensions are in 1/16 m "pixels" (16 px = 1 block);
// +Z is forward, +X is the mob's left. Each part owns a 16x16 skin painted procedurally.
import { shade, mix } from './skins.js';

const k = '#16110f';
const W = '#ffffff';

// ---------- shared painting helpers ----------
function head8(sk, base, noise = 0.07) {
  sk.base(base, noise);
  return sk.faces;
}
function darkTop(f, rows, c) { f.rect(0, 0, f.w, rows, c); }
function patches(f, rnd, color, n, minS = 2, maxS = 4) {
  for (let i = 0; i < n; i++) {
    const w = minS + Math.floor(rnd() * (maxS - minS + 1)), h = minS + Math.floor(rnd() * (maxS - minS + 1));
    f.rect(Math.floor(rnd() * f.w) - 1, Math.floor(rnd() * f.h) - 1, w, h, color);
  }
}
function hoofs(sk, c, rows = 2) {
  for (const f of ['px', 'nx', 'pz', 'nz']) {
    const fc = sk.faces[f];
    fc.rect(0, fc.h - rows, fc.w, rows, c);
  }
  sk.faces.ny.fill(c);
}

// ---------- PIG ----------
const PIG_PINK = '#f2a7a3';
const pig = {
  size: [0.9, 0.9], scale: 1, stride: 6,
  skins: {
    head: { layout: 'std', paint(sk) {
      const f = head8(sk, PIG_PINK, 0.035);
      f.pz.art([
        '........',
        '........',
        '........',
        '.wk..kw.',
        '........',
        '........',
        '........',
        '........'], { w: W, k });
      f.pz.tint(0, 0, 8, 2, 0.94);
      f.py.fill(shade(PIG_PINK, 0.95), 0.05);
      // ears
      f.px.rect(0, 0, 2, 3, shade(PIG_PINK, 0.82)); f.nx.rect(2, 0, 2, 3, shade(PIG_PINK, 0.82));
    } },
    snout: { layout: 'std', paint(sk) {
      const c = '#df8f8f';
      sk.base(c, 0.04);
      sk.faces.pz.rect(0, 0, 8, 1, shade(c, 1.1));
      sk.faces.pz.rect(2, 3, 1, 3, '#8a4545'); sk.faces.pz.rect(5, 3, 1, 3, '#8a4545');
      sk.faces.pz.rect(0, 7, 8, 1, shade(c, 0.9));
    } },
    ear: { layout: 'std', paint(sk) { sk.base(shade(PIG_PINK, 0.85), 0.05); sk.faces.pz.rect(2, 2, 4, 4, '#d58a8a'); } },
    body: { layout: 'long', paint(sk) {
      sk.base(PIG_PINK, 0.03);
      const s = sk.faces.px;
      s.tint(0, 5, 16, 3, 0.9); s.tint(0, 0, 16, 1, 1.05);
      sk.faces.py.tint(0, 0, 8, 8, 0.97);
      sk.faces.py.speckle(shade(PIG_PINK, 0.9), 0.08);
    } },
    leg: { layout: 'std', paint(sk) { sk.base(PIG_PINK, 0.03); hoofs(sk, '#c98586', 2); } },
  },
  parts: [
    { id: 'body', pos: [0, 9, 0], size: [10, 8, 16] },
    { id: 'head', pos: [0, 10, 7.5], size: [8, 8, 8], off: [0, 0, 4] },
    { id: 'snout', parent: 'head', pos: [0, -1.5, 8.5], size: [5, 3, 1] },
    { id: 'earL', skin: 'ear', parent: 'head', pos: [3.2, 4.6, 1.5], size: [2.5, 1.5, 2.5] },
    { id: 'earR', skin: 'ear', parent: 'head', pos: [-3.2, 4.6, 1.5], size: [2.5, 1.5, 2.5] },
    ...quadLegs(5, 'leg', [4, 5, 4], 3.5, 5.2),
  ],
  anim(m, a) { quad(m, a); },
};

function quadLegs(hipY, skin, size, x, z) {
  const off = [0, -size[1] / 2, 0];
  return [
    { id: 'legFL', skin, pos: [x, hipY, z], size, off },
    { id: 'legFR', skin, pos: [-x, hipY, z], size, off },
    { id: 'legBL', skin, pos: [x, hipY, -z], size, off },
    { id: 'legBR', skin, pos: [-x, hipY, -z], size, off },
  ];
}

function look(m, extraPitch = 0, extraYaw = 0) {
  const h = m.p.head;
  if (!h) return;
  h.rotation.y = m.lookYaw + extraYaw;
  h.rotation.x = m.lookPitch + extraPitch;
}

function quad(m, a, o = {}) {
  const p = m.p, s = Math.sin(a.ph) * a.amp * (o.swing ?? 0.9), c = -s;
  p.legFL.rotation.x = s; p.legBR.rotation.x = s;
  p.legFR.rotation.x = c; p.legBL.rotation.x = c;
  look(m, Math.sin(a.t * 1.7) * 0.05 + (o.headDip ?? 0) + a.atk * (o.atkHead ?? 0));
}

// ---------- SHEEP ----------
const WOOL = '#f1f1ee';
const sheep = {
  size: [0.9, 1.3], scale: 1, stride: 6,
  skins: {
    head: { layout: 'std', paint(sk) {
      const c = '#d9c3a8';
      const f = head8(sk, c, 0.05);
      f.pz.art([
        '........',
        '........',
        '.kw..wk.',
        '........',
        '...pp...',
        '..pppp..',
        '..pppp..',
        '........'], { w: W, k, p: '#e2a79f' });
      f.pz.art(['........', 'w......w'.replace(/w/g, '.'), '........', '........', '........', '........', '........', '........'], {});
      f.pz.tint(0, 6, 8, 2, 0.93);
    } },
    wool: { layout: 'long', paint(sk) {
      sk.base(WOOL, 0.035);
      const rnd = sk.rng;
      for (const f of sk.unique) {
        for (let i = 0; i < 9; i++) {
          const x = Math.floor(rnd() * f.w), y = Math.floor(rnd() * f.h);
          const t = rnd() < 0.5 ? 0.9 : 1.04;
          f.tint(x, y, 2, 2, t);
        }
      }
      sk.faces.ny.fill('#d6d6d0', 0.04);
    } },
    cap: { layout: 'std', paint(sk) { sk.base(WOOL, 0.04); sk.faces.pz.tint(0, 4, 8, 4, 0.95); } },
    leg: { layout: 'std', paint(sk) {
      const c = '#c4a98a';
      sk.base(c, 0.05);
      hoofs(sk, '#6b5646', 2);
    } },
    legWool: { layout: 'std', paint(sk) { sk.base(WOOL, 0.04); for (const f of ['px', 'nx', 'pz', 'nz']) sk.faces[f].tint(0, 5, 8, 3, 0.92); } },
  },
  parts: [
    { id: 'body', skin: 'wool', pos: [0, 15.5, 0], size: [10, 9, 15] },
    { id: 'head', pos: [0, 17, 7.5], size: [6, 6, 7], off: [0, 0, 3] },
    { id: 'cap', parent: 'head', pos: [0, 2.5, 0.5], size: [7.2, 3.2, 5.5] },
    ...quadLegs(11, 'leg', [3, 11, 3], 3, 5),
    ...['FL', 'FR', 'BL', 'BR'].map((n) => ({ id: `wool${n}`, skin: 'legWool', parent: `leg${n}`, pos: [0, 0, 0], size: [4.2, 5, 4.2], off: [0, -2.5, 0] })),
  ],
  anim(m, a) { quad(m, a, { headDip: 0.04 }); },
};

// ---------- COW ----------
const cow = {
  size: [0.9, 1.4], scale: 1, stride: 5.2,
  skins: {
    head: { layout: 'std', paint(sk) {
      const dark = '#4a3b33';
      const f = head8(sk, dark, 0.07);
      f.pz.art([
        '........',
        '........',
        '.wk..kw.',
        '........',
        '........',
        '.pppppp.',
        '.pkppkp.',
        '.pppppp.'], { w: W, k, p: '#e8c8bc' });
      f.py.fill(dark, 0.07);
    } },
    muzzle: { layout: 'std', paint(sk) { sk.base('#e9c9bd', 0.04); sk.faces.pz.rect(1, 3, 2, 3, '#8d5f5a'); sk.faces.pz.rect(5, 3, 2, 3, '#8d5f5a'); } },
    horn: { layout: 'std', paint(sk) { sk.base('#ece4c8', 0.05); sk.faces.py.fill('#cfc7a8'); } },
    body: { layout: 'long', paint(sk) {
      const white = '#f2efea', dark = '#2c2624';
      sk.base(white, 0.025);
      const rnd = sk.rng;
      patches(sk.faces.px, rnd, dark, 4, 3, 6);
      patches(sk.faces.px, rnd, dark, 2, 2, 3);
      patches(sk.faces.py, rnd, dark, 3, 2, 4);
      sk.faces.ny.fill('#d9d3cc', 0.03);
      sk.faces.pz.fill(dark); sk.faces.ny.rect(0, 0, 4, 8, '#e0dad2');
    } },
    udder: { layout: 'std', paint(sk) { sk.base('#e8a7ae', 0.04); } },
    leg: { layout: 'std', paint(sk) {
      sk.base('#f2efea', 0.03);
      const rnd = sk.rng;
      for (const f of ['px', 'nx', 'pz', 'nz']) { if (rnd() < 0.6) sk.faces[f].rect(0, 0, sk.faces[f].w, 3, '#2c2624'); }
      hoofs(sk, '#4b4540', 2);
    } },
  },
  parts: [
    { id: 'body', pos: [0, 15, 0], size: [11, 10, 18] },
    { id: 'udder', pos: [0, 9.3, -5], size: [4, 1.6, 5] },
    { id: 'head', pos: [0, 18.5, 9], size: [8, 8, 6], off: [0, 0, 2] },
    { id: 'muzzle', parent: 'head', pos: [0, -2, 5.4], size: [6, 3.5, 1.2] },
    { id: 'hornL', skin: 'horn', parent: 'head', pos: [4.6, 4.5, 0.5], size: [1.2, 2.6, 1.2] },
    { id: 'hornR', skin: 'horn', parent: 'head', pos: [-4.6, 4.5, 0.5], size: [1.2, 2.6, 1.2] },
    ...quadLegs(10, 'leg', [4, 10, 4], 3.7, 6.5),
  ],
  anim(m, a) { quad(m, a, { swing: 0.8 }); },
};

// ---------- CHICKEN ----------
const chicken = {
  size: [0.4, 0.7], scale: 1, stride: 9,
  skins: {
    head: { layout: 'std', paint(sk) {
      const f = head8(sk, '#f6f4ee', 0.03);
      f.pz.art([
        '........',
        '........',
        '.k....k.',
        '........',
        '........',
        '........',
        '........',
        '........'], { k });
      f.px.art(['........', '..k.....', '........', '........', '........', '........', '........', '........'], { k });
      f.nx.art(['........', '.....k..', '........', '........', '........', '........', '........', '........'], { k });
    } },
    beak: { layout: 'std', paint(sk) { sk.base('#e7a622', 0.05); sk.faces.ny.fill('#c98a18'); } },
    wattle: { layout: 'std', paint(sk) { sk.base('#cc2b2b', 0.06); } },
    body: { layout: 'long', paint(sk) {
      sk.base('#f4f2ec', 0.035);
      sk.faces.px.tint(0, 4, 16, 4, 0.94);
      sk.faces.px.speckle('#dcd8cf', 0.12);
      sk.faces.py.speckle('#dcd8cf', 0.12);
    } },
    wing: { layout: 'tall', paint(sk) {
      sk.base('#e8e5dc', 0.04);
      for (const f of ['px', 'nx', 'pz', 'nz']) sk.faces[f].tint(0, 8, sk.faces[f].w, 4, 0.9);
      sk.faces.px.rect(0, 9, 3, 1, '#cfcac0'); sk.faces.nx.rect(0, 9, 3, 1, '#cfcac0');
    } },
    tail: { layout: 'std', paint(sk) { sk.base('#ece8df', 0.04); sk.faces.pz.tint(0, 4, 8, 4, 0.88); } },
    leg: { layout: 'tall', paint(sk) { sk.base('#dc9d1e', 0.05); sk.faces.ny.fill('#b57d12'); } },
  },
  parts: [
    { id: 'body', pos: [0, 6.5, -0.5], size: [5, 5, 8], rot: [-0.12, 0, 0] },
    { id: 'head', pos: [0, 8.5, 3.5], size: [3, 5, 3], off: [0, 2, 0] },
    { id: 'beak', parent: 'head', pos: [0, 2.4, 2.4], size: [2, 1, 2] },
    { id: 'wattle', parent: 'head', pos: [0, 0.6, 1.8], size: [1, 2, 1] },
    { id: 'comb', skin: 'wattle', parent: 'head', pos: [0, 5.1, 0.1], size: [1, 1.4, 2.4] },
    { id: 'wingL', skin: 'wing', pos: [3, 8.5, -0.5], size: [1, 4, 5], off: [0.5, -1.7, 0] },
    { id: 'wingR', skin: 'wing', pos: [-3, 8.5, -0.5], size: [1, 4, 5], off: [-0.5, -1.7, 0] },
    { id: 'tail', pos: [0, 7, -4], size: [3, 4, 1], off: [0, 1.5, 0], rot: [-0.45, 0, 0] },
    { id: 'legL', skin: 'leg', pos: [1.5, 3.5, 0], size: [1.5, 3.5, 1.5], off: [0, -1.75, 0] },
    { id: 'legR', skin: 'leg', pos: [-1.5, 3.5, 0], size: [1.5, 3.5, 1.5], off: [0, -1.75, 0] },
    { id: 'footL', skin: 'beak', parent: 'legL', pos: [0, -3.2, 0.8], size: [2.6, 0.7, 3] },
    { id: 'footR', skin: 'beak', parent: 'legR', pos: [0, -3.2, 0.8], size: [2.6, 0.7, 3] },
  ],
  anim(m, a) {
    const p = m.p, s = Math.sin(a.ph) * a.amp * 1.1;
    p.legL.rotation.x = s; p.legR.rotation.x = -s;
    const run = Math.min(1, Math.max(0, a.amp - 0.25) * 2);
    const flap = Math.sin(a.t * 28) * 0.55 * run + Math.sin(a.t * 2.3) * 0.03;
    p.wingL.rotation.z = -0.1 - flap - run * 0.5;
    p.wingR.rotation.z = 0.1 + flap + run * 0.5;
    look(m, Math.sin(a.t * 1.9) * 0.08);
    p.head.position.z = 3.5 / 16 + Math.sin(a.ph * 2) * 0.035 * a.amp;
    p.tail.rotation.x = -0.45 + Math.sin(a.t * 2.4) * 0.05;
  },
};

// ---------- WOLF ----------
const WOLF = '#cfcac2';
const wolf = {
  size: [0.6, 0.85], scale: 1.05, stride: 4.4, lunge: 0.12,
  skins: {
    head: { layout: 'std', paint(sk) {
      const f = head8(sk, WOLF, 0.05);
      f.pz.art([
        '........',
        '........',
        '.ka..ak.',
        '........',
        '........',
        '........',
        '........',
        '........'], { k, a: '#c78a2c' });
      f.pz.tint(0, 0, 8, 2, 0.88);
      f.py.fill(shade(WOLF, 0.88), 0.05);
    } },
    snout: { layout: 'std', paint(sk) {
      sk.base('#d9d4cc', 0.04);
      sk.faces.pz.art([
        '........',
        '..kkkk..',
        '..kkkk..',
        '........',
        '........',
        '........',
        '........',
        '........'], { k });
      sk.faces.ny.fill('#2b2623');
    } },
    ear: { layout: 'std', paint(sk) { sk.base(shade(WOLF, 0.78), 0.04); sk.faces.pz.rect(2, 2, 4, 5, '#8a6f69'); } },
    body: { layout: 'long', paint(sk) {
      sk.base(WOLF, 0.05);
      sk.faces.px.tint(0, 0, 16, 3, 0.8);
      sk.faces.px.tint(0, 6, 16, 2, 1.04);
      sk.faces.py.fill(shade(WOLF, 0.78), 0.06);
    } },
    leg: { layout: 'std', paint(sk) { sk.base(shade(WOLF, 0.95), 0.05); hoofs(sk, shade(WOLF, 0.8), 2); } },
    tail: { layout: 'std', paint(sk) {
      sk.base(shade(WOLF, 0.9), 0.05);
      for (const f of ['px', 'nx', 'pz', 'nz']) sk.faces[f].rect(0, sk.faces[f].h - 2, sk.faces[f].w, 2, '#6f6a64');
    } },
  },
  parts: [
    { id: 'body', pos: [0, 9, 0], size: [6, 6, 10] },
    { id: 'head', pos: [0, 11, 6], size: [6, 6, 5], off: [0, 0.5, 2.2] },
    { id: 'snout', parent: 'head', pos: [0, -0.8, 6.3], size: [3, 2.8, 3.2] },
    { id: 'earL', skin: 'ear', parent: 'head', pos: [2, 4.4, 0.8], size: [2, 2.4, 1] },
    { id: 'earR', skin: 'ear', parent: 'head', pos: [-2, 4.4, 0.8], size: [2, 2.4, 1] },
    ...quadLegs(6, 'leg', [2.6, 6, 2.6], 2.2, 3.7),
    { id: 'tail', pos: [0, 11, -4.8], size: [2.2, 7, 2.2], off: [0, -3.2, 0], rot: [0.7, 0, 0] },
  ],
  anim(m, a) {
    quad(m, a, { swing: 1.0, atkHead: 0.35 });
    const t = m.p.tail;
    t.rotation.x = 0.7 + a.env * 0.55 + a.amp * 0.25;
    t.rotation.y = Math.sin(a.t * (3 + a.amp * 5)) * (0.2 + a.amp * 0.2);
    m.p.head.position.z = 6 / 16 + a.atk * 0.06;
  },
};

// ---------- ZOMBIE / SKELETON shared biped ----------
function biped(m, a, o = {}) {
  const p = m.p, s = Math.sin(a.ph) * a.amp * (o.swing ?? 0.95);
  p.legL.rotation.x = s; p.legR.rotation.x = -s;
  const idle = Math.sin(a.t * 1.3) * 0.04;
  look(m, 0.03 + idle + a.atk * 0.18);
}

const ZOM_SKIN = '#5e9e4a', ZOM_SHIRT = '#2a9a9d', ZOM_PANTS = '#3a3f9a';
const zombie = {
  size: [0.6, 1.8], scale: 0.92, stride: 4.8, lunge: 0.1,
  skins: {
    head: { layout: 'std', paint(sk) {
      const f = head8(sk, ZOM_SKIN, 0.08);
      f.pz.art([
        '........',
        '........',
        '.kk..kk.',
        '.dk..kd.',
        '..d..d..',
        '...dd...',
        '..kkkk..',
        '..d..d..'], { k, d: shade(ZOM_SKIN, 0.72) });
      f.pz.tint(0, 0, 8, 1, 0.8);
      for (const q of ['px', 'nx', 'nz']) sk.faces[q].tint(0, 0, sk.faces[q].w, 2, 0.8);
      f.py.fill(shade(ZOM_SKIN, 0.78), 0.1);
    } },
    body: { layout: 'std', paint(sk) {
      sk.base(ZOM_SHIRT, 0.07);
      sk.faces.pz.tint(0, 6, 8, 2, 0.88);
      sk.faces.pz.speckle(shade(ZOM_SHIRT, 0.7), 0.1);
    } },
    arm: { layout: 'std', paint(sk) {
      sk.base(ZOM_SHIRT, 0.07);
      for (const f of ['px', 'nx', 'pz', 'nz']) sk.faces[f].rect(0, sk.faces[f].h - 3, sk.faces[f].w, 3, ZOM_SKIN);
      sk.faces.ny.fill(ZOM_SKIN, 0.08);
    } },
    leg: { layout: 'std', paint(sk) {
      sk.base(ZOM_PANTS, 0.07);
      for (const f of ['px', 'nx', 'pz', 'nz']) sk.faces[f].rect(0, sk.faces[f].h - 1, sk.faces[f].w, 1, '#262a63');
    } },
  },
  parts: [
    { id: 'legL', skin: 'leg', pos: [2, 12, 0], size: [4, 12, 4], off: [0, -6, 0] },
    { id: 'legR', skin: 'leg', pos: [-2, 12, 0], size: [4, 12, 4], off: [0, -6, 0] },
    { id: 'body', pos: [0, 18, 0], size: [8, 12, 4] },
    { id: 'armL', skin: 'arm', pos: [6, 22.5, 0], size: [4, 12, 4], off: [0, -4.5, 0] },
    { id: 'armR', skin: 'arm', pos: [-6, 22.5, 0], size: [4, 12, 4], off: [0, -4.5, 0] },
    { id: 'head', pos: [0, 24, 0], size: [8, 8, 8], off: [0, 4, 0] },
  ],
  anim(m, a) {
    const p = m.p;
    biped(m, a);
    const sway = Math.sin(a.t * 1.6) * 0.06, sw = Math.sin(a.ph) * a.amp * 0.12;
    const atk = Math.sin(a.atkT * 14) * 0.5 * a.atk;
    p.armL.rotation.x = -1.5 + sway + sw + atk;
    p.armR.rotation.x = -1.5 - sway - sw - atk;
    p.armL.rotation.z = -0.06; p.armR.rotation.z = 0.06;
  },
};

const BONE = '#d4d4cb';
const skeleton = {
  size: [0.6, 1.8], scale: 0.92, stride: 5,
  skins: {
    head: { layout: 'std', paint(sk) {
      const f = head8(sk, BONE, 0.05);
      f.pz.art([
        '........',
        '........',
        '.kk..kk.',
        '.kk..kk.',
        '...kk...',
        '........',
        '.k.kk.k.',
        '..k..k..'], { k: '#2b2b2b' });
      f.pz.tint(0, 0, 8, 1, 0.85);
      f.py.fill(shade(BONE, 0.9), 0.05);
    } },
    body: { layout: 'std', paint(sk) {
      sk.base(BONE, 0.04);
      const rib = '#6f6f68';
      for (const f of [sk.faces.pz, sk.faces.nz]) {
        f.rect(1, 1, 6, 1, rib); f.rect(1, 3, 6, 1, rib); f.rect(1, 5, 6, 1, rib);
        f.rect(3, 0, 2, 8, '#a5a59d'); f.rect(3, 6, 2, 2, '#8d8d86');
      }
      sk.faces.px.rect(0, 1, 4, 1, rib); sk.faces.nx.rect(0, 1, 4, 1, rib);
      sk.faces.px.rect(0, 3, 4, 1, rib); sk.faces.nx.rect(0, 3, 4, 1, rib);
      sk.faces.px.rect(0, 5, 4, 1, rib); sk.faces.nx.rect(0, 5, 4, 1, rib);
    } },
    limb: { layout: 'tall', paint(sk) {
      sk.base(BONE, 0.05);
      for (const f of ['px', 'nx', 'pz', 'nz']) {
        const fc = sk.faces[f];
        fc.rect(0, 5, fc.w, 1, '#9a9a92');
        fc.rect(0, 0, fc.w, 1, '#b4b4ab');
        fc.rect(0, fc.h - 1, fc.w, 1, '#a0a098');
      }
    } },
    bow: { layout: 'std', paint(sk) { sk.base('#7a5230', 0.1); sk.faces.pz.tint(0, 0, 8, 3, 1.15); } },
    string: { layout: 'std', paint(sk) { sk.base('#e8e6e0', 0.03); } },
  },
  parts: [
    { id: 'legL', skin: 'limb', pos: [2, 12, 0], size: [2, 12, 2], off: [0, -6, 0] },
    { id: 'legR', skin: 'limb', pos: [-2, 12, 0], size: [2, 12, 2], off: [0, -6, 0] },
    { id: 'body', pos: [0, 18, 0], size: [8, 12, 4] },
    { id: 'armL', skin: 'limb', pos: [5, 23, 0], size: [2, 12, 2], off: [0, -5, 0] },
    { id: 'armR', skin: 'limb', pos: [-5, 23, 0], size: [2, 12, 2], off: [0, -5, 0] },
    { id: 'head', pos: [0, 24, 0], size: [8, 8, 8], off: [0, 4, 0] },
    // bow held in the right hand: limbs run along arm-local Z (vertical once the arm points forward)
    { id: 'bowGrip', skin: 'bow', parent: 'armR', pos: [0, -9.5, 0], size: [2, 2, 4] },
    { id: 'bowTop', skin: 'bow', parent: 'bowGrip', pos: [0, 0.3, 4.2], size: [1.6, 1.6, 6], rot: [0.5, 0, 0] },
    { id: 'bowBot', skin: 'bow', parent: 'bowGrip', pos: [0, 0.3, -4.2], size: [1.6, 1.6, 6], rot: [-0.5, 0, 0] },
    { id: 'bowStr', skin: 'string', parent: 'bowGrip', pos: [0, 2.2, 0], size: [0.4, 0.4, 12.5] },
  ],
  anim(m, a) {
    const p = m.p;
    biped(m, a);
    const draw = Math.max(a.aim, a.atk * 0.6);
    const sw = Math.sin(a.ph) * a.amp * 0.18;
    p.armR.rotation.x = -1.35 - draw * 0.25 + sw;
    p.armR.rotation.y = 0.12;
    p.armL.rotation.x = -1.15 - draw * 0.4 - sw;
    p.armL.rotation.y = -0.45;
    p.bowStr.position.y = (2.2 + draw * 2.4) / 16;
    p.bowStr.scale.z = 1 - draw * 0.08;
    p.armL.rotation.z = -0.05;
  },
};

// ---------- CREEPER ----------
const CREEP = '#59a845';
function creeperSkin(sk) {
  sk.base(CREEP, 0.1);
  const rnd = sk.rng;
  for (const f of sk.unique) {
    for (let i = 0; i < 7; i++) f.tint(Math.floor(rnd() * f.w), Math.floor(rnd() * f.h), 1 + Math.floor(rnd() * 2), 1 + Math.floor(rnd() * 2), rnd() < 0.5 ? 0.75 : 1.15);
  }
}
const creeper = {
  size: [0.6, 1.7], scale: 1.0, stride: 5.5,
  skins: {
    head: { layout: 'std', paint(sk) {
      creeperSkin(sk);
      sk.faces.pz.art([
        '........',
        '........',
        '.kk..kk.',
        '.kk..kk.',
        '...kk...',
        '..kkkk..',
        '..kkkk..',
        '..k..k..'], { k: '#101a0e' });
    } },
    body: { layout: 'std', paint(sk) { creeperSkin(sk); sk.faces.pz.tint(0, 5, 8, 3, 0.9); } },
    leg: { layout: 'std', paint(sk) { creeperSkin(sk); hoofs(sk, '#3e7a30', 1); } },
  },
  parts: [
    { id: 'body', pos: [0, 12, 0], size: [8, 12, 4] },
    { id: 'head', pos: [0, 18, 0], size: [8, 8, 8], off: [0, 4, 0] },
    ...quadLegs(6, 'leg', [4, 6, 4], 2, 4),
  ],
  anim(m, a) {
    quad(m, a, { swing: 0.85 });
    m.p.head.rotation.x -= 0.0;
  },
};

// ---------- SPIDER ----------
const SPIDER = '#4b3d36';
const SPIDER_PAIRS = [0, 1, 2, 3];
const spider = {
  size: [1.4, 0.9], scale: 1, stride: 8, lunge: 0.12, flip: true,
  skins: {
    head: { layout: 'std', paint(sk) {
      const f = head8(sk, '#54453d', 0.08);
      f.pz.art([
        '........',
        '........',
        '........',
        '........',
        '.k....k.',
        '.kk..kk.',
        '..kkkk..',
        '..k..k..'], { k: '#241d1a' });
    } },
    abdomen: { layout: 'std', paint(sk) {
      sk.base(SPIDER, 0.1);
      const rnd = sk.rng;
      sk.faces.py.art([
        '..rr..rr',
        '.rggrrgg',
        '..rrgrr.',
        '.rggrrgg'], { r: '#6e2b24', g: '#5d4c43' });
      for (const f of sk.unique) for (let i = 0; i < 6; i++) f.set(Math.floor(rnd() * f.w), Math.floor(rnd() * f.h), '#65524a');
    } },
    thorax: { layout: 'std', paint(sk) { sk.base('#4a3d36', 0.1); for (const f of sk.unique) f.speckle('#352a25', 0.06); } },
    leg: { layout: 'tall', paint(sk) {
      sk.base('#392e29', 0.1);
      for (const f of ['px', 'nx', 'pz', 'nz']) { const fc = sk.faces[f]; fc.rect(0, 0, fc.w, 2, '#5a4a40'); fc.rect(0, 7, fc.w, 1, '#4d3e35'); }
    } },
    eyes: { layout: 'std', glow: true, paint(sk) {
      sk.faces.pz.art([
        '........',
        '........',
        'e.e..e.e',
        '.ee..ee.',
        '........',
        '........',
        '........',
        '........'], { e: '#ff3b3b' });
    } },
  },
  parts: [
    { id: 'thorax', pos: [0, 7, 0], size: [7, 6, 7] },
    { id: 'abdomen', pos: [0, 7, -9], size: [10, 8, 12] },
    { id: 'head', pos: [0, 7, 7.5], size: [8, 7, 7] },
    { id: 'eyes', parent: 'head', pos: [0, 0, 0.1], size: [8.1, 7.1, 7.1] },
    ...SPIDER_PAIRS.flatMap((i) => [1, -1].flatMap((s) => {
      const n = `${s > 0 ? 'L' : 'R'}${i}`;
      return [
        { id: `leg${n}`, skin: 'leg', pos: [s * 2.5, 7, 2.6 - i * 1.7], size: [5.5, 2.2, 2.2], off: [s * 2.75, 0, 0], rot: [0, 0, s * 0.4] },
        { id: `knee${n}`, skin: 'leg', parent: `leg${n}`, pos: [s * 5.2, 0, 0], size: [10, 2, 2], off: [s * 4.8, 0, 0], rot: [0, 0, -s * 1.5] },
      ];
    })),
  ],
  anim(m, a) {
    const p = m.p;
    for (const i of SPIDER_PAIRS) {
      const yaw = [0.75, 0.3, -0.25, -0.7][i];
      for (const s of [1, -1]) {
        const n = `${s > 0 ? 'L' : 'R'}${i}`;
        const leg = p[`leg${n}`], knee = p[`knee${n}`];
        const ph = a.ph + (i % 2 ? Math.PI : 0) + (s > 0 ? 0 : Math.PI);
        const lift = Math.max(0, Math.cos(ph)) * a.amp * 0.6 + a.atk * 0.45 * (i === 0 ? 1 : 0);
        leg.rotation.set(0, -s * (yaw + Math.sin(ph) * a.amp * 0.35), s * (0.4 + lift * 0.5));
        knee.rotation.z = -s * (1.5 + lift * 0.4);
      }
    }
    look(m, Math.sin(a.t * 2.1) * 0.03 + a.atk * 0.3);
    p.abdomen.rotation.x = Math.sin(a.t * 2.2) * 0.02 - a.atk * 0.1;
  },
};

// ---------- ENDERMAN ----------
const enderman = {
  size: [0.6, 2.9], scale: 0.97, stride: 3.2, lunge: 0.12,
  skins: {
    head: { layout: 'std', paint(sk) {
      sk.base('#15111c', 0.1);
      sk.faces.ny.fill('#0c0912');
    } },
    eyes: { layout: 'std', glow: true, paint(sk) {
      sk.faces.pz.art([
        '........',
        '........',
        '........',
        '........',
        'ee....ee',
        'wp....pw',
        '........',
        '........'], { e: '#c34cff', p: '#e69bff', w: '#ffffff' });
    } },
    body: { layout: 'std', paint(sk) { sk.base('#171320', 0.1); } },
    limb: { layout: 'tall', paint(sk) { sk.base('#120f1a', 0.1); sk.faces.ny.fill('#0a0810'); } },
  },
  parts: [
    { id: 'legL', skin: 'limb', pos: [2, 28, 0], size: [2, 28, 2], off: [0, -14, 0] },
    { id: 'legR', skin: 'limb', pos: [-2, 28, 0], size: [2, 28, 2], off: [0, -14, 0] },
    { id: 'body', pos: [0, 34, 0], size: [8, 12, 4] },
    { id: 'armL', skin: 'limb', pos: [5.5, 39, 0], size: [2, 30, 2], off: [0, -13, 0] },
    { id: 'armR', skin: 'limb', pos: [-5.5, 39, 0], size: [2, 30, 2], off: [0, -13, 0] },
    { id: 'head', pos: [0, 40, 0], size: [8, 8, 8], off: [0, 4, 0] },
    { id: 'eyes', parent: 'head', pos: [0, 4, 0], size: [8.1, 8.1, 8.1] },
  ],
  anim(m, a) {
    const p = m.p, s = Math.sin(a.ph) * a.amp * 0.85;
    p.legL.rotation.x = s; p.legR.rotation.x = -s;
    const raise = a.atk > 0 || a.aim > 0 ? 1 : 0;
    const sw = Math.sin(a.ph) * a.amp * 0.7;
    p.armL.rotation.x = (1 - raise) * (-sw) + raise * (-0.9 + Math.sin(a.atkT * 9) * 0.4);
    p.armR.rotation.x = (1 - raise) * sw + raise * (-0.9 - Math.sin(a.atkT * 9) * 0.4);
    p.armL.rotation.z = -0.07 - raise * 0.2; p.armR.rotation.z = 0.07 + raise * 0.2;
    const shake = a.atk > 0 ? 1 : 0;
    look(m, Math.sin(a.t * 1.1) * 0.03 - shake * 0.25, Math.sin(a.t * 70) * 0.08 * shake);
    m.p.head.position.x = Math.sin(a.t * 90) * 0.02 * shake;
  },
};

export const SPECIES = { pig, sheep, cow, chicken, wolf, zombie, skeleton, creeper, spider, enderman };
export { shade, mix };
