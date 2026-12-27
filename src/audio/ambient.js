// Environmental ambience: continuous loops (wind, water, cave drone, rain) and random one-shots.
import { BLOCK } from '../data/blocks.js';

const BIRD_BIOMES = new Set(['plains', 'forest', 'birch_forest', 'jungle', 'savanna', 'taiga', 'swamp', 'mountains', 'beach']);
const OWL_BIOMES = new Set(['forest', 'birch_forest', 'taiga', 'jungle', 'swamp']);
const QUIET_NIGHT = new Set(['ocean', 'snowy_tundra', 'mountains']);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const SCAN_R = 6;

export class Ambient {
  constructor(audio) {
    this.audio = audio;
    this.game = audio.game;
    this.built = false;
    this.nodes = {};
    this.scanTimer = 0;
    this.timers = { bird: 3, cricket: 1, owl: 20, drip: 4, rumble: 60, fire: 0.5, lava: 1, lap: 6 };
    this.state = {
      skyOpen: true, underground: false, altitude: 0, water: 0, headUnderwater: false,
      fire: null, lava: null, biome: null, rain: 0,
    };
    this.fireSpot = { x: 0, y: 0, z: 0 };
    this.lavaSpot = { x: 0, y: 0, z: 0 };
  }

  build() {
    const a = this.audio, ctx = a.ctx, sy = a.synth;
    if (this.built || !ctx) return;
    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(a.bus.environment);
    this.bus = bus;
    const loop = (type, filters, gain = 0) => {
      const src = sy.noiseSource(type);
      let node = src;
      const fs = [];
      for (const f of filters) {
        const b = ctx.createBiquadFilter();
        b.type = f[0];
        b.frequency.value = f[1];
        b.Q.value = f[2] ?? 0.7;
        node.connect(b);
        node = b;
        fs.push(b);
      }
      const g = ctx.createGain();
      g.gain.value = gain;
      node.connect(g);
      g.connect(bus);
      src.start(0, Math.random() * 2);
      return { src, g, filters: fs };
    };
    const lfo = (freq, depth, param) => {
      const o = ctx.createOscillator();
      const lg = ctx.createGain();
      o.frequency.value = freq;
      lg.gain.value = depth;
      o.connect(lg).connect(param);
      o.start();
    };
    const n = this.nodes;
    n.wind = loop('pink', [['bandpass', 420, 0.6], ['lowpass', 1800, 0.7]]);
    lfo(0.11, 160, n.wind.filters[0].frequency);
    lfo(0.07, 0.04, n.wind.g.gain);
    n.water = loop('pink', [['lowpass', 900, 0.7], ['highpass', 120, 0.7]]);
    lfo(0.22, 0.05, n.water.g.gain);
    n.rain = loop('white', [['highpass', 1200, 0.7], ['lowpass', 8000, 0.7]]);
    n.cave = loop('brown', [['lowpass', 140, 0.7]]);
    lfo(0.05, 0.03, n.cave.g.gain);
    const drone = (f) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0;
      o.connect(g).connect(bus);
      o.start();
      lfo(rand(0.03, 0.08), 0.02, g.gain);
      return g;
    };
    n.drone1 = drone(54.5);
    n.drone2 = drone(82.3);
    this.built = true;
  }

  setGain(node, v, tc = 0.8) {
    const ctx = this.audio.ctx;
    node.gain.setTargetAtTime(v, ctx.currentTime, tc);
  }

  scan() {
    const g = this.game, w = g.world, st = this.state;
    const cam = g.camera;
    const px = Math.floor(cam.position.x), py = Math.floor(cam.position.y), pz = Math.floor(cam.position.z);
    st.altitude = py;
    st.biome = w?.getBiomeAt?.(px, pz) ?? null;
    st.rain = Number(g.env?.rainLevel ?? g.env?.rain ?? (g.env?.raining ? 1 : 0)) || 0;
    if (!w?.getBlock) { st.skyOpen = true; st.underground = false; st.water = 0; st.fire = st.lava = null; return; }
    st.headUnderwater = w.getBlock(px, py, pz) === BLOCK.water;
    let open = true;
    for (let y = py + 1; y < Math.min(py + 50, 127); y++) if (w.isSolid(px, y, pz)) { open = false; break; }
    st.skyOpen = open;
    let surf = null;
    if (!open && w.surfaceY) surf = w.surfaceY(px, pz);
    st.underground = !open && (surf === null ? py < 38 : py < surf - 3);

    let waterCells = 0, fireD = 1e9, lavaD = 1e9;
    st.fire = st.lava = null;
    for (let dx = -SCAN_R; dx <= SCAN_R; dx++) {
      for (let dz = -SCAN_R; dz <= SCAN_R; dz++) {
        for (let dy = -3; dy <= 2; dy++) {
          const id = w.getBlock(px + dx, py + dy, pz + dz);
          if (id === 0) continue;
          if (id === BLOCK.water) waterCells++;
          else if (id === BLOCK.fire || id === BLOCK.lava) {
            const d = dx * dx + dy * dy + dz * dz;
            if (id === BLOCK.fire && d < fireD) { fireD = d; this.fireSpot.x = px + dx + 0.5; this.fireSpot.y = py + dy + 0.5; this.fireSpot.z = pz + dz + 0.5; st.fire = this.fireSpot; }
            else if (id === BLOCK.lava && d < lavaD) { lavaD = d; this.lavaSpot.x = px + dx + 0.5; this.lavaSpot.y = py + dy + 0.5; this.lavaSpot.z = pz + dz + 0.5; st.lava = this.lavaSpot; }
          }
        }
      }
    }
    st.water = clamp01(waterCells / 60);
  }

  update(dt) {
    const a = this.audio, g = this.game;
    if (!a.running || !g.camera) return;
    if (!this.built) this.build();
    this.scanTimer -= dt;
    if (this.scanTimer <= 0) {
      this.scanTimer = 0.5;
      this.scan();
      this.applyLoops();
    }
    this.oneShots(dt);
  }

  applyLoops() {
    const st = this.state, a = this.audio, n = this.nodes;
    const high = clamp01((st.altitude - 48) / 50);
    const mountain = st.biome === 'mountains' ? 0.12 : 0;
    const wind = st.underground ? 0.0 : st.skyOpen ? 0.07 + high * 0.28 + mountain : 0.025;
    this.setGain(n.wind.g, wind * (st.headUnderwater ? 0.1 : 1));
    this.setGain(n.water.g, st.headUnderwater ? 0.25 : st.water * 0.35);
    this.setGain(n.rain.g, st.skyOpen ? st.rain * 0.22 : st.rain * 0.04);
    const cave = st.underground && !st.headUnderwater ? 1 : 0;
    this.setGain(n.cave.g, cave * 0.35, 1.5);
    this.setGain(n.drone1, cave * 0.05, 2);
    this.setGain(n.drone2, cave * 0.035, 2);
    // underwater muffling on the master bus
    a.setMuffle(st.headUnderwater ? 480 : 20000);
  }

  oneShot(name, x, y, z, volume = 1) {
    this.audio.play(name, { pos: { x, y, z }, volume });
  }

  oneShots(dt) {
    const st = this.state, t = this.timers, g = this.game;
    const cam = g.camera.position;
    const day = g.env?.daylight ?? 1;
    const night = day < 0.3;
    const ang = () => Math.random() * Math.PI * 2;

    if (st.skyOpen && day > 0.45 && st.rain < 0.3 && (!st.biome || BIRD_BIOMES.has(st.biome))) {
      t.bird -= dt;
      if (t.bird <= 0) {
        t.bird = rand(2.2, 7) * (st.biome === 'jungle' ? 0.5 : 1);
        const r = rand(8, 28), a = ang();
        this.oneShot(`bird_${'abcd'[Math.floor(Math.random() * 4)]}`, cam.x + Math.cos(a) * r, cam.y + rand(2, 10), cam.z + Math.sin(a) * r);
      }
    }
    if (night && st.skyOpen && !st.headUnderwater && (!st.biome || !QUIET_NIGHT.has(st.biome))) {
      t.cricket -= dt;
      if (t.cricket <= 0) {
        t.cricket = rand(0.5, 2);
        const r = rand(3, 16), a = ang();
        this.oneShot('cricket', cam.x + Math.cos(a) * r, cam.y - 1, cam.z + Math.sin(a) * r);
      }
      if (st.biome && OWL_BIOMES.has(st.biome)) {
        t.owl -= dt;
        if (t.owl <= 0) {
          t.owl = rand(18, 50);
          const r = rand(15, 35), a = ang();
          this.oneShot('owl', cam.x + Math.cos(a) * r, cam.y + 6, cam.z + Math.sin(a) * r);
        }
      }
    }
    if (st.underground) {
      t.drip -= dt;
      if (t.drip <= 0) {
        t.drip = rand(2, 7);
        const r = rand(2, 9), a = ang();
        this.oneShot('drip', cam.x + Math.cos(a) * r, cam.y - 1, cam.z + Math.sin(a) * r);
      }
      t.rumble -= dt;
      if (t.rumble <= 0) {
        t.rumble = rand(45, 120);
        const r = rand(10, 20), a = ang();
        this.oneShot('cave_rumble', cam.x + Math.cos(a) * r, cam.y, cam.z + Math.sin(a) * r);
      }
    }
    if (st.fire) {
      t.fire -= dt;
      if (t.fire <= 0) { t.fire = rand(0.4, 1.1); this.oneShot('fire_crackle', st.fire.x, st.fire.y, st.fire.z); }
    }
    if (st.lava) {
      t.lava -= dt;
      if (t.lava <= 0) { t.lava = rand(0.8, 2.4); this.oneShot('lava_pop', st.lava.x, st.lava.y, st.lava.z); }
    }
    if (st.water > 0.2 && !st.headUnderwater) {
      t.lap -= dt;
      if (t.lap <= 0) { t.lap = rand(4, 9); this.oneShot('water_lap', cam.x, cam.y - 1, cam.z, st.water); }
    }
  }
}
