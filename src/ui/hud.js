// In-game HUD: hotbar, hearts, hunger, air, crosshair, damage flash, tints, F3 overlay.
import { ITEMS } from '../data/items.js';
import { hudSprites, iconURL, fallbackColor, itemLabel } from './sprites.js';

const el = (cls, parent, tag = 'div') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  parent?.appendChild(e);
  return e;
};

/** Fill a slot element ({icon,cnt,dur} children) from a stack. Shared with the inventory screen. */
export function renderSlot(game, slot, stack) {
  const { icon, cnt, dur } = slot;
  if (!stack) {
    if (slot._id !== 0) {
      icon.style.backgroundImage = '';
      icon.style.backgroundColor = '';
      icon.textContent = '';
      slot._id = 0;
    }
    cnt.textContent = '';
    dur.classList.add('hidden');
    return;
  }
  if (slot._id !== stack.id || slot._fallback) {
    const url = iconURL(game, stack.id);
    slot._fallback = !url;
    if (url) {
      icon.style.backgroundImage = `url(${url})`;
      icon.style.backgroundColor = '';
      icon.textContent = '';
    } else {
      icon.style.backgroundImage = '';
      icon.style.backgroundColor = fallbackColor(stack.id);
      icon.textContent = (ITEMS[stack.id]?.label ?? '?')[0];
    }
    slot._id = stack.id;
  }
  cnt.textContent = stack.count > 1 ? stack.count : '';
  const d = ITEMS[stack.id]?.tool?.durability;
  if (d && stack.damage > 0) {
    const f = Math.max(0, 1 - stack.damage / d);
    dur.classList.remove('hidden');
    dur.firstChild.style.width = `${f * 100}%`;
    dur.firstChild.style.background = `hsl(${f * 120} 90% 45%)`;
  } else dur.classList.add('hidden');
}

export function makeSlot(parent, cls = '') {
  const s = el(`bc-slot ${cls}`, parent);
  s.icon = el('bc-icon', s);
  s.cnt = el('bc-cnt', s);
  s.dur = el('bc-dur hidden', s);
  el('', s.dur, 'i');
  return s;
}

export class Hud {
  constructor(game, root) {
    this.game = game;
    this.spr = hudSprites();
    const hud = (this.root = el('bc-hud', root));

    this.tint = el('bc-tint', hud);
    this.flash = el('bc-flash', hud);
    this.crosshair = el('bc-crosshair', hud);

    const bottom = (this.bottom = el('bc-bottom', hud));
    this.name = el('bc-name', bottom);
    this.msg = el('bc-name bc-msg', bottom);
    const bars = el('bc-bars', bottom);
    this.hearts = el('bc-row bc-hearts', bars);
    this.hunger = el('bc-row rev bc-hunger', bars);
    this.air = el('bc-row rev bc-air', bars);
    this.heartEls = [];
    this.hungerEls = [];
    this.airEls = [];
    for (let i = 0; i < 10; i++) {
      this.heartEls.push(el('bc-ico', this.hearts));
      this.hungerEls.push(el('bc-ico', this.hunger));
      this.airEls.push(el('bc-ico', this.air));
    }
    this.hotbar = el('bc-hotbar', bottom);
    this.slots = [];
    for (let i = 0; i < 10; i++) {
      const s = makeSlot(this.hotbar);
      const k = el('bc-key', s);
      k.textContent = (i + 1) % 10;
      this.slots.push(s);
    }

    this.debug = el('bc-debug hidden', hud);
    this.debugOn = false;
    this._debugTimer = 0;
    this._fps = 60;
    this._nameTimer = 0;
    this._lastSel = -1;
    this._lastSelId = -2;
    this._hotbarVersion = -1;
    this._cache = { h: -1, hu: -1, air: -1, flash: false, sat: -1 };
    this._flashOpacity = 0;
    this._fbTimer = 0;

    game.events.on('selectedSlotChanged', () => this.showName());
  }

  message(text) {
    this.msg.textContent = text;
    this.msg.classList.add('show');
    clearTimeout(this._msgTimer);
    this._msgTimer = setTimeout(() => this.msg.classList.remove('show'), 2500);
  }

  setVisible(v) { this.root.classList.toggle('hidden', !v); }
  toggleDebug(on = !this.debugOn) {
    this.debugOn = on;
    this.debug.classList.toggle('hidden', !on);
    this._debugTimer = 1;
  }

  showName() {
    const s = this.game.inventory.getSelected();
    this._lastSelId = s?.id ?? 0;
    if (!s) { this.name.classList.remove('show'); return; }
    this.name.textContent = itemLabel(s.id);
    this.name.classList.add('show');
    this._nameTimer = 2;
  }

  refreshHotbar() {
    const inv = this.game.inventory;
    for (let i = 0; i < 10; i++) {
      renderSlot(this.game, this.slots[i], inv.slots[i]);
      this.slots[i].classList.toggle('sel', i === inv.selected);
    }
    this._hotbarVersion = inv.version;
    this._lastSel = inv.selected;
    const id = inv.getSelected()?.id ?? 0;
    if (id !== this._lastSelId) this.showName();
  }

  update(dt) {
    const { game } = this;
    const inv = game.inventory, stats = game.stats;
    if (inv.version !== this._hotbarVersion || inv.selected !== this._lastSel) this.refreshHotbar();
    else if ((this._fbTimer -= dt) <= 0) {
      this._fbTimer = 0.5;
      if (this.slots.some((s) => s._fallback)) this.refreshHotbar(); // icons arrived late
    }

    if (this._nameTimer > 0 && (this._nameTimer -= dt) <= 0) this.name.classList.remove('show');

    const c = this._cache;
    const flashing = stats.hurtFlash > 0.6 && !stats.dead;
    const h = Math.ceil(stats.health * 2 - 1e-6) / 2;
    const hu = Math.ceil(stats.hunger);
    if (h !== c.h || flashing !== c.flash) {
      c.h = h;
      c.flash = flashing;
      const set = flashing ? this.spr.heartFlash : this.spr.heart;
      for (let i = 0; i < 10; i++) {
        const v = h - i * 2;
        this.heartEls[i].style.backgroundImage = `url(${set[v >= 2 ? 2 : v >= 1 ? 1 : 0]})`;
      }
      this.hearts.classList.toggle('low', h <= 4);
    }
    if (hu !== c.hu) {
      c.hu = hu;
      for (let i = 0; i < 10; i++) {
        const v = hu - i * 2;
        this.hungerEls[i].style.backgroundImage = `url(${this.spr.drum[v >= 2 ? 2 : v >= 1 ? 1 : 0]})`;
      }
    }
    const air = stats.headUnderwater || stats.air < 10 ? Math.ceil(stats.air - 1e-6) : -1;
    const airKey = air;
    if (airKey !== c.air) {
      c.air = airKey;
      this.air.classList.toggle('hidden', air < 0);
      for (let i = 0; i < 10; i++) {
        const e = this.airEls[i];
        if (i < air) e.style.backgroundImage = `url(${this.spr.bubble})`;
        else if (i === air && air >= 0 && stats.air <= 0) e.style.backgroundImage = `url(${this.spr.bubblePop})`;
        else e.style.backgroundImage = '';
      }
    }

    const fo = Math.round(stats.hurtFlash * stats.hurtFlash * 100) / 100;
    if (fo !== this._flashOpacity) {
      this._flashOpacity = fo;
      this.flash.style.opacity = fo;
    }
    const tint = stats.headInLava ? 'lava' : stats.headUnderwater ? 'water' : '';
    if (tint !== this._tint) {
      this._tint = tint;
      this.tint.className = `bc-tint ${tint}`;
    }

    this._fps += (Math.min(240, 1 / Math.max(dt, 1e-4)) - this._fps) * 0.05;
    if (this.debugOn && (this._debugTimer -= dt) <= 0) {
      this._debugTimer = 0.25;
      this.debug.textContent = this.debugText();
    }
  }

  debugText() {
    const g = this.game;
    const p = g.player?.position;
    const w = g.world;
    const f = (n) => (n ?? 0).toFixed(2);
    const L = ['BlockCraft  ' + Math.round(this._fps) + ' fps'];
    if (p) {
      const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
      L.push(`XYZ: ${f(p.x)} / ${f(p.y)} / ${f(p.z)}`);
      L.push(`Block: ${bx} ${by} ${bz}   Chunk: ${bx >> 4} ${bz >> 4}`);
      const yaw = g.player.yaw ?? 0;
      const dirs = ['south', 'west', 'north', 'east'];
      L.push(`Facing: ${dirs[Math.round(((yaw % (Math.PI * 2)) + Math.PI * 2) / (Math.PI / 2)) % 4]}  yaw ${f((yaw * 180) / Math.PI)} pitch ${f(((g.player.pitch ?? 0) * 180) / Math.PI)}`);
      try { L.push(`Biome: ${w?.getBiomeAt?.(bx, bz) ?? '?'}`); } catch (e) { L.push('Biome: ?'); }
      try { L.push(`Light: ${w?.getLight?.(bx, by, bz) ?? '?'}`); } catch (e) { L.push('Light: ?'); }
      L.push(`Ground: ${g.player.onGround ? 'yes' : 'no'}  Sprint: ${g.player.sprinting ? 'yes' : 'no'}  Water: ${g.player.inWater ? 'yes' : 'no'}`);
    } else L.push('Player: n/a');
    const chunks = w?.chunks?.size ?? w?.loadedChunkCount ?? w?.getLoadedChunkCount?.() ?? w?.chunkCount;
    L.push(`Chunks: ${chunks ?? '?'}  Mobs: ${g.mobs?.list?.length ?? '?'}  Drops: ${g.drops?.items?.length ?? 0}`);
    const t = g.env?.timeOfDay;
    if (t !== undefined) {
      const hrs = (t * 24 + 6) % 24;
      L.push(`Time: ${String(Math.floor(hrs)).padStart(2, '0')}:${String(Math.floor((hrs % 1) * 60)).padStart(2, '0')} (${t.toFixed(3)})  ${g.env.isNight?.() ? 'night' : 'day'}`);
    }
    const s = g.stats;
    L.push(`HP ${s.health.toFixed(1)}  Food ${s.hunger}  Sat ${s.saturation.toFixed(1)}  Exh ${s.exhaustion.toFixed(2)}  Air ${s.air.toFixed(1)}`);
    const sel = g.inventory.getSelected();
    L.push(`Held: ${sel ? `${itemLabel(sel.id)} x${sel.count}${sel.damage ? ` (-${sel.damage})` : ''}` : 'nothing'}`);
    L.push(`Seed: ${g.seed}`);
    return L.join('\n');
  }
}
