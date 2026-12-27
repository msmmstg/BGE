// Recipe definitions. Ingredients are item names, or '#tag' for a group of interchangeable items.
// Shaped patterns use ' ' for an empty cell; they match anywhere in the 9x9 grid (and mirrored).
import { ITEM, ITEMS } from '../data/items.js';

export const TAGS = {
  planks: ['oak_planks', 'birch_planks', 'spruce_planks', 'jungle_planks', 'acacia_planks', 'dark_oak_planks'],
  logs: ['oak_log', 'birch_log', 'spruce_log', 'jungle_log', 'acacia_log', 'dark_oak_log'],
  wool: ['white_wool', 'red_wool', 'orange_wool', 'yellow_wool', 'green_wool', 'blue_wool', 'pink_wool', 'black_wool'],
  coal: ['coal', 'charcoal'],
  sand: ['sand', 'red_sand'],
};

export const RECIPES = [];
export const RECIPE_ERRORS = [];

const tagCache = new Map();
function ingredient(token) {
  if (tagCache.has(token)) return tagCache.get(token);
  let names;
  if (token[0] === '#') {
    names = TAGS[token.slice(1)];
    if (!names) throw new Error(`unknown tag ${token}`);
  } else names = [token];
  const set = new Set();
  for (const n of names) {
    if (ITEM[n] === undefined) throw new Error(`unknown item ${n}`);
    set.add(ITEM[n]);
  }
  tagCache.set(token, set);
  return set;
}

function resultOf(name, count) {
  if (ITEM[name] === undefined) throw new Error(`unknown result ${name}`);
  return { id: ITEM[name], count };
}

function register(build) {
  try {
    RECIPES.push(build());
  } catch (e) {
    RECIPE_ERRORS.push(e.message);
    console.warn('[recipes]', e.message);
  }
}

function shaped(result, count, pattern, key) {
  register(() => {
    const h = pattern.length;
    const w = Math.max(...pattern.map((r) => r.length));
    if (w > 9 || h > 9) throw new Error(`${result}: pattern exceeds 9x9`);
    const cells = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ch = pattern[y][x] ?? ' ';
        if (ch === ' ') cells.push(null);
        else if (!key[ch]) throw new Error(`${result}: no key for '${ch}'`);
        else cells.push(ingredient(key[ch]));
      }
    }
    if (!cells.some(Boolean)) throw new Error(`${result}: empty pattern`);
    const rowUsed = (y) => cells.slice(y * w, y * w + w).some(Boolean);
    const colUsed = (x) => cells.some((c, i) => c && i % w === x);
    if (!rowUsed(0) || !rowUsed(h - 1) || !colUsed(0) || !colUsed(w - 1)) throw new Error(`${result}: pattern not trimmed`);
    return { type: 'shaped', w, h, cells, result: resultOf(result, count) };
  });
}

function shapeless(result, count, list) {
  register(() => {
    if (list.length > 81) throw new Error(`${result}: too many ingredients`);
    return { type: 'shapeless', ings: list.map(ingredient), result: resultOf(result, count) };
  });
}

// ---- wood
for (const w of ['oak', 'birch', 'spruce', 'jungle', 'acacia', 'dark_oak']) shapeless(`${w}_planks`, 4, [`${w}_log`]);
shaped('stick', 4, ['P', 'P'], { P: '#planks' });
shaped('crafting_table', 1, ['PP', 'PP'], { P: '#planks' });
shaped('chest', 1, ['PPP', 'P P', 'PPP'], { P: '#planks' });
shaped('bowl', 4, ['P P', ' P '], { P: '#planks' });
shaped('furnace', 1, ['CCC', 'C C', 'CCC'], { C: 'cobblestone' });
shaped('torch', 4, ['C', 'S'], { C: '#coal', S: 'stick' });
shaped('torch', 4, ['G', 'S'], { G: 'glowstone_dust', S: 'stick' });
shaped('bookshelf', 1, ['PPP', 'BBB', 'PPP'], { P: '#planks', B: 'book' });

// ---- tools
const TOOL_MATERIAL = { wood: '#planks', stone: 'cobblestone', iron: 'iron_ingot', gold: 'gold_ingot', diamond: 'diamond' };
const TOOL_SHAPES = {
  pickaxe: ['MMM', ' S ', ' S '],
  axe: ['MM', 'MS', ' S'],
  shovel: ['M', 'S', 'S'],
  sword: ['M', 'M', 'S'],
  hoe: ['MM', ' S', ' S'],
};
for (const [tier, mat] of Object.entries(TOOL_MATERIAL)) {
  for (const [type, pattern] of Object.entries(TOOL_SHAPES)) shaped(`${tier}_${type}`, 1, pattern, { M: mat, S: 'stick' });
}
shaped('shears', 1, [' I', 'I '], { I: 'iron_ingot' });
shapeless('flint_and_steel', 1, ['iron_ingot', 'flint']);
shaped('bow', 1, [' SX', 'S X', ' SX'], { S: 'stick', X: 'string' });
shaped('arrow', 4, ['F', 'S', 'E'], { F: 'flint', S: 'stick', E: 'feather' });
shaped('bucket', 1, ['I I', ' I '], { I: 'iron_ingot' });

// ---- compressed storage
for (const [mat, block] of [
  ['coal', 'coal_block'], ['iron_ingot', 'iron_block'], ['gold_ingot', 'gold_block'], ['copper_ingot', 'copper_block'],
  ['diamond', 'diamond_block'], ['emerald', 'emerald_block'], ['lapis_lazuli', 'lapis_block'], ['redstone', 'redstone_block'],
]) {
  shaped(block, 1, ['MMM', 'MMM', 'MMM'], { M: mat });
  shapeless(mat, 9, [block]);
}
shaped('hay_block', 1, ['WWW', 'WWW', 'WWW'], { W: 'wheat' });
shapeless('wheat', 9, ['hay_block']);
shaped('melon', 1, ['MMM', 'MMM', 'MMM'], { M: 'melon_slice' });
shapeless('packed_ice', 1, Array(9).fill('ice'));

// ---- building blocks
shaped('bricks', 1, ['BB', 'BB'], { B: 'brick' });
shapeless('brick', 4, ['bricks']);
shaped('clay', 1, ['CC', 'CC'], { C: 'clay_ball' });
shapeless('clay_ball', 4, ['clay']);
shaped('stone_bricks', 4, ['SS', 'SS'], { S: 'stone' });
shaped('sandstone', 1, ['SS', 'SS'], { S: 'sand' });
shaped('red_sandstone', 1, ['SS', 'SS'], { S: 'red_sand' });
shapeless('sand', 4, ['sandstone']);
shapeless('red_sand', 4, ['red_sandstone']);
shaped('snow_block', 1, ['SS', 'SS'], { S: 'snowball' });
shapeless('snowball', 4, ['snow_block']);
shaped('glowstone', 1, ['GG', 'GG'], { G: 'glowstone_dust' });
shapeless('glowstone_dust', 4, ['glowstone']);
shaped('coarse_dirt', 4, ['DG', 'GD'], { D: 'dirt', G: 'gravel' });
shaped('diorite', 2, ['CB', 'BC'], { C: 'cobblestone', B: 'bone_meal' });
shapeless('andesite', 2, ['diorite', 'cobblestone']);
shapeless('granite', 1, ['diorite', 'red_sand']);
shapeless('mossy_cobblestone', 1, ['cobblestone', 'fern']);
shapeless('grass_block', 1, ['dirt', 'wheat_seeds']);
shapeless('podzol', 1, ['dirt', 'dead_bush']);
shapeless('mycelium', 1, ['dirt', 'red_mushroom', 'brown_mushroom']);
shaped('tnt', 1, ['GSG', 'SGS', 'GSG'], { G: 'gunpowder', S: '#sand' });

// ---- paper, books, wool
shaped('paper', 3, ['CCC'], { C: 'sugar_cane' });
shapeless('sugar', 1, ['sugar_cane']);
shapeless('book', 1, ['paper', 'paper', 'paper', 'leather']);
shaped('white_wool', 1, ['SS', 'SS'], { S: 'string' });
for (const [wool, dyes] of Object.entries({
  white_wool: ['azure_bluet', 'oxeye_daisy', 'lily_of_the_valley'],
  red_wool: ['poppy', 'red_tulip'],
  orange_wool: ['orange_tulip'],
  yellow_wool: ['dandelion', 'sunflower'],
  green_wool: ['cactus'],
  blue_wool: ['cornflower', 'blue_orchid'],
  pink_wool: ['allium'],
  black_wool: ['coal', 'charcoal'],
})) {
  for (const d of dyes) shapeless(wool, 1, ['#wool', d]);
}

// ---- food and farming
shaped('bread', 1, ['WWW'], { W: 'wheat' });
shaped('cookie', 8, ['WSW'], { W: 'wheat', S: 'sugar' });
shaped('golden_apple', 1, ['GGG', 'GAG', 'GGG'], { G: 'gold_ingot', A: 'apple' });
shapeless('mushroom_stew', 1, ['red_mushroom', 'bowl']);
shapeless('mushroom_stew', 1, ['brown_mushroom', 'bowl']);
shapeless('bone_meal', 3, ['bone']);
for (const p of [
  'dandelion', 'poppy', 'blue_orchid', 'allium', 'azure_bluet', 'red_tulip', 'orange_tulip', 'oxeye_daisy',
  'cornflower', 'lily_of_the_valley', 'sunflower', 'red_mushroom', 'brown_mushroom', 'sugar_cane', 'cactus',
  'carrot', 'potato',
]) shapeless(p, 2, [p, 'bone_meal']);

// ---- tool repair: combine two damaged copies (computed specially by matchRecipe)
for (const it of ITEMS) {
  if (it && it.tool?.durability && it.stack === 1) {
    register(() => ({ type: 'repair', item: it.id, result: { id: it.id, count: 1 } }));
  }
}
