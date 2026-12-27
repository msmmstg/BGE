// 50-slot inventory (0-9 hotbar, 10-49 main), crafting grid state, furnaces and chests.
import { ITEMS } from '../data/items.js';
import { BLOCK } from '../data/blocks.js';
import { matchRecipe, consumeIngredients, GRID_CELLS } from './crafting.js';
import { Furnaces } from './smelting.js';

export const HOTBAR_SIZE = 10;
export const SLOT_COUNT = 50;
export const CHEST_SIZE = 27;

export class Inventory {
  constructor(game) {
    this.game = game;
    this.slots = new Array(SLOT_COUNT).fill(null);
    this.selected = 0;
    this.version = 0;
    this.craftGrid = new Array(GRID_CELLS).fill(null);
    this.furnaces = new Furnaces();
    this.chests = new Map();
  }

  init() {
    const { events } = this.game;
    events.on('blockBroken', (e) => {
      if (e.id === BLOCK.furnace) this._spill(this.furnaces.take(e.x, e.y, e.z)?.stacks(), e);
      else if (e.id === BLOCK.chest) {
        const key = `${e.x},${e.y},${e.z}`;
        this._spill(this.chests.get(key)?.filter(Boolean), e);
        this.chests.delete(key);
      }
    });
  }

  update(dt) { this.furnaces.update(dt); }

  _spill(stacks, pos) {
    if (!stacks) return;
    for (const s of stacks) this.game.drops?.spawn(s.id, s.count, { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 }, undefined, { damage: s.damage });
  }

  _changed() {
    this.version++;
    this.game.events.emit('inventoryChanged', {});
  }

  maxStack(id) { return ITEMS[id]?.stack ?? 64; }
  getSlot(i) { return this.slots[i] ?? null; }
  getSelected() { return this.slots[this.selected]; }
  getSelectedId() { return this.slots[this.selected]?.id ?? 0; }

  setSelected(i) {
    i = ((Math.round(i) % HOTBAR_SIZE) + HOTBAR_SIZE) % HOTBAR_SIZE;
    if (i === this.selected) return;
    this.selected = i;
    this.game.events.emit('selectedSlotChanged', { slot: i });
  }
  cycleSelected(d) { this.setSelected(this.selected + (d > 0 ? 1 : -1)); }

  setSlot(i, stack) {
    this.slots[i] = stack && stack.count > 0 ? stack : null;
    this._changed();
  }

  swapSlots(a, b) {
    [this.slots[a], this.slots[b]] = [this.slots[b], this.slots[a]];
    this._changed();
  }

  /** Room for how many of `id` (stacking into partial stacks + empty slots). */
  space(id) {
    const max = this.maxStack(id);
    let room = 0;
    for (const s of this.slots) {
      if (!s) room += max;
      else if (s.id === id && max > 1) room += max - s.count;
    }
    return room;
  }
  canAdd(id, count = 1) { return this.space(id) >= count; }

  /** Add items (hotbar first). Returns the leftover count that did not fit. */
  add(id, count = 1, damage = 0) {
    if (!id || count <= 0) return count > 0 ? count : 0;
    const max = this.maxStack(id);
    let left = count;
    if (max > 1) {
      for (let i = 0; i < SLOT_COUNT && left > 0; i++) {
        const s = this.slots[i];
        if (s && s.id === id && s.count < max) {
          const n = Math.min(left, max - s.count);
          s.count += n;
          left -= n;
        }
      }
    }
    for (let i = 0; i < SLOT_COUNT && left > 0; i++) {
      if (this.slots[i]) continue;
      const n = Math.min(left, max);
      this.slots[i] = damage > 0 ? { id, count: n, damage } : { id, count: n };
      left -= n;
    }
    if (left !== count) this._changed();
    return left;
  }

  count(id) {
    let n = 0;
    for (const s of this.slots) if (s && s.id === id) n += s.count;
    return n;
  }
  has(id, n = 1) { return this.count(id) >= n; }

  remove(id, count = 1) {
    if (this.count(id) < count) return false;
    let left = count;
    // take from main inventory first so the hotbar is kept stocked
    for (let i = SLOT_COUNT - 1; i >= 0 && left > 0; i--) {
      const s = this.slots[i];
      if (!s || s.id !== id) continue;
      const n = Math.min(left, s.count);
      s.count -= n;
      left -= n;
      if (s.count <= 0) this.slots[i] = null;
    }
    this._changed();
    return true;
  }

  /** Remove up to n items from slot i, returns the removed stack or null. */
  takeFromSlot(i, n = Infinity) {
    const s = this.slots[i];
    if (!s) return null;
    const take = Math.min(n, s.count);
    const out = { id: s.id, count: take };
    if (s.damage) out.damage = s.damage;
    s.count -= take;
    if (s.count <= 0) this.slots[i] = null;
    this._changed();
    return out;
  }

  consumeSelected(n = 1) {
    const s = this.slots[this.selected];
    if (!s || s.count < n) return false;
    s.count -= n;
    if (s.count <= 0) this.slots[this.selected] = null;
    this._changed();
    return true;
  }

  /** Wear the selected tool. Returns true if it broke. */
  damageSelected(n = 1) {
    const s = this.slots[this.selected];
    const dur = s && ITEMS[s.id]?.tool?.durability;
    if (!dur) return false;
    s.damage = (s.damage || 0) + n;
    const broke = s.damage >= dur;
    if (broke) {
      this.slots[this.selected] = null;
      this.game.events.emit('toolBroken', { itemId: s.id });
    }
    this._changed();
    return broke;
  }

  /** Empty the inventory (and crafting grid); returns the removed stacks. */
  clear() {
    const out = [];
    for (let i = 0; i < SLOT_COUNT; i++) if (this.slots[i]) { out.push(this.slots[i]); this.slots[i] = null; }
    for (let i = 0; i < GRID_CELLS; i++) if (this.craftGrid[i]) { out.push(this.craftGrid[i]); this.craftGrid[i] = null; }
    this._changed();
    return out;
  }

  // ---- crafting (9x9 grid)
  craftOutput() { return matchRecipe(this.craftGrid); }

  /** Craft once from `craftGrid`: consumes ingredients, returns the result stack (not yet stored). */
  craftTake() {
    const m = matchRecipe(this.craftGrid);
    if (!m) return null;
    consumeIngredients(this.craftGrid, m);
    this._changed();
    return m.result;
  }

  /** Move all grid items back into the inventory; returns stacks that did not fit. */
  returnCraftGrid() {
    const overflow = [];
    for (let i = 0; i < GRID_CELLS; i++) {
      const s = this.craftGrid[i];
      if (!s) continue;
      const left = this.add(s.id, s.count, s.damage);
      if (left > 0) overflow.push({ id: s.id, count: left, damage: s.damage });
      this.craftGrid[i] = null;
    }
    return overflow;
  }

  getChest(x, y, z) {
    const k = `${x},${y},${z}`;
    let c = this.chests.get(k);
    if (!c) this.chests.set(k, c = new Array(CHEST_SIZE).fill(null));
    return c;
  }
}
