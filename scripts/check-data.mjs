import { BLOCKS, BLOCK_TEXTURE_KEYS } from '../src/data/blocks.js';
import { ITEMS, ITEM, ITEM_TEXTURE_KEYS } from '../src/data/items.js';
import { MOBS } from '../src/data/mobs.js';

const real = BLOCKS.length - 1;
const bad = [];
if (real < 60) bad.push(`need 60+ blocks, have ${real}`);
for (const n of ['ender_pearl', 'snowball']) if (ITEMS[ITEM[n]].stack !== 16) bad.push(`${n} stack must be 16`);
for (const b of BLOCKS) {
  if (b.hasDrops && typeof b.drops === 'string' && ITEM[b.drops] === undefined) bad.push(`${b.name} drops unknown item ${b.drops}`);
}
for (const [n, m] of Object.entries(MOBS)) {
  for (const [d] of m.drops) if (ITEM[d] === undefined) bad.push(`${n} drops unknown item ${d}`);
}
console.log(`blocks=${real} items=${ITEMS.filter(Boolean).length} blockTex=${BLOCK_TEXTURE_KEYS.length} itemTex=${ITEM_TEXTURE_KEYS.length} mobs=${Object.keys(MOBS).length}`);
if (bad.length) {
  console.error(bad.join('\n'));
  process.exit(1);
}
