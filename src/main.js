import { createGame } from './game.js';
import { Textures } from './textures/index.js';
import { Models } from './models/index.js';
import { Inventory } from './inventory/index.js';
import { Stats } from './stats/index.js';
import { Environment } from './world/environment.js';
import { World } from './world/index.js';
import { Player } from './player/index.js';
import { Drops } from './items/drops.js';
import { Mobs } from './mobs/index.js';
import { AudioSystem } from './audio/index.js';
import { UI } from './ui/index.js';

// Construction/update order is part of the contract (see ARCHITECTURE.md).
const ORDER = [
  ['textures', Textures], ['models', Models], ['inventory', Inventory], ['stats', Stats],
  ['env', Environment], ['world', World], ['player', Player], ['drops', Drops],
  ['mobs', Mobs], ['audio', AudioSystem], ['ui', UI],
];

async function boot() {
  const game = createGame();
  window.__game = game;
  for (const [key, Cls] of ORDER) {
    game[key] = new Cls(game);
    game.systems.push(game[key]);
  }
  for (const s of game.systems) await s.init?.();

  let last = performance.now();
  const MAX_DT = 0.1;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min((now - last) / 1000, MAX_DT));
    last = now;
    if (!game.state.paused) {
      game.state.time += dt;
      for (const s of game.systems) if (s !== game.ui) s.update?.(dt);
    }
    game.ui.update?.(dt);
    game.renderer.render(game.scene, game.camera);
  }
  requestAnimationFrame(frame);
  game.ready = true;
}

boot().catch((e) => {
  console.error('[boot] failed', e);
  document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;top:0;left:0;color:#f66;background:#000a;padding:8px;z-index:99;white-space:pre-wrap">Boot failed: ${e?.stack || e}</pre>`);
});
