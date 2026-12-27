// Validates recipes/smelting: every ingredient/result resolves, >=150 recipes, each recipe is craftable
// anywhere in the 9x9 grid (and mirrored), stack limits.
import { ITEMS, ITEM } from '../src/data/items.js';
import { RECIPES, RECIPE_ERRORS, TAGS } from '../src/inventory/recipes.js';
import { matchRecipe, GRID_CELLS } from '../src/inventory/crafting.js';
import { SMELTING, FUELS } from '../src/inventory/smelting.js';

const bad = [...RECIPE_ERRORS];
if (RECIPES.length < 150) bad.push(`need >=150 recipes, have ${RECIPES.length}`);
for (const [t, names] of Object.entries(TAGS)) for (const n of names) if (ITEM[n] === undefined) bad.push(`tag ${t}: unknown ${n}`);

const label = (r) => `${ITEMS[r.result.id]?.name}x${r.result.count} (${r.type})`;
const sample = (set) => [...set][0];
const emptyGrid = () => new Array(GRID_CELLS).fill(null);

function place(r, ox, oy, mirror) {
  const g = emptyGrid();
  if (r.type === 'shaped') {
    for (let y = 0; y < r.h; y++) {
      for (let x = 0; x < r.w; x++) {
        const c = r.cells[y * r.w + (mirror ? r.w - 1 - x : x)];
        if (c) g[(oy + y) * 9 + ox + x] = { id: sample(c), count: 1 };
      }
    }
  } else if (r.type === 'shapeless') {
    r.ings.forEach((set, i) => { g[i] = { id: sample(set), count: 1 }; });
  } else {
    g[ox + oy * 9] = { id: r.item, count: 1, damage: 10 };
    g[ox + 1 + oy * 9] = { id: r.item, count: 1, damage: 20 };
  }
  return g;
}

const sig = new Map();
for (const r of RECIPES) {
  const rid = ITEMS[r.result.id];
  if (!rid) bad.push(`result id ${r.result.id} unknown`);
  if (r.result.count < 1 || r.result.count > (rid?.stack ?? 64)) bad.push(`${label(r)} bad count`);
  if (r.type === 'shaped' && (r.w > 9 || r.h > 9)) bad.push(`${label(r)} too large`);
  const offsets = r.type === 'shaped' ? [[0, 0], [9 - r.w, 9 - r.h], [(9 - r.w) >> 1, (9 - r.h) >> 1]] : [[0, 0]];
  for (const [ox, oy] of offsets) {
    for (const mirror of [false, true]) {
      const m = matchRecipe(place(r, ox, oy, mirror));
      if (!m || m.result.id !== r.result.id || m.result.count !== r.result.count) {
        bad.push(`${label(r)} did not match at ${ox},${oy} mirror=${mirror} (got ${m && label(m.recipe)})`);
      }
    }
  }
  const key = r.type === 'shaped'
    ? `s${r.w}x${r.h}:${r.cells.map((c) => (c ? [...c].sort().join('|') : '-')).join(',')}`
    : r.type === 'shapeless' ? `l:${r.ings.map((c) => [...c].sort().join('|')).sort().join(',')}` : `r:${r.item}`;
  if (sig.has(key)) bad.push(`duplicate ingredient layout: ${label(r)} vs ${sig.get(key)}`);
  sig.set(key, label(r));
}

// a 9x9 pattern must be accepted too
{
  const g = emptyGrid();
  g[0] = { id: ITEM.coal, count: 1 }; g[80] = { id: ITEM.coal, count: 1 };
  if (matchRecipe(g)) bad.push('stray ingredients at corners must not craft');
}
for (const [i, s] of SMELTING) {
  if (!ITEMS[i] || !ITEMS[s.result]) bad.push(`smelting ${i} -> ${s.result} unresolved`);
}
if (!FUELS.size) bad.push('no fuels');

console.log(`recipes=${RECIPES.length} (shaped=${RECIPES.filter((r) => r.type === 'shaped').length} shapeless=${RECIPES.filter((r) => r.type === 'shapeless').length} repair=${RECIPES.filter((r) => r.type === 'repair').length}) smelting=${SMELTING.size} fuels=${FUELS.size}`);
if (bad.length) {
  console.error(bad.join('\n'));
  process.exit(1);
}
console.log('recipes OK');
