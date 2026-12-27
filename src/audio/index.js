import { BLOCKS } from '../data/blocks.js';
import { MOBS } from '../data/mobs.js';
import { Synth, Kit } from './synth.js';
import { Ambient } from './ambient.js';
import { SOUNDS, SOUND_NAMES, CATEGORIES, mobSoundName } from './sounds.js';

export { SOUND_NAMES, CATEGORIES };

const GESTURES = ['pointerdown', 'mousedown', 'keydown', 'touchstart', 'click'];
const MAX_PER_WINDOW = 36;

// Fully synthesized, resilient audio. Never throws: without WebAudio, play() only records stats.
export class AudioSystem {
  constructor(game) {
    this.game = game;
    this.ctx = null;
    this.synth = null;
    this.bus = {};
    this.master = null;
    this.unavailable = false;
    this.volumes = { master: 0.8 };
    for (const c of CATEGORIES) this.volumes[c] = 1;
    this.debugLog = { total: 0, rendered: 0, culled: 0, throttled: 0, unknown: 0, byCategory: {}, byName: {}, recent: [] };
    for (const c of CATEGORIES) this.debugLog.byCategory[c] = 0;
    this.last = new Map();
    this.window = [];
    this.ambient = new Ambient(this);
    this.unlockHandler = () => this.unlock();
    this.muffleTarget = 20000;
  }

  get stats() { return this.debugLog; }
  get running() { return !!this.ctx && this.ctx.state === 'running'; }

  init() {
    for (const g of GESTURES) window.addEventListener(g, this.unlockHandler, { passive: true });
    document.addEventListener?.('pointerlockchange', this.unlockHandler);
    this.bindEvents();
  }

  // Create/resume the AudioContext. Must run inside a user gesture to be audible.
  unlock() {
    try {
      if (this.unavailable) return false;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { this.unavailable = true; return false; }
        this.ctx = new AC({ latencyHint: 'interactive' });
        this.buildGraph();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume?.();
      if (this.ctx.state === 'running') {
        for (const g of GESTURES) window.removeEventListener(g, this.unlockHandler);
      }
      return true;
    } catch (e) {
      this.unavailable = true;
      console.warn('[audio] WebAudio unavailable', e);
      return false;
    }
  }

  buildGraph() {
    const ctx = this.ctx;
    this.synth = new Synth(ctx);
    this.master = ctx.createGain();
    this.master.gain.value = this.volumes.master;
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 20000;
    this.muffle.Q.value = 0.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 10;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    const makeup = ctx.createGain();
    makeup.gain.value = 1.8;
    this.master.connect(makeup).connect(this.muffle).connect(comp).connect(ctx.destination);
    for (const c of CATEGORIES) {
      const g = ctx.createGain();
      g.gain.value = this.volumes[c];
      g.connect(this.master);
      this.bus[c] = g;
    }
    const conv = ctx.createConvolver();
    conv.buffer = this.synth.impulse;
    const wet = ctx.createGain();
    wet.gain.value = 0.7;
    conv.connect(wet).connect(this.master);
    this.reverbIn = conv;
  }

  setMuffle(freq) {
    if (!this.muffle || freq === this.muffleTarget) return;
    this.muffleTarget = freq;
    this.muffle.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.08);
  }

  setVolume(name, v) {
    v = Math.max(0, Math.min(1, Number(v)));
    if (Number.isNaN(v)) return;
    this.volumes[name] = v;
    const node = name === 'master' ? this.master : this.bus[name];
    if (node && this.ctx) node.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  getVolume(name = 'master') { return this.volumes[name] ?? 1; }

  // play(name, { pos:{x,y,z}, volume, pitch }) -> true if accepted
  play(name, opts = {}) {
    try {
      const def = SOUNDS[name];
      const log = this.debugLog;
      if (!def) { log.unknown++; return false; }
      const now = performance.now() / 1000;
      const key = opts.src ? name + opts.src : name;
      if (now - (this.last.get(key) ?? -9) < def.cooldown) { log.throttled++; return false; }

      let atten = 1, pan = 0;
      const pos = opts.pos;
      if (pos && this.game.camera) {
        const e = this.game.camera.matrixWorld.elements;
        const dx = pos.x - e[12], dy = pos.y - e[13], dz = pos.z - e[14];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d > def.range) { log.culled++; return false; }
        const near = 2;
        const f = d <= near ? 1 : 1 - (d - near) / (def.range - near);
        atten = f * f;
        if (d > 0.5) pan = Math.max(-0.9, Math.min(0.9, (dx * e[0] + dy * e[1] + dz * e[2]) / d));
      }
      if (this.window.length >= MAX_PER_WINDOW && now - this.window[0] < 0.5) { log.throttled++; return false; }
      this.last.set(key, now);
      this.window.push(now);
      if (this.window.length > MAX_PER_WINDOW) this.window.shift();

      log.total++;
      log.byCategory[def.cat] = (log.byCategory[def.cat] ?? 0) + 1;
      log.byName[name] = (log.byName[name] ?? 0) + 1;
      log.recent.push({ name, cat: def.cat, t: Math.round(now * 1000) / 1000 });
      if (log.recent.length > 40) log.recent.shift();

      if (!this.running) return true;
      const vol = (opts.volume ?? 1) * def.vol * atten;
      if (vol < 0.003) return true;
      this.render(def, vol, pan, opts);
      log.rendered++;
      return true;
    } catch (e) {
      if (!this.warned) { this.warned = true; console.warn('[audio] play failed', e); }
      return false;
    }
  }

  render(def, vol, pan, opts) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = vol;
    let out = g;
    if (pan !== 0 && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      out = p;
    }
    out.connect(this.bus[def.cat]);
    if (def.wet > 0) {
      const w = ctx.createGain();
      w.gain.value = def.wet;
      g.connect(w);
      w.connect(this.reverbIn);
    }
    def.fn(new Kit(this.synth, g, ctx.currentTime + 0.008, opts), opts);
  }

  playMobSound(species, type = 'idle', pos = null) {
    const key = MOBS[species]?.sound ?? species;
    const name = mobSoundName(key, type);
    if (!name) return false;
    return this.play(name, { pos: pos ?? undefined });
  }

  update(dt) {
    if (!this.ctx) return;
    this.ambient.update(dt);
  }

  bindEvents() {
    const ev = this.game.events;
    const mat = (id) => BLOCKS[id]?.sound ?? 'stone';
    const P = (e) => e?.pos ?? e;
    ev.on('footstep', (e) => this.play(`step_${e.material ?? 'stone'}`, { pos: e.pos, volume: e.sprint ? 1.2 : 1 }));
    ev.on('mobStep', (e) => this.play(`step_${e.material ?? 'stone'}`, { pos: e.pos, volume: 0.6, src: e.mob?.id ?? 'm' }));
    ev.on('blockBroken', (e) => this.play(`break_${mat(e.id)}`, { pos: { x: e.x + 0.5, y: e.y + 0.5, z: e.z + 0.5 } }));
    ev.on('blockPlaced', (e) => this.play(`place_${mat(e.id)}`, { pos: { x: e.x + 0.5, y: e.y + 0.5, z: e.z + 0.5 } }));
    ev.on('blockDig', (e) => this.play(`dig_${mat(e.id)}`, { pos: { x: e.x + 0.5, y: e.y + 0.5, z: e.z + 0.5 } }));
    ev.on('playerHurt', () => this.play('player_hurt'));
    ev.on('playerDeath', () => this.play('player_death'));
    ev.on('attack', (e) => {
      if (e.attacker === 'player') {
        const p = e.target?.position;
        this.play(e.damage >= 8 ? 'crit' : 'hit', p ? { pos: p } : {});
      } else if (MOBS[e.attacker]) {
        const key = MOBS[e.attacker].sound;
        const name = MOBS[e.attacker].ranged ? 'mob_hit' : (SOUNDS[`${key}_attack`] ? `${key}_attack` : 'mob_hit');
        this.play(name, { pos: e.pos ?? e.mob?.position });
        if (name !== 'mob_hit') this.play('mob_hit', { pos: e.pos ?? e.mob?.position, volume: 0.6 });
      }
    });
    ev.on('mobHurt', (e) => {
      const m = e.mob;
      if (m) this.playMobSound(m.species, 'hurt', m.position);
    });
    ev.on('mobDeath', (e) => {
      const m = e.mob;
      if (m) this.playMobSound(m.species, 'death', m.position);
    });
    ev.on('mobSound', (e) => {
      const pos = e.pos ?? e.mob?.position;
      if (e.species === 'arrow') { this.play('arrow_hit', { pos }); return; }
      if (e.type === 'arrow') { this.play('bow', { pos }); return; }
      this.playMobSound(e.species, e.type, pos);
    });
    ev.on('eat', (e) => this.play(e?.drink ? 'drink' : 'eat'));
    ev.on('itemPickup', () => this.play('pickup'));
    ev.on('selectedSlotChanged', () => this.play('click', { volume: 0.4 }));
    ev.on('explosion', (e) => this.play('explosion', { pos: e, volume: Math.min(1.3, 0.6 + (e.radius ?? 3) * 0.15) }));
    ev.on('fireStarted', (e) => this.play('fire_ignite', { pos: { x: e.x + 0.5, y: e.y + 0.5, z: e.z + 0.5 } }));
    ev.on('splash', (e) => this.play('splash', { pos: P(e) }));
    ev.on('thunder', () => this.play('thunder'));
    ev.on('crafted', () => this.play('craft'));
    ev.on('uiClick', () => this.play('click'));
  }

  dispose() {
    for (const g of GESTURES) window.removeEventListener(g, this.unlockHandler);
    this.ctx?.close?.();
    this.ctx = null;
  }
}
