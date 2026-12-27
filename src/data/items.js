// Item registry (Conductor-owned contract). Block items share the block id (< 256);
// non-block items start at id 256. Texture key for non-block items is `item_<name>`.
import { BLOCKS, BLOCK } from './blocks.js';

export const ITEMS = []; // sparse array indexed by id
export const ITEM = {}; // name -> id
export const STACK_DEFAULT = 64;
export const STACK_SMALL = 16; // ender pearls + snowballs only (per the design brief)
export const TOOL_TIERS = { wood: 1, stone: 2, iron: 3, gold: 1, diamond: 4 };

// block items
for (const b of BLOCKS) {
  if (b.id === 0) continue;
  if (b.name === 'water' || b.name === 'lava' || b.name === 'fire' || b.name === 'tall_grass') continue; // not obtainable as items
  ITEMS[b.id] = { id: b.id, name: b.name, label: b.label, stack: STACK_DEFAULT, block: b.id, tex: null };
  ITEM[b.name] = b.id;
}
for (const n of ['water', 'lava', 'fire', 'tall_grass']) ITEM[n] = BLOCK[n]; // name lookups still work

let nextId = 256;
function item(name, label, o = {}) {
  const id = nextId++;
  const it = { id, name, label, stack: o.stack ?? STACK_DEFAULT, block: null, tex: `item_${name}`, ...o };
  ITEMS[id] = it;
  ITEM[name] = id;
  return it;
}

// materials
for (const [n, l] of [
  ['stick', 'Stick'], ['coal', 'Coal'], ['charcoal', 'Charcoal'], ['iron_ingot', 'Iron Ingot'], ['gold_ingot', 'Gold Ingot'],
  ['copper_ingot', 'Copper Ingot'], ['diamond', 'Diamond'], ['emerald', 'Emerald'], ['redstone', 'Redstone Dust'],
  ['lapis_lazuli', 'Lapis Lazuli'], ['flint', 'Flint'], ['string', 'String'], ['feather', 'Feather'], ['leather', 'Leather'],
  ['bone', 'Bone'], ['bone_meal', 'Bone Meal'], ['gunpowder', 'Gunpowder'], ['paper', 'Paper'], ['book', 'Book'],
  ['sugar', 'Sugar'], ['wheat', 'Wheat'], ['wheat_seeds', 'Wheat Seeds'], ['clay_ball', 'Clay Ball'], ['brick', 'Brick'],
  ['glowstone_dust', 'Glowstone Dust'], ['bowl', 'Bowl'], ['spider_eye', 'Spider Eye'], ['arrow', 'Arrow'],
]) item(n, l);

// special stack-16 items
item('snowball', 'Snowball', { stack: STACK_SMALL, throwable: true });
item('ender_pearl', 'Ender Pearl', { stack: STACK_SMALL, throwable: true });
item('egg', 'Egg', { throwable: true });

// tools: { type, tier, speed, damage, durability }
const TIER_STATS = {
  wood: { speed: 2, durability: 59, dmg: 0 },
  stone: { speed: 4, durability: 131, dmg: 1 },
  iron: { speed: 6, durability: 250, dmg: 2 },
  gold: { speed: 12, durability: 32, dmg: 0 },
  diamond: { speed: 8, durability: 1561, dmg: 3 },
};
const TOOL_BASE_DMG = { sword: 4, axe: 3, pickaxe: 2, shovel: 1, hoe: 1 };
for (const tier of Object.keys(TIER_STATS)) {
  for (const type of ['pickaxe', 'axe', 'shovel', 'sword', 'hoe']) {
    const s = TIER_STATS[tier];
    item(`${tier}_${type}`, `${tier[0].toUpperCase()}${tier.slice(1)} ${type[0].toUpperCase()}${type.slice(1)}`, {
      stack: 1,
      tool: { type, tier: TOOL_TIERS[tier], material: tier, speed: s.speed, damage: TOOL_BASE_DMG[type] + s.dmg, durability: s.durability },
    });
  }
}
item('shears', 'Shears', { stack: 1, tool: { type: 'shears', tier: 1, material: 'iron', speed: 5, damage: 1, durability: 238 } });
item('flint_and_steel', 'Flint and Steel', { stack: 1, tool: { type: 'lighter', tier: 0, durability: 64, speed: 1, damage: 1 } });
item('bow', 'Bow', { stack: 1, tool: { type: 'bow', tier: 0, durability: 384, speed: 1, damage: 1 } });
item('bucket', 'Bucket', { stack: 1 });
item('water_bucket', 'Water Bucket', { stack: 1, places: 'water' });
item('lava_bucket', 'Lava Bucket', { stack: 1, places: 'lava' });

// food: hunger = points restored (of 20), saturation = hidden buffer
const food = (n, l, hunger, saturation) => item(n, l, { food: { hunger, saturation } });
food('apple', 'Apple', 4, 2.4);
food('bread', 'Bread', 5, 6);
food('carrot', 'Carrot', 3, 3.6);
food('potato', 'Potato', 1, 0.6);
food('baked_potato', 'Baked Potato', 5, 6);
food('melon_slice', 'Melon Slice', 2, 1.2);
food('cookie', 'Cookie', 2, 0.4);
food('golden_apple', 'Golden Apple', 4, 9.6);
food('raw_porkchop', 'Raw Porkchop', 3, 1.8);
food('cooked_porkchop', 'Cooked Porkchop', 8, 12.8);
food('raw_beef', 'Raw Beef', 3, 1.8);
food('steak', 'Steak', 8, 12.8);
food('raw_mutton', 'Raw Mutton', 2, 1.2);
food('cooked_mutton', 'Cooked Mutton', 6, 9.6);
food('raw_chicken', 'Raw Chicken', 2, 1.2);
food('cooked_chicken', 'Cooked Chicken', 6, 7.2);
food('rotten_flesh', 'Rotten Flesh', 4, 0.8);
food('mushroom_stew', 'Mushroom Stew', 6, 7.2);

export const ITEM_COUNT = nextId - 256;
export const getItem = (id) => ITEMS[id];
export const itemName = (id) => ITEMS[id]?.name ?? 'air';
/** Item texture keys that the Texturer must draw as 16x16 (non-block items). */
export const ITEM_TEXTURE_KEYS = ITEMS.filter((i) => i && i.tex).map((i) => i.tex);
/** Items that can be placed as blocks resolve here (or null). */
export const blockOfItem = (id) => ITEMS[id]?.block ?? null;
