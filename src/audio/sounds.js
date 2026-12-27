// Sound catalogue: every sound is synthesized from noise, oscillators and formant voices.
import { SOUND_MATERIALS } from '../data/blocks.js';

export const CATEGORIES = ['footstep', 'attack', 'passive', 'mob', 'environment', 'block', 'ui'];
export const SOUNDS = {};

// def(name, category, fn(kit, opts), { vol, range, cooldown, wet })
function def(name, cat, fn, o = {}) {
  SOUNDS[name] = { name, cat, fn, vol: o.vol ?? 1, range: o.range ?? 32, cooldown: o.cooldown ?? 0.03, wet: o.wet ?? 0 };
}

// --- block materials ---------------------------------------------------------

const GRAINS = (k, at, n, span, f0, f1, q, gain) => {
  for (let i = 0; i < n; i++) {
    k.noise({ at: at + k.r(0, span), dur: k.r(0.012, 0.03), a: 0.001, gain: gain * k.r(0.5, 1), filters: [['bandpass', k.r(f0, f1), q]] });
  }
};

const BURST = {
  stone(k, at, v) {
    k.noise({ at, dur: 0.09, gain: 0.55 * v, filters: [['bandpass', 2200, 1.2, 1100]] });
    k.noise({ at, dur: 0.02, a: 0.001, gain: 0.3 * v, filters: [['highpass', 5000, 0.7]] });
    k.tone({ at, f: [190, 80], dur: 0.08, gain: 0.45 * v });
  },
  grass(k, at, v) {
    k.noise({ type: 'pink', at, dur: 0.13, a: 0.02, gain: 0.5 * v, filters: [['bandpass', 2600, 0.8], ['lowpass', 6000, 0.7]] });
    k.tone({ at, f: [130, 70], dur: 0.07, gain: 0.25 * v });
  },
  dirt(k, at, v) {
    k.noise({ type: 'brown', at, dur: 0.12, a: 0.006, gain: 0.9 * v, filters: [['lowpass', 900, 0.8]] });
    k.tone({ at, f: [120, 55], dur: 0.1, gain: 0.5 * v });
  },
  sand(k, at, v) {
    k.noise({ at, dur: 0.17, a: 0.035, gain: 0.35 * v, filters: [['highpass', 2200, 0.6], ['lowpass', 7000, 0.6]] });
    k.tone({ at, f: [110, 60], dur: 0.06, gain: 0.18 * v });
  },
  gravel(k, at, v) {
    GRAINS(k, at, 6, 0.11, 1200, 3600, 2.2, 0.5 * v);
    k.noise({ type: 'brown', at, dur: 0.1, gain: 0.5 * v, filters: [['lowpass', 1400, 0.8]] });
  },
  wood(k, at, v) {
    k.tone({ type: 'triangle', at, f: [340, 190], dur: 0.09, gain: 0.55 * v });
    k.tone({ at, f: [620, 430], dur: 0.05, gain: 0.22 * v });
    k.noise({ at, dur: 0.05, a: 0.001, gain: 0.35 * v, filters: [['bandpass', 1000, 1.5]] });
  },
  leaves(k, at, v) {
    k.noise({ type: 'pink', at, dur: 0.14, a: 0.03, gain: 0.35 * v, filters: [['highpass', 2800, 0.6], ['bandpass', 5200, 0.6]] });
    GRAINS(k, at, 2, 0.08, 4000, 7000, 3, 0.18 * v);
  },
  glass(k, at, v) {
    const b = k.r(0.9, 1.1);
    k.tone({ at, f: 2400 * b, dur: 0.16, gain: 0.25 * v });
    k.tone({ at, f: 3700 * b, dur: 0.12, gain: 0.2 * v });
    k.tone({ at, f: 5300 * b, dur: 0.09, gain: 0.14 * v });
    k.noise({ at, dur: 0.02, a: 0.001, gain: 0.35 * v, filters: [['highpass', 6000, 0.7]] });
  },
  cloth(k, at, v) {
    k.noise({ type: 'brown', at, dur: 0.12, a: 0.03, gain: 0.8 * v, filters: [['lowpass', 650, 0.7]] });
  },
  water(k, at, v) {
    const f = k.r(300, 460);
    k.tone({ at, f: [f, f * 2.6], dur: 0.09, gain: 0.3 * v });
    k.tone({ at: at + 0.05, f: [f * 1.3, f * 3.2], dur: 0.08, gain: 0.2 * v });
    k.noise({ type: 'pink', at, dur: 0.15, a: 0.02, gain: 0.3 * v, filters: [['bandpass', 1400, 0.9]] });
  },
  snow(k, at, v) {
    k.noise({ at, dur: 0.12, a: 0.008, gain: 0.4 * v, filters: [['bandpass', 4200, 0.8]] });
    GRAINS(k, at, 3, 0.07, 3000, 6500, 3, 0.22 * v);
  },
  metal(k, at, v) {
    const b = k.r(0.92, 1.08);
    k.tone({ type: 'triangle', at, f: 880 * b, dur: 0.28, gain: 0.25 * v });
    k.tone({ type: 'triangle', at, f: 1420 * b, dur: 0.2, gain: 0.2 * v });
    k.tone({ at, f: 2310 * b, dur: 0.14, gain: 0.12 * v });
    k.noise({ at, dur: 0.02, a: 0.001, gain: 0.3 * v, filters: [['highpass', 4500, 0.7]] });
  },
};

const TRIM = { leaves: 2.2, grass: 1.8, snow: 1.8, gravel: 1.8, cloth: 1.2 };
for (const mat of SOUND_MATERIALS) {
  const tr = TRIM[mat] ?? 1;
  const burst = BURST[mat];
  def(`step_${mat}`, 'footstep', (k) => burst(k, 0, 0.55), { vol: 1.1 * tr, range: 20, cooldown: 0.08 });
  def(`dig_${mat}`, 'block', (k) => { burst(k, 0, 0.8); }, { vol: 1.1 * tr, range: 24, cooldown: 0.06 });
  def(`place_${mat}`, 'block', (k) => { k.p *= 0.85; burst(k, 0, 0.85); }, { vol: 1.1 * tr, range: 24, cooldown: 0.05 });
  def(`break_${mat}`, 'block', (k) => {
    burst(k, 0, 1);
    burst(k, 0.045, 0.8);
    k.p *= 0.9;
    burst(k, 0.1, 0.6);
    k.tone({ at: 0, f: [140, 50], dur: 0.18, gain: 0.35 });
  }, { vol: 1.2 * tr, range: 30, cooldown: 0.04 });
}

// --- player / combat ----------------------------------------------------------

def('swing', 'attack', (k) => {
  k.noise({ type: 'pink', dur: 0.22, a: 0.07, gain: 0.5, filters: [['bandpass', 500, 1.4, 2600]] });
}, { vol: 0.7, range: 16 });
def('hit', 'attack', (k) => {
  k.tone({ f: [220, 60], dur: 0.11, gain: 0.7 });
  k.noise({ dur: 0.06, a: 0.001, gain: 0.7, filters: [['bandpass', 1700, 1.2]] });
  k.noise({ dur: 0.02, a: 0.001, gain: 0.35, filters: [['highpass', 4000, 0.7]] });
}, { vol: 0.9, range: 24 });
def('crit', 'attack', (k) => {
  SOUNDS.hit.fn(k);
  k.tone({ at: 0.02, f: [1400, 2600], dur: 0.12, gain: 0.2 });
}, { vol: 0.9, range: 24 });
def('mob_hit', 'attack', (k) => {
  k.tone({ f: [160, 55], dur: 0.12, gain: 0.55 });
  k.noise({ type: 'brown', dur: 0.09, a: 0.002, gain: 0.8, filters: [['lowpass', 1200, 0.8]] });
}, { vol: 0.8, range: 20 });
def('player_hurt', 'attack', (k) => {
  k.voice({ f: [[0, 230], [0.08, 260], [0.26, 150]], dur: 0.3, formants: [[600, 6, 1], [1050, 7, 0.7], [2400, 8, 0.2]], noise: 0.18, gain: 0.6, a: 0.015 });
}, { vol: 0.9, range: 40 });
def('player_death', 'attack', (k) => {
  k.voice({ f: [[0, 220], [0.2, 250], [0.9, 90]], dur: 1.0, formants: [[550, 5, 1, 350], [1000, 7, 0.6, 700]], noise: 0.12, gain: 0.55, a: 0.03, vib: [6, 6] });
  k.tone({ at: 0.9, f: [90, 40], dur: 0.25, gain: 0.5 });
}, { vol: 1, range: 40, cooldown: 0.5 });
def('bow', 'attack', (k) => {
  k.tone({ type: 'sawtooth', f: [330, 110], dur: 0.14, gain: 0.3, filters: [['lowpass', 1200, 1]] });
  k.noise({ type: 'pink', dur: 0.22, a: 0.01, gain: 0.35, filters: [['bandpass', 1800, 0.9, 700]] });
}, { vol: 0.8, range: 40 });
def('arrow_hit', 'attack', (k) => {
  k.tone({ type: 'triangle', f: [260, 120], dur: 0.09, gain: 0.5 });
  k.tone({ at: 0.01, f: [900, 700], dur: 0.14, gain: 0.12, vib: [40, 40] });
  k.noise({ dur: 0.03, a: 0.001, gain: 0.4, filters: [['bandpass', 1500, 1.5]] });
}, { vol: 0.8, range: 30 });
def('throw', 'attack', (k) => {
  k.noise({ type: 'pink', dur: 0.2, a: 0.04, gain: 0.35, filters: [['bandpass', 700, 1.2, 2400]] });
}, { vol: 0.7, range: 20 });
def('snowball_hit', 'attack', (k) => {
  k.noise({ dur: 0.1, a: 0.002, gain: 0.5, filters: [['bandpass', 3200, 0.9]] });
  k.tone({ f: [200, 90], dur: 0.06, gain: 0.25 });
}, { vol: 0.8, range: 24 });

// --- ui / items --------------------------------------------------------------

def('pickup', 'ui', (k) => {
  k.tone({ f: [520, 1500], dur: 0.09, gain: 0.35 });
  k.tone({ at: 0.03, f: [780, 2100], dur: 0.07, gain: 0.12 });
}, { vol: 0.6, range: 24, cooldown: 0.04 });
def('click', 'ui', (k) => {
  k.noise({ dur: 0.025, a: 0.001, gain: 0.4, filters: [['bandpass', 2400, 2]] });
  k.tone({ f: [900, 600], dur: 0.03, gain: 0.15 });
}, { vol: 0.7, range: 99, cooldown: 0.02 });
def('ui_open', 'ui', (k) => {
  k.tone({ f: [400, 700], dur: 0.07, gain: 0.2 });
  k.noise({ type: 'pink', dur: 0.1, a: 0.02, gain: 0.15, filters: [['bandpass', 1800, 1]] });
}, { vol: 0.7, range: 99 });
def('ui_close', 'ui', (k) => {
  k.tone({ f: [700, 380], dur: 0.07, gain: 0.2 });
}, { vol: 0.7, range: 99 });
def('craft', 'ui', (k) => {
  k.click({ f: 1800, gain: 0.4 });
  k.click({ at: 0.07, f: 2200, gain: 0.4 });
  k.tone({ at: 0.14, f: 1320, dur: 0.35, gain: 0.22 });
  k.tone({ at: 0.14, f: 1980, dur: 0.25, gain: 0.1 });
}, { vol: 0.8, range: 99 });
def('eat', 'ui', (k) => {
  for (let i = 0; i < 4; i++) {
    const at = i * 0.11 + k.r(0, 0.02);
    k.noise({ at, dur: 0.08, a: 0.002, gain: 0.55, filters: [['bandpass', k.r(1100, 1900), 1.5]] });
    k.tone({ at, f: [200, 90], dur: 0.05, gain: 0.25 });
  }
}, { vol: 0.9, range: 24, cooldown: 0.2 });
def('drink', 'ui', (k) => {
  for (let i = 0; i < 3; i++) {
    const f = k.r(180, 280);
    k.tone({ at: i * 0.16, f: [f, f * 2.2], dur: 0.12, gain: 0.3 });
  }
}, { vol: 0.8, range: 24, cooldown: 0.2 });
def('burp', 'ui', (k) => {
  k.voice({ f: [[0, 110], [0.15, 80]], dur: 0.3, formants: [[400, 5, 1]], noise: 0.2, gain: 0.5 });
}, { vol: 0.7, range: 20 });

// --- environment --------------------------------------------------------------

def('splash', 'environment', (k) => {
  k.noise({ type: 'pink', dur: 0.45, a: 0.01, gain: 0.7, filters: [['lowpass', 3500, 0.7, 500]] });
  k.noise({ dur: 0.2, a: 0.005, gain: 0.3, filters: [['bandpass', 2400, 0.8, 1200]] });
  for (let i = 0; i < 4; i++) {
    const f = k.r(300, 700);
    k.tone({ at: k.r(0.03, 0.3), f: [f, f * 2.5], dur: 0.07, gain: 0.18 });
  }
}, { vol: 0.9, range: 34, cooldown: 0.1 });
def('bubble', 'environment', (k) => {
  const f = k.r(350, 600);
  k.tone({ f: [f, f * 2.4], dur: 0.08, gain: 0.25 });
}, { vol: 0.5, range: 12 });
def('water_lap', 'environment', (k) => {
  k.noise({ type: 'pink', dur: 1.3, a: 0.5, gain: 0.25, filters: [['lowpass', 1200, 0.7, 500]] });
}, { vol: 0.6, range: 22, cooldown: 0.3 });
def('fire_crackle', 'environment', (k) => {
  const n = 3 + Math.floor(k.r(0, 4));
  for (let i = 0; i < n; i++) {
    k.noise({ at: k.r(0, 0.5), dur: k.r(0.01, 0.04), a: 0.001, gain: k.r(0.15, 0.5), filters: [['highpass', k.r(2500, 5000), 0.8]] });
  }
  k.noise({ type: 'brown', dur: 0.6, a: 0.1, gain: 0.35, filters: [['lowpass', 380, 0.7]] });
}, { vol: 0.8, range: 18, cooldown: 0.15 });
def('fire_ignite', 'environment', (k) => {
  k.noise({ type: 'brown', dur: 0.55, a: 0.03, gain: 0.9, filters: [['lowpass', 700, 0.8, 180]] });
  k.noise({ type: 'pink', dur: 0.35, a: 0.05, gain: 0.35, filters: [['bandpass', 1800, 0.8, 600]] });
}, { vol: 0.9, range: 28, cooldown: 0.1 });
def('lava_pop', 'environment', (k) => {
  const f = k.r(100, 170);
  k.tone({ f: [f, f * 0.4], dur: 0.16, gain: 0.5 });
  k.noise({ type: 'brown', dur: 0.1, a: 0.002, gain: 0.5, filters: [['lowpass', 800, 0.8]] });
  k.noise({ at: 0.06, dur: 0.05, a: 0.001, gain: 0.2, filters: [['highpass', 3000, 0.7]] });
}, { vol: 0.8, range: 16, cooldown: 0.1 });
def('explosion', 'environment', (k) => {
  k.tone({ f: [110, 28], dur: 1.2, gain: 1.0, a: 0.005, filters: [['lowpass', 220, 0.7]] });
  k.noise({ type: 'brown', dur: 1.7, a: 0.005, gain: 1.2, filters: [['lowpass', 1100, 0.7, 90]] });
  k.noise({ dur: 0.9, a: 0.003, gain: 0.8, filters: [['lowpass', 5000, 0.7, 300]] });
  k.noise({ dur: 0.04, a: 0.001, gain: 0.8, filters: [['highpass', 3000, 0.7]] });
  for (let i = 0; i < 9; i++) {
    k.noise({ at: 0.15 + k.r(0, 0.9), dur: 0.03, a: 0.001, gain: k.r(0.1, 0.4), filters: [['bandpass', k.r(900, 3000), 2]] });
  }
}, { vol: 1, range: 90, cooldown: 0.1, wet: 0.35 });
def('thunder', 'environment', (k) => {
  k.noise({ dur: 0.5, a: 0.002, gain: 0.8, filters: [['highpass', 1200, 0.7], ['lowpass', 6000, 0.7]] });
  k.noise({ type: 'brown', at: 0.15, dur: 4.2, a: 0.4, gain: 1.3, filters: [['lowpass', 380, 0.7, 90]], am: [5, 0.6] });
  k.tone({ at: 0.2, f: [70, 35], dur: 3, a: 0.6, gain: 0.5 });
}, { vol: 1, range: 400, cooldown: 1, wet: 0.5 });
def('drip', 'environment', (k) => {
  const f = k.r(1000, 1700);
  k.tone({ f: [f, f * 0.62], dur: 0.1, gain: 0.35, a: 0.002 });
  k.tone({ at: 0.001, f: [f * 2, f * 1.2], dur: 0.05, gain: 0.1 });
}, { vol: 0.7, range: 20, wet: 0.8 });
def('cave_rumble', 'environment', (k) => {
  k.noise({ type: 'brown', dur: 4.5, a: 1.8, gain: 0.9, filters: [['lowpass', 160, 0.7, 70]], am: [2.2, 0.5] });
}, { vol: 0.7, range: 60, cooldown: 3, wet: 0.5 });

// birds (4 distinct calls), crickets, owl
const chirp = (k, at, f0, f1, dur, gain = 0.2) => {
  k.tone({ at, f: [f0, f1], dur, a: 0.005, gain, vib: [k.r(30, 60), 80] });
};
def('bird_a', 'environment', (k) => {
  chirp(k, 0, 3600, 4600, 0.07);
  chirp(k, 0.1, 4200, 3300, 0.09);
}, { vol: 0.5, range: 60, cooldown: 0.2 });
def('bird_b', 'environment', (k) => {
  for (let i = 0; i < 6; i++) chirp(k, i * 0.065, 3000 + i * 150, 3600 + i * 150, 0.045, 0.17);
}, { vol: 0.5, range: 60, cooldown: 0.2 });
def('bird_c', 'environment', (k) => {
  chirp(k, 0, 5200, 3800, 0.14, 0.16);
  chirp(k, 0.17, 4800, 3200, 0.14, 0.16);
  chirp(k, 0.34, 4400, 2800, 0.18, 0.14);
}, { vol: 0.5, range: 60, cooldown: 0.2 });
def('bird_d', 'environment', (k) => {
  k.tone({ f: [2200, 3300], dur: 0.25, a: 0.04, gain: 0.18, vib: [6, 40] });
  k.tone({ at: 0.28, f: [3300, 2000], dur: 0.3, a: 0.02, gain: 0.16, vib: [8, 60] });
}, { vol: 0.5, range: 60, cooldown: 0.2 });
def('cricket', 'environment', (k) => {
  const n = 3 + Math.floor(k.r(0, 3));
  for (let i = 0; i < n; i++) {
    k.tone({ at: i * 0.075, f: 4300, dur: 0.05, a: 0.008, gain: 0.1, vib: [90, 60] });
  }
}, { vol: 0.5, range: 40, cooldown: 0.1 });
def('owl', 'environment', (k) => {
  k.tone({ f: [440, 380], dur: 0.35, a: 0.06, gain: 0.3, filters: [['lowpass', 900, 0.8]] });
  k.tone({ at: 0.45, f: [420, 330], dur: 0.7, a: 0.08, gain: 0.3, filters: [['lowpass', 800, 0.8]] });
}, { vol: 0.6, range: 70, cooldown: 1, wet: 0.4 });

// --- mob voices ------------------------------------------------------------------

// passive animals
def('oink_idle', 'passive', (k) => {
  k.voice({ f: [[0, 160], [0.05, 240], [0.14, 170]], dur: 0.16, formants: [[520, 6, 1], [1150, 8, 0.7], [2300, 8, 0.25]], noise: 0.12, gain: 0.55, a: 0.01 });
  k.voice({ at: 0.19, f: [[0, 190], [0.07, 150], [0.2, 110]], dur: 0.24, formants: [[500, 6, 1], [1000, 8, 0.6]], noise: 0.35, gain: 0.5, a: 0.02 });
}, { range: 36 });
def('oink_hurt', 'passive', (k) => {
  k.voice({ f: [[0, 520], [0.08, 980], [0.32, 620]], dur: 0.36, formants: [[900, 5, 1], [2400, 8, 0.8]], vib: [34, 40], noise: 0.08, gain: 0.5, a: 0.01 });
}, { range: 40 });
def('oink_death', 'passive', (k) => {
  k.voice({ f: [[0, 700], [0.1, 900], [0.8, 180]], dur: 0.85, formants: [[800, 5, 1, 450], [2200, 8, 0.7, 1200]], vib: [26, 35], noise: 0.1, gain: 0.5, a: 0.01 });
}, { range: 40 });
def('baa_idle', 'passive', (k) => {
  k.voice({ f: [[0, 340], [0.35, 310], [0.85, 250]], dur: 0.9, formants: [[820, 7, 1], [1550, 9, 0.8], [2600, 8, 0.2]], vib: [29, 14], noise: 0.08, gain: 0.5, a: 0.06 });
}, { range: 38 });
def('baa_hurt', 'passive', (k) => {
  k.voice({ f: [[0, 470], [0.25, 380]], dur: 0.4, formants: [[900, 7, 1], [1700, 9, 0.8]], vib: [31, 20], noise: 0.08, gain: 0.5, a: 0.02 });
}, { range: 40 });
def('baa_death', 'passive', (k) => {
  k.voice({ f: [[0, 420], [0.9, 150]], dur: 1.0, formants: [[800, 7, 1, 500], [1500, 9, 0.8, 900]], vib: [27, 18], noise: 0.1, gain: 0.5, a: 0.03 });
}, { range: 40 });
def('moo_idle', 'passive', (k) => {
  k.voice({ f: [[0, 95], [0.25, 140], [0.9, 125], [1.4, 85]], dur: 1.5, formants: [[420, 6, 1], [820, 7, 0.7], [1500, 8, 0.2]], vib: [5, 4], noise: 0.05, gain: 0.7, a: 0.12, lowpass: 3000 });
}, { range: 42 });
def('moo_hurt', 'passive', (k) => {
  k.voice({ f: [[0, 160], [0.2, 110], [0.5, 90]], dur: 0.55, formants: [[450, 6, 1], [900, 7, 0.6]], vib: [9, 6], noise: 0.08, gain: 0.7, a: 0.03, lowpass: 3000 });
}, { range: 42 });
def('moo_death', 'passive', (k) => {
  k.voice({ f: [[0, 140], [0.4, 110], [1.1, 55]], dur: 1.2, formants: [[430, 6, 1, 300], [850, 7, 0.6, 500]], vib: [7, 6], noise: 0.08, gain: 0.7, a: 0.05, lowpass: 3000 });
}, { range: 42 });
def('cluck_idle', 'passive', (k) => {
  const pulse = (at, f, dur) => k.voice({ at, f: [[0, f], [dur, f * 0.7]], dur, formants: [[1300, 8, 1], [2500, 6, 0.5]], noise: 0.3, gain: 0.4, a: 0.004, wave: 'square', lowpass: 4500 });
  pulse(0, 720, 0.06);
  pulse(0.1, 760, 0.06);
  pulse(0.22, 650, 0.05);
  k.voice({ at: 0.3, f: [[0, 600], [0.08, 950], [0.2, 520]], dur: 0.22, formants: [[1400, 6, 1], [2600, 6, 0.5]], noise: 0.2, gain: 0.4, a: 0.01, vib: [30, 40] });
}, { range: 30 });
def('cluck_hurt', 'passive', (k) => {
  k.voice({ f: [[0, 900], [0.1, 1400], [0.3, 800]], dur: 0.32, formants: [[1500, 6, 1], [2700, 7, 0.6]], vib: [38, 70], noise: 0.2, gain: 0.45, a: 0.005 });
}, { range: 34 });
def('cluck_death', 'passive', (k) => {
  k.voice({ f: [[0, 1100], [0.1, 1500], [0.6, 400]], dur: 0.65, formants: [[1500, 6, 1, 800], [2600, 7, 0.6, 1500]], vib: [34, 80], noise: 0.2, gain: 0.45, a: 0.005 });
}, { range: 34 });

// neutral / hostile voices
def('growl_idle', 'mob', (k) => {
  k.voice({ f: [[0, 78], [0.5, 90], [1, 70]], dur: 1.0, formants: [[300, 4, 1], [700, 6, 0.5]], noise: 0.4, gain: 0.7, a: 0.1, am: [27, 0.6], lowpass: 2500 });
}, { range: 30 });
def('growl_angry', 'mob', (k) => {
  k.voice({ f: [[0, 90], [0.4, 110], [1.2, 80]], dur: 1.3, formants: [[320, 4, 1], [800, 6, 0.7], [1600, 6, 0.2]], noise: 0.5, gain: 0.8, a: 0.05, am: [32, 0.7], dist: true, lowpass: 3000 });
}, { range: 36 });
def('growl_attack', 'mob', (k) => {
  k.voice({ f: [[0, 260], [0.07, 420], [0.2, 230]], dur: 0.22, formants: [[800, 5, 1], [1700, 6, 0.6]], noise: 0.3, gain: 0.7, a: 0.005, dist: true });
  k.noise({ at: 0.2, dur: 0.04, a: 0.001, gain: 0.4, filters: [['bandpass', 2000, 1.5]] });
}, { range: 30 });
def('growl_hurt', 'mob', (k) => {
  k.voice({ f: [[0, 800], [0.1, 1300], [0.3, 700]], dur: 0.35, formants: [[1200, 6, 1], [2600, 8, 0.4]], vib: [20, 60], noise: 0.06, gain: 0.5, a: 0.01, wave: 'triangle' });
}, { range: 36 });
def('growl_death', 'mob', (k) => {
  k.voice({ f: [[0, 1100], [0.15, 1500], [0.8, 300]], dur: 0.85, formants: [[1200, 6, 1, 600], [2600, 8, 0.4, 1200]], vib: [14, 60], gain: 0.5, a: 0.01, wave: 'triangle' });
}, { range: 36 });

def('zombie_idle', 'mob', (k) => {
  k.voice({ f: [[0, 95], [0.4, 125], [0.8, 100], [1.2, 66]], dur: 1.3, formants: [[380, 5, 1, 650], [900, 7, 0.6, 500], [1800, 8, 0.2]], vib: [7, 9], noise: 0.25, gain: 0.7, a: 0.15, am: [13, 0.35], lowpass: 2600 });
}, { range: 32 });
def('zombie_hurt', 'mob', (k) => {
  k.voice({ f: [[0, 150], [0.12, 110], [0.35, 80]], dur: 0.4, formants: [[500, 5, 1], [1000, 7, 0.6]], noise: 0.3, gain: 0.75, a: 0.01, vib: [10, 8], dist: true, lowpass: 2600 });
}, { range: 34 });
def('zombie_death', 'mob', (k) => {
  k.voice({ f: [[0, 150], [0.3, 120], [1.3, 45]], dur: 1.5, formants: [[450, 5, 1, 300], [900, 7, 0.6, 500]], noise: 0.3, gain: 0.75, a: 0.03, vib: [7, 8], am: [11, 0.4], lowpass: 2400 });
}, { range: 34 });
def('zombie_attack', 'mob', (k) => {
  k.voice({ f: [[0, 120], [0.1, 170], [0.25, 100]], dur: 0.28, formants: [[500, 5, 1], [1100, 7, 0.6]], noise: 0.3, gain: 0.7, a: 0.01, dist: true, lowpass: 2800 });
}, { range: 30 });

const rattle = (k, n, span, f, gain) => {
  for (let i = 0; i < n; i++) {
    const at = (i / n) * span + k.r(0, span / n * 0.6);
    k.noise({ at, dur: 0.02, a: 0.001, gain: gain * k.r(0.5, 1), filters: [['bandpass', f * k.r(0.8, 1.3), 5]] });
    k.tone({ at, f: [f * 0.6, f * 0.35], dur: 0.03, gain: gain * 0.35 });
  }
};
def('skeleton_idle', 'mob', (k) => { rattle(k, 5, 0.5, 3000, 0.4); }, { range: 28 });
def('skeleton_hurt', 'mob', (k) => { rattle(k, 7, 0.3, 2400, 0.55); }, { range: 32 });
def('skeleton_death', 'mob', (k) => {
  rattle(k, 14, 0.9, 2000, 0.55);
  k.tone({ at: 0.7, f: [150, 60], dur: 0.2, gain: 0.4 });
}, { range: 32 });
def('skeleton_attack', 'mob', (k) => { rattle(k, 4, 0.2, 2600, 0.5); }, { range: 24 });

def('creeper_idle', 'mob', (k) => {
  k.noise({ dur: 0.3, a: 0.1, gain: 0.08, filters: [['highpass', 3000, 0.7]] });
}, { range: 14, vol: 0.5 });
def('creeper_hurt', 'mob', (k) => {
  k.noise({ dur: 0.3, a: 0.01, gain: 0.5, filters: [['bandpass', 2400, 0.7, 1200]] });
  k.voice({ f: [[0, 140], [0.2, 90]], dur: 0.3, formants: [[500, 5, 1]], noise: 0.4, gain: 0.35, a: 0.01 });
}, { range: 30 });
def('creeper_death', 'mob', (k) => {
  k.noise({ dur: 0.6, a: 0.02, gain: 0.45, filters: [['bandpass', 2600, 0.7, 700]] });
  k.voice({ f: [[0, 130], [0.5, 50]], dur: 0.6, formants: [[450, 5, 1]], noise: 0.4, gain: 0.35, a: 0.02 });
}, { range: 30 });
def('creeper_fuse', 'mob', (k) => {
  k.noise({ dur: 1.55, a: 0.12, gain: 0.7, filters: [['highpass', 3200, 0.7], ['bandpass', 6500, 0.6, 4200]] });
  k.noise({ type: 'pink', dur: 1.5, a: 0.1, gain: 0.25, filters: [['bandpass', 1800, 0.8]] });
}, { range: 32, cooldown: 0.5 });

def('spider_idle', 'mob', (k) => {
  k.noise({ type: 'pink', dur: 0.5, a: 0.04, gain: 0.5, filters: [['highpass', 4200, 0.8], ['lowpass', 9000, 0.7]], am: [33, 0.8] });
  rattle(k, 3, 0.4, 3600, 0.2);
}, { range: 28 });
def('spider_hurt', 'mob', (k) => {
  k.voice({ f: [[0, 1900], [0.1, 2400], [0.3, 1300]], dur: 0.33, formants: [[2800, 4, 1], [4800, 5, 0.5]], vib: [40, 200], noise: 0.5, gain: 0.45, a: 0.005, lowpass: 8000 });
}, { range: 32 });
def('spider_death', 'mob', (k) => {
  k.voice({ f: [[0, 2000], [0.1, 2500], [0.7, 500]], dur: 0.75, formants: [[2600, 4, 1, 1000], [4600, 5, 0.5, 2000]], vib: [36, 180], noise: 0.5, gain: 0.45, a: 0.005, lowpass: 8000 });
}, { range: 32 });
def('spider_attack', 'mob', (k) => {
  k.noise({ dur: 0.25, a: 0.01, gain: 0.55, filters: [['highpass', 3500, 0.8]], am: [45, 0.7] });
  rattle(k, 3, 0.15, 3200, 0.3);
}, { range: 26 });

def('enderman_idle', 'mob', (k) => {
  k.voice({ f: [[0, 260], [0.35, 540], [0.7, 240]], dur: 0.8, formants: [[480, 5, 1], [1400, 8, 0.5]], vib: [5, 40], noise: 0.06, gain: 0.5, a: 0.1, am: [48, 0.3], lowpass: 3500 });
}, { range: 44, wet: 0.3 });
def('enderman_angry', 'mob', (k) => {
  k.voice({ f: [[0, 380], [0.3, 760], [1.0, 420]], dur: 1.1, formants: [[600, 4, 1], [1700, 6, 0.8]], vib: [9, 50], noise: 0.2, gain: 0.7, a: 0.02, am: [62, 0.7], dist: true, lowpass: 5000 });
}, { range: 50, wet: 0.3 });
def('enderman_hurt', 'mob', (k) => {
  k.voice({ f: [[0, 520], [0.15, 900], [0.4, 380]], dur: 0.45, formants: [[700, 4, 1], [1800, 6, 0.7]], vib: [12, 50], noise: 0.15, gain: 0.65, a: 0.01, am: [58, 0.6], dist: true, lowpass: 5000 });
}, { range: 46, wet: 0.2 });
def('enderman_death', 'mob', (k) => {
  k.voice({ f: [[0, 700], [0.25, 950], [1.2, 160]], dur: 1.3, formants: [[700, 4, 1, 350], [1700, 6, 0.7, 700]], vib: [10, 70], noise: 0.15, gain: 0.65, a: 0.02, am: [55, 0.6], dist: true, lowpass: 5000 });
}, { range: 46, wet: 0.35 });
def('enderman_attack', 'mob', (k) => {
  k.voice({ f: [[0, 300], [0.1, 640], [0.3, 280]], dur: 0.32, formants: [[600, 4, 1], [1500, 6, 0.6]], noise: 0.25, gain: 0.7, a: 0.005, am: [60, 0.6], dist: true });
}, { range: 30 });
def('enderman_teleport', 'mob', (k) => {
  k.tone({ type: 'sawtooth', f: [180, 1900], dur: 0.22, a: 0.01, gain: 0.25, filters: [['lowpass', 3500, 1]] });
  k.tone({ at: 0.18, f: [1900, 120], dur: 0.35, a: 0.01, gain: 0.3, vib: [40, 40] });
  k.noise({ type: 'pink', dur: 0.5, a: 0.05, gain: 0.25, filters: [['bandpass', 3000, 1.2, 600]] });
}, { range: 50, wet: 0.35, cooldown: 0.1 });

// Loudness trims from offline-render measurements.
const BOOST = {
  swing: 2, throw: 2.2, click: 2, ui_open: 2, ui_close: 2, bubble: 2, cricket: 2, bird_a: 1.6, bird_b: 1.6,
  bird_c: 1.6, bird_d: 1.6, bow: 1.8, pickup: 1.8, drip: 1.6, creeper_idle: 2, spider_idle: 1.6, water_lap: 1.6,
  hit: 1.3, arrow_hit: 1.4, snowball_hit: 1.3,
};
for (const n in BOOST) SOUNDS[n].vol *= BOOST[n];

export const SOUND_NAMES = Object.keys(SOUNDS);

// Resolve a mob event to a sound name.
export function mobSoundName(soundKey, type) {
  if (type === 'shoot' || type === 'arrow') return 'bow';
  if (type === 'hit') return 'arrow_hit';
  let n = `${soundKey}_${type}`;
  if (SOUNDS[n]) return n;
  if (type === 'angry') { n = `${soundKey}_idle`; return SOUNDS[n] ? n : null; }
  n = `${soundKey}_idle`;
  return SOUNDS[n] ? n : null;
}
