// Procedural 9x9 pixel sprites (hearts, drumsticks, bubbles) and item icon helpers.
import { ITEMS } from '../data/items.js';

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function paint(rows, palette) {
  const c = canvasOf(9, 9);
  const g = c.getContext('2d');
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      const col = palette[rows[y][x]];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

const HEART = [
  '.11...11.',
  '1331.1221',
  '133211221',
  '122222221',
  '122222221',
  '.1222221.',
  '..12221..',
  '...121...',
  '....1....',
];
const DRUM = [
  '....1111.',
  '..1123331',
  '.12333441',
  '.12334441',
  '.12244441',
  '1.1244441',
  '151.1111.',
  '5651.....',
  '.11......',
];
const BUBBLE = [
  '..11111..',
  '.1333221.',
  '13322 221'.replace(' ', '2'),
  '132222221',
  '122222221',
  '122222221',
  '122222221',
  '.1222221.',
  '..11111..',
];
const BUBBLE_POP = [
  '.........',
  '..1...1..',
  '.........',
  '1.......1',
  '.........',
  '1.......1',
  '.........',
  '..1...1..',
  '.........',
];

const P = {
  heart: { 1: '#2a0000', 2: '#ff1313', 3: '#ff9a9a' },
  heartFlash: { 1: '#ffffff', 2: '#ff1313', 3: '#ff9a9a' },
  heartEmpty: { 1: '#2a0000', 2: '#2e0a0a', 3: '#4b1414' },
  drum: { 1: '#2b1405', 2: '#c8602a', 3: '#e8995a', 4: '#8a3d15', 5: '#f2ead8', 6: '#bdb59a' },
  drumEmpty: { 1: '#2b1405', 2: '#3b2a20', 3: '#4a382c', 4: '#2f2018', 5: '#4a4a44', 6: '#38382f' },
  bubble: { 1: '#0a2a55', 2: '#3b8cff', 3: '#d6ecff' },
};

function half(full, empty) {
  const c = canvasOf(9, 9);
  const g = c.getContext('2d');
  g.drawImage(empty, 0, 0);
  g.drawImage(full, 0, 0, 5, 9, 0, 0, 5, 9);
  return c;
}

let cache = null;
/** Data URLs for HUD sprites: { heart:[empty,half,full], heartFlash:[...], drum:[...], bubble, bubblePop }. */
export function hudSprites() {
  if (cache) return cache;
  const url = (c) => c.toDataURL();
  const heart = paint(HEART, P.heart), heartE = paint(HEART, P.heartEmpty), heartF = paint(HEART, P.heartFlash);
  const drum = paint(DRUM, P.drum), drumE = paint(DRUM, P.drumEmpty);
  cache = {
    heart: [url(heartE), url(half(heart, heartE)), url(heart)],
    heartFlash: [url(paint(HEART, { ...P.heartEmpty, 1: '#fff' })), url(half(heart, paint(HEART, { ...P.heartEmpty, 1: '#fff' }))), url(heartF)],
    drum: [url(drumE), url(half(drum, drumE)), url(drum)],
    bubble: url(paint(BUBBLE, P.bubble)),
    bubblePop: url(paint(BUBBLE_POP, P.bubble)),
  };
  return cache;
}

// ---- item icons
const iconCache = new Map();
const colorCache = new Map();

/** Data URL of the 16x16 icon for an item id (from the Texturer), or null until available. */
export function iconURL(game, id) {
  let u = iconCache.get(id);
  if (u) return u;
  const t = game.textures;
  try {
    u = t?.itemIconURL?.(id) || t?.itemIcon?.(id)?.toDataURL?.() || null;
  } catch (e) {
    u = null;
  }
  if (u) iconCache.set(id, u);
  return u;
}

export function clearIconCache() { iconCache.clear(); }

/** Stable fallback colour for an item when no icon exists. */
export function fallbackColor(id) {
  let c = colorCache.get(id);
  if (!c) {
    const name = ITEMS[id]?.name ?? String(id);
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    c = `hsl(${h % 360} 45% ${35 + (h >> 9) % 25}%)`;
    colorCache.set(id, c);
  }
  return c;
}

export function itemLabel(id) { return ITEMS[id]?.label ?? 'Unknown'; }
