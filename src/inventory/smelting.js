// Furnace logic: smelting table, fuels and per-block furnace state.
import { ITEM, ITEMS } from '../data/items.js';

export const SMELT_TIME = 4; // seconds per item

const PAIRS = [
  ['cobblestone', 'stone'], ['sand', 'glass'], ['red_sand', 'glass'], ['clay_ball', 'brick'], ['clay', 'terracotta'],
  ['oak_log', 'charcoal'], ['birch_log', 'charcoal'], ['spruce_log', 'charcoal'], ['jungle_log', 'charcoal'],
  ['acacia_log', 'charcoal'], ['dark_oak_log', 'charcoal'],
  ['iron_ore', 'iron_ingot'], ['gold_ore', 'gold_ingot'], ['copper_ore', 'copper_ingot'], ['coal_ore', 'coal'],
  ['diamond_ore', 'diamond'], ['redstone_ore', 'redstone'], ['lapis_ore', 'lapis_lazuli'], ['emerald_ore', 'emerald'],
  ['raw_porkchop', 'cooked_porkchop'], ['raw_beef', 'steak'], ['raw_mutton', 'cooked_mutton'],
  ['raw_chicken', 'cooked_chicken'], ['potato', 'baked_potato'],
];

/** Smelting by input item id → { input, result, count } */
export const SMELTING = new Map();
for (const [i, r] of PAIRS) {
  if (ITEM[i] === undefined || ITEM[r] === undefined) continue;
  SMELTING.set(ITEM[i], { input: ITEM[i], result: ITEM[r], count: 1 });
}

// burn value = number of items it can smelt
const FUEL_ITEMS = {
  coal: 8, charcoal: 8, coal_block: 80, lava_bucket: 100, stick: 0.5, dead_bush: 0.5, bookshelf: 1.5,
  crafting_table: 1.5, chest: 1.5, bow: 1.5, bowl: 0.5,
};
for (const t of ['oak', 'birch', 'spruce', 'jungle', 'acacia', 'dark_oak']) {
  FUEL_ITEMS[`${t}_log`] = 1.5;
  FUEL_ITEMS[`${t}_planks`] = 1.5;
}
for (const k of ['pickaxe', 'axe', 'shovel', 'sword', 'hoe']) FUEL_ITEMS[`wood_${k}`] = 1;
export const FUELS = new Map();
for (const [n, v] of Object.entries(FUEL_ITEMS)) if (ITEM[n] !== undefined) FUELS.set(ITEM[n], v * SMELT_TIME);

export const smeltResult = (id) => SMELTING.get(id) ?? null;
export const fuelTime = (id) => FUELS.get(id) ?? 0;

const maxStack = (id) => ITEMS[id]?.stack ?? 64;

export class FurnaceState {
  constructor() {
    this.input = null;
    this.fuel = null;
    this.output = null;
    this.burn = 0; // seconds of fire left
    this.burnMax = 0;
    this.progress = 0; // seconds into current item
  }

  get lit() { return this.burn > 0; }
  get active() { return this.burn > 0 || this.progress > 0 || (this.input && smeltResult(this.input.id) && this.fuel); }

  canSmelt() {
    const r = this.input && smeltResult(this.input.id);
    if (!r) return null;
    if (this.output && (this.output.id !== r.result || this.output.count + r.count > maxStack(r.result))) return null;
    return r;
  }

  update(dt) {
    const r = this.canSmelt();
    if (this.burn <= 0 && r && this.fuel) {
      const t = fuelTime(this.fuel.id);
      if (t > 0) {
        this.burn = this.burnMax = t;
        if (this.fuel.id === ITEM.lava_bucket) this.fuel = { id: ITEM.bucket, count: 1 };
        else if (--this.fuel.count <= 0) this.fuel = null;
      }
    }
    if (this.burn > 0) {
      this.burn = Math.max(0, this.burn - dt);
      if (r) {
        this.progress += dt;
        if (this.progress >= SMELT_TIME) {
          this.progress = 0;
          if (this.output) this.output.count += r.count;
          else this.output = { id: r.result, count: r.count };
          if (--this.input.count <= 0) this.input = null;
        }
        return;
      }
    }
    if (this.progress > 0) this.progress = Math.max(0, this.progress - dt * 2);
  }

  stacks() { return [this.input, this.fuel, this.output].filter(Boolean); }
}

/** Furnace states keyed by block position. */
export class Furnaces {
  constructor() { this.map = new Map(); }
  static key(x, y, z) { return `${x},${y},${z}`; }
  get(x, y, z) {
    const k = x === undefined ? 'default' : Furnaces.key(x, y, z);
    let f = this.map.get(k);
    if (!f) this.map.set(k, f = new FurnaceState());
    return f;
  }
  take(x, y, z) {
    const k = Furnaces.key(x, y, z);
    const f = this.map.get(k);
    this.map.delete(k);
    return f ?? null;
  }
  update(dt) { for (const f of this.map.values()) if (f.active) f.update(dt); }
}
