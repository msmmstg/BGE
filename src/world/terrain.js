// Pure terrain shape + biome map (usable on workers, main thread and Node).
import { makeNoise, hash3 } from './noise.js';
import { SEA_LEVEL as SEA } from './constants.js';
import { BIOME as B } from './biomes.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth01 = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const CURVE = [[-1, -22], [-0.55, -10], [-0.3, -4], [-0.14, -0.8], [0.0, 1.4], [0.15, 3.4], [0.5, 8], [1, 15]];
function curve(c) {
  for (let i = 1; i < CURVE.length; i++) {
    if (c <= CURVE[i][0]) {
      const a = CURVE[i - 1], b = CURVE[i];
      return a[1] + (b[1] - a[1]) * (c - a[0]) / (b[0] - a[0]);
    }
  }
  return CURVE[CURVE.length - 1][1];
}

const cache = new Map();
export function getTerrain(seed) {
  let t = cache.get(seed);
  if (!t) { t = new Terrain(seed); cache.set(seed, t); if (cache.size > 4) cache.delete(cache.keys().next().value); }
  return t;
}

export class Terrain {
  constructor(seed) {
    this.seed = seed | 0;
    const s = this.seed;
    this.nC = makeNoise(s + 11);
    this.nE = makeNoise(s + 23);
    this.nP = makeNoise(s + 37);
    this.nD = makeNoise(s + 41);
    this.nR = makeNoise(s + 53);
    this.nT = makeNoise(s + 67);
    this.nH = makeNoise(s + 79);
    this.nM = makeNoise(s + 97);
    this.nS = makeNoise(s + 101); // surface patches
    this.nCave = makeNoise(s + 131);
    this.nCave2 = makeNoise(s + 137);
    this.nCave3 = makeNoise(s + 149);
    this.nMisc = makeNoise(s + 151);
    // outputs of column()
    this.h = 0; this.biome = 0; this.temp = 0; this.hum = 0; this.mountain = 0; this.river = 0; this.cont = 0;
  }

  column(x, z) {
    const cn = clamp(this.nC.fbm2(x * 0.0022, z * 0.0022, 4) * 1.8 + 0.14, -1, 1);
    const e = clamp(this.nE.fbm2(x * 0.004, z * 0.004, 3) * 1.8, -1, 1);
    const pv = clamp(this.nP.fbm2(x * 0.0055, z * 0.0055, 3) * 1.8, -1, 1);
    const T = clamp(this.nT.fbm2(x * 0.0017, z * 0.0017, 3) * 2.0, -1, 1);
    const Hm = clamp(this.nH.fbm2(x * 0.0017, z * 0.0017, 3) * 2.0, -1, 1);
    const det = this.nD.fbm2(x * 0.018, z * 0.018, 3);
    const lf = smooth01((cn + 0.3) / 0.4);
    const amp = 2 + 12 * (1 - e) * 0.5;
    let hf = SEA + curve(cn) + det * amp * lf * 1.4;
    const mountain = smooth01((pv - 0.2) / 0.85) * smooth01((cn + 0.05) / 0.4);
    if (mountain > 0) {
      const ridge = 1 - Math.abs(this.nD.fbm2(x * 0.008 + 77, z * 0.008 - 33, 2)) * 1.3;
      hf += mountain * (18 + 38 * clamp(ridge, 0, 1));
    }
    // rivers
    const rv = Math.abs(this.nR.fbm2(x * 0.004, z * 0.004, 3));
    let river = 1 - smooth01(rv / 0.05);
    river *= smooth01((cn + 0.12) / 0.2) * (1 - smooth01(mountain * 1.6));
    if (river > 0) hf += (SEA - 3 - hf) * river;
    // swamps flatten near sea level
    const swampy = Hm > 0.45 && T > -0.1 && T < 0.5 && cn > -0.1 && cn < 0.25 && mountain < 0.1;
    if (swampy) hf = SEA - 1 + (det + 0.6) * 1.8;
    const mush = this.nM.fbm2(x * 0.003, z * 0.003, 2);
    if (hf > 118) hf = 118 + (hf - 118) * 0.2;
    const h = Math.max(2, Math.floor(hf));

    let biome;
    if (river > 0.5 && h <= SEA + 1) biome = B.river;
    else if (mush > 0.58 && cn > -0.15 && mountain < 0.2 && h >= SEA - 1) biome = B.mushroom_fields;
    else if (swampy) biome = B.swamp;
    else if (h < SEA - 1) biome = h < SEA - 13 ? B.deep_ocean : B.ocean;
    else if (h <= SEA + 1 && cn < 0.06 && mountain < 0.3) biome = B.beach;
    else if (mountain > 0.45 && h > SEA + 26) biome = B.mountains;
    else if (T < -0.55) biome = B.snowy_tundra;
    else if (T < -0.2) biome = B.taiga;
    else if (T < 0.3) {
      if (Hm < -0.1) biome = B.plains;
      else if (Hm < 0.25) biome = B.forest;
      else biome = B.birch_forest;
    } else if (T < 0.5) {
      if (Hm < 0.0) biome = B.savanna;
      else if (Hm < 0.3) biome = B.plains;
      else biome = B.jungle;
    } else if (Hm < 0.05) biome = B.desert;
    else if (Hm < 0.4) biome = this.nM.n2(x * 0.01 + 5, z * 0.01) > -0.1 ? B.badlands : B.desert;
    else biome = B.jungle;

    this.h = h; this.biome = biome; this.temp = T; this.hum = Hm; this.mountain = mountain; this.river = river; this.cont = cn;
    return h;
  }

  _flat(x, z, h) {
    for (let a = 0; a < 8; a++) {
      const px = x + Math.round(Math.cos(a * 0.785) * 14), pz = z + Math.round(Math.sin(a * 0.785) * 14);
      const hh = this.column(px, pz);
      if (Math.abs(hh - h) > 5 || hh < SEA) return false;
    }
    return true;
  }

  // First dry, flat-ish land column near the origin.
  findSpawn() {
    for (let r = 0; r < 1500; r += 8) {
      const steps = Math.max(1, r / 4 | 0);
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r);
        const h = this.column(x, z);
        const b = this.biome;
        if (h >= SEA + 1 && h <= SEA + 22 && b !== B.ocean && b !== B.deep_ocean && b !== B.river && b !== B.beach && b !== B.mountains && b !== B.swamp && b !== B.desert && b !== B.badlands && this._flat(x, z, h)) return { x, z, h };
      }
    }
    return { x: 0, z: 0, h: SEA + 1 };
  }
}
export { hash3 };
