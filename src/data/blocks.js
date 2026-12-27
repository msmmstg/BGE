// Block registry (Conductor-owned contract). Block id === item id for block items (ids < 256).
// Fields:
//  shape: 'cube' | 'cross' (flowers/plants/torch/fire billboards) | 'fluid'
//  solid: collides with entities. opaque: hides neighbouring faces + blocks light.
//  light: emitted block light 0..15. hardness: seconds-ish to break by hand (-1 = unbreakable).
//  tool: best tool type; minTier: tool tier needed to get drops (0 hand,1 wood,2 stone,3 iron,4 diamond).
//  drops: omitted = drops itself, null = nothing, string = item name; dropCount [min,max].
//  sound: footstep/dig material key, see SOUND_MATERIALS.
export const SOUND_MATERIALS = ['stone', 'grass', 'dirt', 'sand', 'gravel', 'wood', 'leaves', 'glass', 'cloth', 'water', 'snow', 'metal'];

export const BLOCKS = [];
export const BLOCK = {}; // name -> id

function add(name, label, o = {}) {
  const id = BLOCKS.length;
  let tex = o.tex ?? name;
  if (typeof tex === 'string') tex = { top: tex, side: tex, bottom: tex };
  else tex = { top: tex.top ?? tex.side, side: tex.side ?? tex.top, bottom: tex.bottom ?? tex.top ?? tex.side };
  const shape = o.shape ?? 'cube';
  const b = {
    id, name, label, tex, shape,
    solid: o.solid ?? (shape === 'cube'),
    opaque: o.opaque ?? (shape === 'cube'),
    light: o.light ?? 0,
    hardness: o.hardness ?? 1,
    tool: o.tool ?? null,
    minTier: o.minTier ?? 0,
    sound: o.sound ?? 'stone',
    flammable: o.flammable ?? 0, // 0..100 how readily fire spreads/burns it
    liquid: shape === 'fluid',
    fireDamage: o.fireDamage ?? 0, // damage/sec to entities inside
    hasDrops: 'drops' in o,
    drops: o.drops,
    dropCount: o.dropCount ?? [1, 1],
    gravity: o.gravity ?? false, // sand/gravel fall
    stack: o.stack ?? 64,
  };
  BLOCKS.push(b);
  BLOCK[name] = id;
  return b;
}

add('air', 'Air', { shape: 'cross', solid: false, opaque: false, hardness: 0, drops: null, tex: 'air' });

// --- terrain
add('stone', 'Stone', { hardness: 1.5, tool: 'pickaxe', minTier: 1, drops: 'cobblestone' });
add('cobblestone', 'Cobblestone', { hardness: 2, tool: 'pickaxe', minTier: 1 });
add('mossy_cobblestone', 'Mossy Cobblestone', { hardness: 2, tool: 'pickaxe', minTier: 1 });
add('stone_bricks', 'Stone Bricks', { hardness: 1.5, tool: 'pickaxe', minTier: 1 });
add('bricks', 'Bricks', { hardness: 2, tool: 'pickaxe', minTier: 1 });
add('andesite', 'Andesite', { hardness: 1.5, tool: 'pickaxe', minTier: 1 });
add('granite', 'Granite', { hardness: 1.5, tool: 'pickaxe', minTier: 1 });
add('diorite', 'Diorite', { hardness: 1.5, tool: 'pickaxe', minTier: 1 });
add('sandstone', 'Sandstone', { tex: { top: 'sandstone_top', side: 'sandstone_side', bottom: 'sandstone_bottom' }, hardness: 0.8, tool: 'pickaxe', minTier: 1 });
add('red_sandstone', 'Red Sandstone', { tex: { top: 'red_sandstone_top', side: 'red_sandstone_side', bottom: 'red_sandstone_bottom' }, hardness: 0.8, tool: 'pickaxe', minTier: 1 });
add('obsidian', 'Obsidian', { hardness: 50, tool: 'pickaxe', minTier: 4 });
add('bedrock', 'Bedrock', { hardness: -1, tool: null, drops: null });
add('dirt', 'Dirt', { hardness: 0.5, tool: 'shovel', sound: 'dirt' });
add('grass_block', 'Grass Block', { tex: { top: 'grass_top', side: 'grass_side', bottom: 'dirt' }, hardness: 0.6, tool: 'shovel', sound: 'grass', drops: 'dirt' });
add('podzol', 'Podzol', { tex: { top: 'podzol_top', side: 'podzol_side', bottom: 'dirt' }, hardness: 0.5, tool: 'shovel', sound: 'dirt', drops: 'dirt' });
add('mycelium', 'Mycelium', { tex: { top: 'mycelium_top', side: 'mycelium_side', bottom: 'dirt' }, hardness: 0.6, tool: 'shovel', sound: 'grass', drops: 'dirt' });
add('coarse_dirt', 'Coarse Dirt', { hardness: 0.5, tool: 'shovel', sound: 'dirt' });
add('sand', 'Sand', { hardness: 0.5, tool: 'shovel', sound: 'sand', gravity: true });
add('red_sand', 'Red Sand', { hardness: 0.5, tool: 'shovel', sound: 'sand', gravity: true });
add('gravel', 'Gravel', { hardness: 0.6, tool: 'shovel', sound: 'gravel', gravity: true, drops: 'flint', dropCount: [1, 1] });
add('clay', 'Clay', { hardness: 0.6, tool: 'shovel', sound: 'dirt', drops: 'clay_ball', dropCount: [3, 4] });
add('snow_block', 'Snow Block', { hardness: 0.2, tool: 'shovel', sound: 'snow', drops: 'snowball', dropCount: [4, 4] });
add('ice', 'Ice', { opaque: false, hardness: 0.5, tool: 'pickaxe', sound: 'glass', drops: null });
add('packed_ice', 'Packed Ice', { hardness: 0.5, tool: 'pickaxe', sound: 'glass', drops: null });
add('terracotta', 'Terracotta', { hardness: 1.25, tool: 'pickaxe', minTier: 1 });

// --- ores & mineral blocks
add('coal_ore', 'Coal Ore', { hardness: 3, tool: 'pickaxe', minTier: 1, drops: 'coal' });
add('iron_ore', 'Iron Ore', { hardness: 3, tool: 'pickaxe', minTier: 2 });
add('gold_ore', 'Gold Ore', { hardness: 3, tool: 'pickaxe', minTier: 3 });
add('copper_ore', 'Copper Ore', { hardness: 3, tool: 'pickaxe', minTier: 2, drops: 'copper_ingot', dropCount: [2, 3] });
add('diamond_ore', 'Diamond Ore', { hardness: 3, tool: 'pickaxe', minTier: 3, drops: 'diamond' });
add('redstone_ore', 'Redstone Ore', { hardness: 3, tool: 'pickaxe', minTier: 3, drops: 'redstone', dropCount: [4, 5], light: 3 });
add('lapis_ore', 'Lapis Ore', { hardness: 3, tool: 'pickaxe', minTier: 2, drops: 'lapis_lazuli', dropCount: [4, 8] });
add('emerald_ore', 'Emerald Ore', { hardness: 3, tool: 'pickaxe', minTier: 3, drops: 'emerald' });
add('coal_block', 'Block of Coal', { hardness: 5, tool: 'pickaxe', minTier: 1 });
add('iron_block', 'Block of Iron', { hardness: 5, tool: 'pickaxe', minTier: 2, sound: 'metal' });
add('gold_block', 'Block of Gold', { hardness: 3, tool: 'pickaxe', minTier: 3, sound: 'metal' });
add('copper_block', 'Block of Copper', { hardness: 3, tool: 'pickaxe', minTier: 2, sound: 'metal' });
add('diamond_block', 'Block of Diamond', { hardness: 5, tool: 'pickaxe', minTier: 3, sound: 'metal' });
add('emerald_block', 'Block of Emerald', { hardness: 5, tool: 'pickaxe', minTier: 3, sound: 'metal' });
add('lapis_block', 'Lapis Block', { hardness: 3, tool: 'pickaxe', minTier: 2 });
add('redstone_block', 'Block of Redstone', { hardness: 5, tool: 'pickaxe', minTier: 1, sound: 'metal' });

// --- wood
for (const [w, label] of [['oak', 'Oak'], ['birch', 'Birch'], ['spruce', 'Spruce'], ['jungle', 'Jungle'], ['acacia', 'Acacia'], ['dark_oak', 'Dark Oak']]) {
  add(`${w}_log`, `${label} Log`, { tex: { top: `${w}_log_top`, side: `${w}_log_side` }, hardness: 2, tool: 'axe', sound: 'wood', flammable: 5 });
  add(`${w}_leaves`, `${label} Leaves`, { tex: `${w}_leaves`, opaque: false, hardness: 0.2, sound: 'leaves', drops: null, flammable: 30 });
  add(`${w}_planks`, `${label} Planks`, { hardness: 2, tool: 'axe', sound: 'wood', flammable: 20 });
}

// --- plants (cross shape, non-solid)
const plant = (name, label, o = {}) => add(name, label, { shape: 'cross', solid: false, opaque: false, hardness: 0, sound: 'grass', flammable: 60, ...o });
plant('tall_grass', 'Tall Grass', { drops: 'wheat_seeds' });
plant('fern', 'Fern', { drops: null });
plant('dead_bush', 'Dead Bush', { drops: 'stick' });
plant('dandelion', 'Dandelion');
plant('poppy', 'Poppy');
plant('blue_orchid', 'Blue Orchid');
plant('allium', 'Allium');
plant('azure_bluet', 'Azure Bluet');
plant('red_tulip', 'Red Tulip');
plant('orange_tulip', 'Orange Tulip');
plant('oxeye_daisy', 'Oxeye Daisy');
plant('cornflower', 'Cornflower');
plant('lily_of_the_valley', 'Lily of the Valley');
plant('sunflower', 'Sunflower');
plant('red_mushroom', 'Red Mushroom', { sound: 'grass' });
plant('brown_mushroom', 'Brown Mushroom', { sound: 'grass' });
plant('sugar_cane', 'Sugar Cane');
add('cactus', 'Cactus', { tex: { top: 'cactus_top', side: 'cactus_side', bottom: 'cactus_bottom' }, hardness: 0.4, sound: 'cloth', fireDamage: 0, opaque: false });
add('pumpkin', 'Pumpkin', { tex: { top: 'pumpkin_top', side: 'pumpkin_side', bottom: 'pumpkin_top' }, hardness: 1, tool: 'axe', sound: 'wood' });
add('melon', 'Melon', { tex: { top: 'melon_top', side: 'melon_side', bottom: 'melon_top' }, hardness: 1, tool: 'axe', sound: 'wood', drops: 'melon_slice', dropCount: [3, 7] });

// --- fluids & fire
add('water', 'Water', { shape: 'fluid', solid: false, opaque: false, hardness: -1, sound: 'water', drops: null });
add('lava', 'Lava', { shape: 'fluid', solid: false, opaque: false, hardness: -1, sound: 'water', drops: null, light: 15, fireDamage: 4 });
add('fire', 'Fire', { shape: 'cross', solid: false, opaque: false, hardness: 0, light: 15, fireDamage: 2, drops: null, sound: 'cloth' });
add('torch', 'Torch', { shape: 'cross', solid: false, opaque: false, hardness: 0, light: 14, sound: 'wood' });

// --- crafted / decorative
add('glass', 'Glass', { opaque: false, hardness: 0.3, sound: 'glass', drops: null });
add('crafting_table', 'Crafting Table', { tex: { top: 'crafting_table_top', side: 'crafting_table_side', bottom: 'oak_planks' }, hardness: 2.5, tool: 'axe', sound: 'wood', flammable: 20 });
add('furnace', 'Furnace', { tex: { top: 'furnace_top', side: 'furnace_side', bottom: 'furnace_top' }, hardness: 3.5, tool: 'pickaxe', minTier: 1 });
add('chest', 'Chest', { tex: { top: 'chest_top', side: 'chest_side', bottom: 'chest_top' }, hardness: 2.5, tool: 'axe', sound: 'wood', flammable: 20 });
add('bookshelf', 'Bookshelf', { tex: { top: 'oak_planks', side: 'bookshelf', bottom: 'oak_planks' }, hardness: 1.5, tool: 'axe', sound: 'wood', flammable: 30, drops: 'book', dropCount: [3, 3] });
add('tnt', 'TNT', { tex: { top: 'tnt_top', side: 'tnt_side', bottom: 'tnt_bottom' }, hardness: 0, sound: 'grass', flammable: 100 });
add('hay_block', 'Hay Bale', { tex: { top: 'hay_top', side: 'hay_side', bottom: 'hay_top' }, hardness: 0.5, sound: 'grass', flammable: 60 });
add('glowstone', 'Glowstone', { hardness: 0.3, sound: 'glass', light: 15, drops: 'glowstone_dust', dropCount: [2, 4] });
for (const c of ['white', 'red', 'orange', 'yellow', 'green', 'blue', 'pink', 'black']) {
  add(`${c}_wool`, `${c[0].toUpperCase()}${c.slice(1)} Wool`, { hardness: 0.8, sound: 'cloth', flammable: 80 });
}

export const BLOCK_COUNT = BLOCKS.length;
export const ID = BLOCK; // alias
export const getBlock = (id) => BLOCKS[id];

/** All distinct texture keys referenced by blocks (the Texturer must draw every one as 16x16). */
export const BLOCK_TEXTURE_KEYS = [...new Set(BLOCKS.flatMap((b) => [b.tex.top, b.tex.side, b.tex.bottom]))];
