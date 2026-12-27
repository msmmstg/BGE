// Start, pause and death overlays.
const el = (cls, parent, tag = 'div', text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

const CONTROLS = [
  ['W A S D', 'Move'], ['Space', 'Jump / swim up'], ['Shift', 'Sneak'], ['Ctrl / double W', 'Sprint'],
  ['Left click', 'Mine / attack'], ['Right click', 'Place / use / eat'], ['1-9, 0 / wheel', 'Select hotbar slot'],
  ['E', 'Inventory + 9x9 crafting'], ['Q', 'Drop item'], ['F3', 'Debug overlay'], ['Esc', 'Pause'],
];

export function buildStart(root, onPlay) {
  const o = el('bc-overlay start', root);
  el('bc-title', o, 'div', 'BlockCraft');
  el('bc-sub bc-pulse', o, 'div', 'Click to play');
  const help = el('bc-help', o);
  for (const [k, v] of CONTROLS) {
    const row = el('', help);
    el('', row, 'b', k);
    row.append(v);
  }
  o.addEventListener('click', onPlay);
  return o;
}

function slider(parent, label, min, max, step, value, fmt, onInput) {
  const row = el('bc-row-set', parent);
  const text = el('', row, 'div');
  const input = el('', row, 'input');
  input.type = 'range';
  input.min = min;
  input.max = max;
  input.step = step;
  input.value = value;
  const upd = () => { text.textContent = `${label}: ${fmt(Number(input.value))}`; };
  input.addEventListener('input', () => { upd(); onInput(Number(input.value)); });
  upd();
  return { row, input, set(v) { input.value = v; upd(); } };
}

export function buildPause(game, root, { onResume, settings, onSettings }) {
  const o = el('bc-overlay pause hidden', root);
  el('bc-title', o, 'div', 'Game Paused').style.fontSize = 'calc(var(--u) * 14px)';
  const resume = el('bc-btn', o, 'button', 'Resume');
  resume.addEventListener('click', onResume);
  const rd = slider(o, 'Render distance', 2, 12, 1, settings.renderDistance, (v) => `${v} chunks`, (v) => onSettings('renderDistance', v));
  const vol = slider(o, 'Volume', 0, 100, 1, Math.round(settings.volume * 100), (v) => `${v}%`, (v) => onSettings('volume', v / 100));
  const fs = el('bc-btn', o, 'button', 'Toggle fullscreen');
  fs.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.();
  });
  const seed = el('bc-seed', o, 'div', `World seed: ${game.seed}`);
  return { el: o, rd, vol, seed };
}

export function buildDeath(root, onRespawn) {
  const o = el('bc-overlay death hidden', root);
  el('bc-title', o, 'div', 'You died!');
  const cause = el('bc-sub', o, 'div', '');
  const btn = el('bc-btn', o, 'button', 'Respawn');
  btn.addEventListener('click', onRespawn);
  return { el: o, cause };
}
