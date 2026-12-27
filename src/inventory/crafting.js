// 9x9 crafting grid matching. Grid = array of 81 `{id,count,damage?}|null`, row-major.
import { ITEMS } from '../data/items.js';
import { RECIPES } from './recipes.js';

export { RECIPES };
export const GRID_SIZE = 9;
export const GRID_CELLS = 81;

const shapedBySize = new Map();
const shapelessByCount = new Map();
const repairByItem = new Map();
for (const r of RECIPES) {
  if (r.type === 'shaped') {
    const k = r.w * 16 + r.h;
    if (!shapedBySize.has(k)) shapedBySize.set(k, []);
    shapedBySize.get(k).push(r);
  } else if (r.type === 'shapeless') {
    const n = r.ings.length;
    if (!shapelessByCount.has(n)) shapelessByCount.set(n, []);
    shapelessByCount.get(n).push(r);
  } else repairByItem.set(r.item, r);
}

const filled = (s) => s && s.id && s.count > 0;
const used = []; // scratch, avoids per-call allocation of the hot path

function matchShaped(r, grid, x0, y0, mirror, cells) {
  for (let y = 0; y < r.h; y++) {
    for (let x = 0; x < r.w; x++) {
      const want = r.cells[y * r.w + (mirror ? r.w - 1 - x : x)];
      const gi = (y0 + y) * GRID_SIZE + x0 + x;
      const have = grid[gi];
      if (want) {
        if (!filled(have) || !want.has(have.id)) return false;
        cells.push(gi);
      } else if (filled(have)) return false;
    }
  }
  return true;
}

function matchShapeless(ings, idxs, grid, at, taken) {
  if (at === ings.length) return true;
  const set = ings[at];
  for (let i = 0; i < idxs.length; i++) {
    if (taken[i] || !set.has(grid[idxs[i]].id)) continue;
    taken[i] = true;
    if (matchShapeless(ings, idxs, grid, at + 1, taken)) return true;
    taken[i] = false;
  }
  return false;
}

/** → { recipe, result:{id,count,damage?}, cells:number[] } | null. `cells` = grid indices that lose 1 item each. */
export function matchRecipe(grid) {
  let minX = 9, minY = 9, maxX = -1, maxY = -1;
  used.length = 0;
  for (let i = 0; i < GRID_CELLS; i++) {
    if (!filled(grid[i])) continue;
    const x = i % GRID_SIZE, y = (i / GRID_SIZE) | 0;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    used.push(i);
  }
  const n = used.length;
  if (!n) return null;

  const shaped = shapedBySize.get((maxX - minX + 1) * 16 + (maxY - minY + 1));
  if (shaped) {
    for (const r of shaped) {
      for (let m = 0; m < 2; m++) {
        const cells = [];
        if (matchShaped(r, grid, minX, minY, m === 1, cells)) return { recipe: r, result: { ...r.result }, cells };
      }
    }
  }

  const shapeless = shapelessByCount.get(n);
  if (shapeless) {
    const idxs = used.slice();
    for (const r of shapeless) {
      if (matchShapeless(r.ings, idxs, grid, 0, new Array(n).fill(false))) {
        return { recipe: r, result: { ...r.result }, cells: idxs };
      }
    }
  }

  if (n === 2) {
    const a = grid[used[0]], b = grid[used[1]];
    const r = a.id === b.id && a.count === 1 && b.count === 1 ? repairByItem.get(a.id) : null;
    if (r) {
      const dur = ITEMS[a.id].tool.durability;
      const remaining = dur - (a.damage || 0) + dur - (b.damage || 0) + Math.floor(dur * 0.05);
      return { recipe: r, result: { id: a.id, count: 1, damage: Math.max(0, dur - remaining) }, cells: used.slice() };
    }
  }
  return null;
}

/** Remove one of each matched ingredient from the grid. Returns the match used (or null). */
export function consumeIngredients(grid, match = matchRecipe(grid)) {
  if (!match) return null;
  for (const gi of match.cells) {
    const s = grid[gi];
    if (--s.count <= 0) grid[gi] = null;
  }
  return match;
}
