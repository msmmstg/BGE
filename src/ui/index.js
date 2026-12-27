// UI system: HUD, menus, inventory screens. Menus drive game.state.inMenu (Player reads it).
import './ui.css';
import { Hud } from './hud.js';
import { InventoryScreen } from './inventoryScreen.js';
import { buildStart, buildPause, buildDeath } from './menus.js';
import { clearIconCache } from './sprites.js';
import { ITEM, ITEMS } from '../data/items.js';
import { RECIPES } from '../inventory/crafting.js';

const STORE_KEY = 'blockcraft.settings';
const GUARD_MS = 60; // ignore a second open/close that arrives in the same key press (Player + UI both listening)
const INV_MODES = new Set(['inventory', 'crafting', 'furnace', 'chest']);

export class UI {
  constructor(game) {
    this.game = game;
    this.started = false;
    this.data = { ITEM, ITEMS, RECIPES }; // handy for debug/tests via window.__game.ui.data
    this._keyClosedAt = -1e9;
    this._openedAt = -1e9;
    this._unlockedAt = 0;
  }

  init() {
    const { game } = this;
    const root = (this.root = document.createElement('div'));
    root.id = 'bc-ui';
    root.style.pointerEvents = 'none';
    game.dom.root.appendChild(root);

    this.settings = this.loadSettings();
    this.hud = new Hud(game, root);
    this.screen = new InventoryScreen(game, root);
    this.start = buildStart(root, () => this.play());
    this.pause = buildPause(game, root, {
      onResume: () => this.resume(),
      settings: this.settings,
      onSettings: (k, v) => this.applySetting(k, v, true),
    });
    this.death = buildDeath(root, () => this.respawn());
    this.applySetting('renderDistance', this.settings.renderDistance, false);
    this.applySetting('volume', this.settings.volume, false);

    this.onResize = () => {
      const u = Math.max(2, Math.min(5, Math.floor(Math.min(window.innerWidth / 280, window.innerHeight / 190))));
      root.style.setProperty('--u', `${u}px`);
    };
    window.addEventListener('resize', this.onResize);
    this.onResize();

    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    document.addEventListener('pointerlockchange', () => this.onLockChange());
    game.events.on('playerDeath', (e) => this.showDeath(e?.source));
    game.events.on('playerRespawn', () => { if (game.state.inMenu === 'death') this.hideDeath(); });
    game.events.on('texturesReady', () => clearIconCache());

    if (game.params.has('debug')) this.hud.toggleDebug(true);
    if (game.params.has('nostart')) {
      this.started = true;
      this.start.classList.add('hidden');
    } else {
      game.state.inMenu = 'start';
    }
  }

  // ---- settings
  loadSettings() {
    const g = this.game;
    const s = { renderDistance: g.world?.renderDistance ?? 6, volume: g.audio?.volume ?? 0.7 };
    try { Object.assign(s, JSON.parse(localStorage.getItem(STORE_KEY) || '{}')); } catch (e) { /* ignore */ }
    return s;
  }

  applySetting(key, value, save) {
    const { world, audio } = this.game;
    this.settings[key] = value;
    if (key === 'renderDistance') world?.setRenderDistance?.(value);
    else if (key === 'volume') {
      if (audio?.setMasterVolume) audio.setMasterVolume(value);
      else if (audio?.setVolume) audio.setVolume(value);
      else if (audio?.master?.gain) audio.master.gain.value = value;
    }
    if (save) { try { localStorage.setItem(STORE_KEY, JSON.stringify(this.settings)); } catch (e) { /* ignore */ } }
  }

  // ---- state helpers
  get isOpen() { return this.game.state.inMenu !== null; }
  get inventoryOpen() { return INV_MODES.has(this.game.state.inMenu); }

  lock() {
    try {
      const r = this.game.canvas?.requestPointerLock?.();
      r?.catch?.(() => {});
    } catch (e) { /* headless / denied */ }
  }

  unlock() {
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* ignore */ }
  }

  // True when our own key handler just closed a menu: a Player handler for the same key press must not reopen it.
  _guarded() { return performance.now() - this._keyClosedAt < GUARD_MS; }

  _enter(kind) {
    const s = this.game.state;
    s.inMenu = kind;
    s.running = false;
    this._openedAt = performance.now();
    this.unlock();
  }

  play() {
    const s = this.game.state;
    this.started = true;
    this.start.classList.add('hidden');
    if (s.inMenu === 'start') s.inMenu = null;
    s.running = true;
    this.lock();
  }

  // ---- screens
  _openScreen(mode, ctx) {
    const s = this.game.state;
    if (!this.started && s.inMenu === 'start') return false;
    if (s.inMenu === 'death' || this.game.stats.dead) return false;
    if (s.inMenu === 'pause') return false;
    if (this.screen.isOpen) this.screen.close();
    this._enter(mode);
    this.screen.open(mode, ctx);
    return true;
  }

  openInventory() { return this._guarded() ? false : this._openScreen('inventory'); }
  openCrafting() { return this._guarded() ? false : this._openScreen('crafting'); }
  openFurnace(x, y, z) {
    if (this._guarded()) return false;
    const state = this.game.inventory.furnaces.get(x, y, z);
    return this._openScreen('furnace', { state, pos: x === undefined ? null : { x, y, z } });
  }
  openChest(x, y, z) {
    if (this._guarded()) return false;
    return this._openScreen('chest', { list: this.game.inventory.getChest(x ?? 0, y ?? 0, z ?? 0) });
  }

  toggleInventory() {
    if (this._guarded()) return;
    const s = this.game.state;
    if (this.inventoryOpen) this._close(true);
    else this._openScreen('inventory');
    return s.inMenu;
  }

  openPause() {
    const s = this.game.state;
    if (this._guarded() || s.inMenu === 'pause' || s.inMenu === 'death' || !this.started) return;
    if (this.screen.isOpen) this.screen.close();
    this._enter('pause');
    s.paused = true;
    this.pause.el.classList.remove('hidden');
  }

  resume() { this.closeAll(); }

  /** Close whatever menu is open (not the start/death screens) and re-lock the pointer. */
  closeAll() {
    const s = this.game.state;
    if (s.inMenu === 'death') return;
    this._close(true);
  }

  _close(relock) {
    const s = this.game.state;
    if (!s.inMenu || s.inMenu === 'start') return;
    if (this.screen.isOpen) this.screen.close();
    this.pause.el.classList.add('hidden');
    s.paused = false;
    s.inMenu = null;
    s.running = true;
    this._unlockedAt = performance.now();
    if (relock) this.lock();
  }

  showDeath(source) {
    const s = this.game.state;
    if (this.screen.isOpen) this.screen.close();
    this.pause.el.classList.add('hidden');
    s.paused = false;
    this._enter('death');
    const cause = { fall: 'You hit the ground too hard', drowning: 'You drowned', starvation: 'You starved to death', fire: 'You burned to death', lava: 'You tried to swim in lava', explosion: 'You blew up', cactus: 'You were pricked to death' }[source];
    this.death.cause.textContent = cause ?? (typeof source === 'string' && source !== 'generic' ? `Killed by ${source}` : '');
    this.death.el.classList.remove('hidden');
  }

  hideDeath() {
    const s = this.game.state;
    this.death.el.classList.add('hidden');
    if (s.inMenu === 'death') s.inMenu = null;
    s.running = true;
    this._unlockedAt = performance.now();
  }

  respawn() {
    const { stats, player } = this.game;
    stats.respawn();
    player?.respawn?.();
    this.hideDeath();
    this.lock();
  }

  // ---- input
  onKeyDown(e) {
    const s = this.game.state;
    if (e.code === 'F3') {
      e.preventDefault();
      this.hud.toggleDebug();
      return;
    }
    if (performance.now() - this._openedAt < GUARD_MS) return; // Player already opened it for this key press
    if (this.screen.isOpen) {
      if (e.code === 'Escape' || e.code === 'KeyE') {
        e.preventDefault();
        this.closeAll();
        this._keyClosedAt = performance.now();
      } else if (this.screen.onKey(e)) e.preventDefault();
    } else if (s.inMenu === 'pause' && e.code === 'Escape') {
      e.preventDefault();
      this.resume();
      this._keyClosedAt = performance.now();
    }
  }

  onLockChange() {
    const s = this.game.state;
    if (document.pointerLockElement) return;
    // Esc in-game released the lock without a keydown: show the pause menu
    if (s.inMenu === null && this.started && !this.game.stats.dead && performance.now() - this._unlockedAt > 300) this.openPause();
  }

  message(text) { this.hud.message?.(text); }

  update(dt) {
    const { game } = this;
    const s = game.state;
    if (!this.started && s.running) {
      this.started = true;
      this.start.classList.add('hidden');
      if (s.inMenu === 'start') s.inMenu = null;
    }
    this.hud.update(dt);
    this.screen.update(dt);
    const hide = !!s.inMenu && s.inMenu !== 'pause';
    this.hud.crosshair.classList.toggle('hidden', hide || !this.started);
    this.hud.bottom.classList.toggle('hidden', this.inventoryOpen);
  }
}
