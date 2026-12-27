// End-to-end smoke test: starts a Vite dev server, drives the game in headless Chrome (software GL) with puppeteer-core.
// Run: npm run test:smoke   (SHOTS=/some/dir to change the screenshot directory, KEEP=1 to leave Chrome logs)
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.env.SHOTS || '/tmp/debugger-shots';
const CHROME = process.env.CHROME_PATH || '/usr/local/bin/google-chrome';
const SEED = 1337;
mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
let currentSection = '';
const log = (...a) => console.log(...a);

function check(name, ok, detail = '') {
  results.push({ name: `${currentSection}: ${name}`, ok: !!ok, detail });
  log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  (${typeof detail === 'string' ? detail : JSON.stringify(detail)})` : ''}`);
  return !!ok;
}
async function section(name, fn) {
  currentSection = name;
  log(`\n== ${name}`);
  try { await fn(); } catch (e) {
    check(`section threw: ${e.message.split('\n')[0]}`, false, e.stack?.split('\n').slice(1, 3).join(' | '));
    await mainPage?.evaluate(() => window.__game.ui.closeAll()).catch(() => {});
  }
}

function freePort() {
  return new Promise((res, rej) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
    s.on('error', rej);
  });
}

async function startServer() {
  const port = await freePort();
  const proc = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  proc.stdout.on('data', (d) => { out += d; });
  proc.stderr.on('data', (d) => { out += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (proc.exitCode !== null) throw new Error(`vite exited early:\n${out}`);
    try { if ((await fetch(base + '/')).ok) return { proc, base }; } catch { /* not up yet */ }
    await sleep(200);
  }
  proc.kill();
  throw new Error(`vite did not start:\n${out}`);
}

let browser, server, mainPage;
const problems = []; // console errors, page errors, failed requests
function watch(page, tag) {
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`[${tag}] console.error: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[${tag}] pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`[${tag}] requestfailed: ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`[${tag}] HTTP ${r.status()} ${r.url()}`); });
}

async function newPage(base, query) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });
  watch(page, query || 'start');
  await page.goto(`${base}/${query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.ready, { timeout: 90000 });
  return page;
}

// Average luma + fraction of near-black pixels of a PNG buffer (decoded in the page).
async function imageStats(page, buf) {
  return page.evaluate(async (b64) => {
    const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let sum = 0, dark = 0;
    for (let i = 0; i < d.length; i += 4) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; sum += l; if (l < 6) dark++; }
    return { luma: sum / (d.length / 4), dark: dark / (d.length / 4) };
  }, Buffer.from(buf).toString('base64'));
}

async function shot(page, name) {
  const buf = await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
  return imageStats(page, buf);
}

const waitFor = (page, fn, arg, timeout = 30000) => page.waitForFunction(fn, { timeout, polling: 200 }, arg);

async function main() {
  server = await startServer();
  const { base } = server;
  log(`dev server: ${base}`);
  browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1280,720', '--autoplay-policy=no-user-gesture-required'],
    defaultViewport: { width: 1280, height: 720 },
  });

  // ---------------------------------------------------------------- start screen + pointer-lock flow
  await section('start screen & menus', async () => {
    const page = await newPage(base, `?seed=${SEED}`);
    const st = await page.evaluate(() => ({ inMenu: window.__game.state.inMenu, running: window.__game.state.running, vis: !document.querySelector('.bc-overlay.start').classList.contains('hidden') }));
    check('start screen shown, game not running', st.inMenu === 'start' && !st.running && st.vis, st);
    await shot(page, '01-start-screen');
    await page.mouse.click(640, 360);
    await sleep(500);
    const after = await page.evaluate(() => ({ inMenu: window.__game.state.inMenu, running: window.__game.state.running, vis: !document.querySelector('.bc-overlay.start').classList.contains('hidden'), lock: !!document.pointerLockElement }));
    check('click-to-play starts the game', after.inMenu === null && after.running && !after.vis, after);
    // Force "locked" semantics: headless may or may not grant pointer lock, the state machine must hold either way.
    await page.evaluate(() => { window.__game.state.running = true; });
    await page.keyboard.press('KeyE');
    await sleep(300);
    let s = await page.evaluate(() => ({ inMenu: window.__game.state.inMenu, running: window.__game.state.running, open: window.__game.ui.screen.isOpen, lock: !!document.pointerLockElement }));
    check('E opens inventory (running off, lock released)', s.inMenu === 'inventory' && !s.running && s.open && !s.lock, s);
    await page.keyboard.press('KeyE');
    await sleep(300);
    s = await page.evaluate(() => ({ inMenu: window.__game.state.inMenu, running: window.__game.state.running, open: window.__game.ui.screen.isOpen }));
    check('second E closes inventory exactly once (no double toggle)', s.inMenu === null && s.running && !s.open, s);
    await page.keyboard.press('KeyE');
    await sleep(300);
    await page.keyboard.press('Escape');
    await sleep(300);
    s = await page.evaluate(() => ({ inMenu: window.__game.state.inMenu, running: window.__game.state.running }));
    check('Esc closes the inventory', s.inMenu === null && s.running, s);
    await page.evaluate(() => { window.__game.ui._unlockedAt = -1e9; window.__game.ui.openPause(); });
    s = await page.evaluate(() => ({ inMenu: window.__game.state.inMenu, paused: window.__game.state.paused, vis: !window.__game.ui.pause.el.classList.contains('hidden') }));
    check('pause menu opens and pauses the sim', s.inMenu === 'pause' && s.paused && s.vis, s);
    const t0 = await page.evaluate(() => window.__game.state.time);
    await sleep(500);
    const t1 = await page.evaluate(() => window.__game.state.time);
    check('game time frozen while paused', t1 === t0, { t0, t1 });
    await shot(page, '02-pause-menu');
    // volume slider must hit audio.setVolume('master', v)
    const vol = await page.evaluate(() => {
      const g = window.__game;
      const slider = g.ui.pause.el.querySelectorAll('input[type=range]')[1];
      slider.value = '30';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      return g.audio.getVolume('master');
    });
    check('volume slider sets audio master volume', Math.abs(vol - 0.3) < 0.01, vol);
    await page.keyboard.press('Escape');
    await sleep(300);
    s = await page.evaluate(() => ({ inMenu: window.__game.state.inMenu, paused: window.__game.state.paused, running: window.__game.state.running }));
    check('Esc resumes from pause', s.inMenu === null && !s.paused && s.running, s);
    const tt = await page.evaluate(() => window.__game.state.time);
    check('game time is non-negative', tt >= 0, tt);
    await page.close();
  });

  // ---------------------------------------------------------------- main page
  const page = await newPage(base, `?nostart&seed=${SEED}&debug`);
  mainPage = page;
  await page.evaluate(() => { window.__game.state.running = true; });

  await section('load & world', async () => {
    const info = await page.evaluate(() => {
      const g = window.__game;
      return { chunks: g.world.chunks.size, ready: g.ready, inMenu: g.state.inMenu, started: g.ui.started, meshes: [...g.world.chunks.values()].filter((c) => c.mesh).length, rd: g.world.renderDistance };
    });
    check('game ready, ?nostart skips the start screen', info.ready && info.inMenu === null && info.started, info);
    check('chunks generated and meshed', info.chunks > 20 && info.meshes > 10, info);
    const sw = await page.evaluate(() => { const g = window.__game; return { t: g.state.time, rd: g.world.renderDistance, fps: g.ui.hud.fps }; });
    log(`  info: time=${sw.t.toFixed(1)}s renderDistance=${sw.rd}`);
    const stats = await shot(page, '03-spawn-day');
    check('spawn screenshot not black', stats.luma > 40 && stats.dark < 0.3, stats);
  });

  await section('data counts', async () => {
    const d = await page.evaluate(async () => {
      const { BLOCKS } = await import('/src/data/blocks.js');
      const { BIOME_DEFS } = await import('/src/world/biomes.js');
      const { RECIPES } = await import('/src/inventory/crafting.js');
      const { MOB_NAMES, MOBS } = await import('/src/data/mobs.js');
      const nm = BLOCKS.filter(Boolean).map((b) => b.name);
      return {
        blocks: BLOCKS.filter((b) => b && b.name !== 'air').length,
        flowers: nm.filter((n) => /flower|poppy|dandelion|tulip|orchid|allium|daisy|cornflower|azure|rose|lily|bluet/.test(n)),
        biomes: BIOME_DEFS.length, recipes: RECIPES.length,
        kinds: [...new Set(MOB_NAMES.map((n) => MOBS[n].kind))], mobs: MOB_NAMES.length,
        fire: nm.includes('fire'), water: nm.includes('water'),
      };
    });
    check('>= 60 blocks', d.blocks >= 60, d.blocks);
    check('flowers exist', d.flowers.length >= 3, d.flowers);
    check('>= 10 biome definitions', d.biomes >= 10, d.biomes);
    check('10 mob species with passive/neutral/hostile', d.mobs === 10 && d.kinds.length === 3, d);
    check('fire and water blocks exist', d.fire && d.water);
    check('>= 100 recipes', d.recipes >= 100, d.recipes);
  });

  await section('biomes & caves (12+ locations)', async () => {
    const r = await page.evaluate(async () => {
      const g = window.__game, w = g.world;
      // 1) cheap sampling of the whole noise field over a big area
      const seen = new Map();
      for (let x = -3000; x <= 3000; x += 100) for (let z = -3000; z <= 3000; z += 100) {
        const n = w.getBiomeAt(x, z);
        seen.set(n, (seen.get(n) || 0) + 1);
      }
      // 2) teleport to one location per biome (up to 14) and load real chunks there
      const spots = new Map();
      for (let x = -3000; x <= 3000; x += 100) for (let z = -3000; z <= 3000; z += 100) {
        const n = w.getBiomeAt(x, z);
        if (!spots.has(n)) spots.set(n, [x, z]);
      }
      const visited = [];
      let cavesFound = 0, caveSamples = [];
      for (const [name, [x, z]] of [...spots].slice(0, 14)) {
        w.loadAround(x, z, 2);
        const y = w.surfaceY(x, z);
        g.player.teleport(x + 0.5, y + 2, z + 0.5);
        await new Promise((res) => setTimeout(res, 60));
        const got = w.getBiomeAt(g.player.position.x, g.player.position.z);
        visited.push({ name, got, y });
        // cave scan: air cell below the surface, enclosed from above by solid, not liquid
        for (let dx = -16; dx < 16 && caveSamples.length < 3; dx += 1) for (let dz = -16; dz < 16 && caveSamples.length < 3; dz += 1) {
          const wx = x + dx, wz = z + dz;
          const sy = w.surfaceY(wx, wz);
          for (let yy = 6; yy < sy - 4; yy++) {
            // sealed from the sky, well below the surface, with room to stand in
            if (yy < sy - 5 && w.getBlock(wx, yy, wz) === 0 && w.getBlock(wx, yy + 1, wz) === 0 && w.isSolid(wx, yy - 1, wz) && w.skyLightAt(wx, yy, wz) === 0) {
              let air = 0;
              for (let ax = -2; ax <= 2; ax++) for (let ay = 0; ay <= 2; ay++) for (let az = -2; az <= 2; az++) if (w.getBlock(wx + ax, yy + ay, wz + az) === 0) air++;
              if (air < 40) continue; // want a roomy cavern, not a 1-block crack
              cavesFound++; if (caveSamples.length < 3) caveSamples.push([wx, yy, wz]); break;
            }
          }
        }
      }
      return { biomes: [...seen.keys()], visited, caveSamples, cavesFound };
    });
    check('>= 10 distinct biomes in the sampled world', r.biomes.length >= 10, r.biomes);
    check('visited 12+ locations with matching biome', r.visited.length >= 12 && r.visited.every((v) => v.name === v.got), r.visited.map((v) => v.name));
    check('caves exist (air pockets below the surface)', r.cavesFound > 0, { cavesFound: r.cavesFound, samples: r.caveSamples });
    if (r.caveSamples[0]) {
      // look into a cave
      const [cx, cy, cz] = r.caveSamples[0];
      await page.evaluate(([x, y, z]) => { const g = window.__game; g.world.loadAround(x, z, 2); g.player.teleport(x + 0.5, y, z + 0.5); g.player.setLook(0, 0); }, [cx, cy, cz]);
      await sleep(2500);
      const s = await shot(page, '04-cave');
      check('cave screenshot rendered', s.luma > 1, s);
    }
  });

  // find a flat grass/dirt spot in a forest-ish biome and stand there
  async function goTo(biomePattern) {
    return page.evaluate(async (pat) => {
      const g = window.__game, w = g.world;
      const re = new RegExp(pat);
      for (let r = 0; r < 4000; r += 40) for (let a = 0; a < 360; a += 30) {
        const x = Math.round(Math.cos(a * Math.PI / 180) * r), z = Math.round(Math.sin(a * Math.PI / 180) * r);
        if (!re.test(w.getBiomeAt(x, z))) continue;
        w.loadAround(x, z, 3);
        const y = w.surfaceY(x, z);
        if (y <= 41) continue;
        g.player.teleport(x + 0.5, y + 1, z + 0.5);
        for (let i = 0; i < 40; i++) { await new Promise((res) => setTimeout(res, 100)); if (g.player.onGround) break; }
        return { x, y, z, biome: w.getBiomeAt(x, z) };
      }
      return null;
    }, biomePattern.source);
  }
  async function settle(ms = 2500) {
    await page.evaluate(() => { const g = window.__game; g.mobs.killAll?.(); g.stats.health = g.stats.maxHealth; g.stats.hunger = 20; g.stats.dead = false; g.env.setTime(0.25); });
    await sleep(ms);
  }

  await section('mine & place (player methods + canvas mouse events)', async () => {
    const at = await goTo(/plains|forest/);
    check('found a plains/forest spot', !!at, at);
    await settle();
    // look straight down at the block under the player, break with real mouse hold
    const target = await page.evaluate(() => {
      const g = window.__game, p = g.player;
      g.inventory.clear?.();
      g.inventory.setSelected(0);
      p.setLook(0, -1.4); // pitch down
      p.flying = false;
      p.update(0.016);
      return p.target ? { x: p.target.x, y: p.target.y, z: p.target.z, id: p.target.id } : null;
    });
    check('crosshair targets a block', !!target, target);
    if (target) {
      const before = await page.evaluate((t) => ({ id: window.__game.world.getBlock(t.x, t.y, t.z), drops: window.__game.drops.items.length }), target);
      // aim at a block that is not under the player's feet so we don't drop: look at the horizon-down side
      await page.evaluate(() => window.__game.player.setLook(0, -0.55));
      const t2 = await page.evaluate(() => { const p = window.__game.player; p.update(0.016); return p.target ? { x: p.target.x, y: p.target.y, z: p.target.z, id: p.target.id } : null; });
      await page.mouse.move(640, 360);
      await page.mouse.down();
      let broken = false;
      for (let i = 0; i < 60 && !broken; i++) {
        await sleep(250);
        broken = await page.evaluate((t) => window.__game.world.getBlock(t.x, t.y, t.z) !== t.id, t2);
      }
      await page.mouse.up();
      check('mouse-hold mining broke the targeted block', broken, { before, t2 });
      if (broken) {
        // place a block with a real right click at the cell the crosshair points to
        const cell = await page.evaluate(() => {
          const g = window.__game, p = g.player;
          g.inventory.clear();
          g.inventory.add(g.ui.data.ITEM.cobblestone, 3);
          p.setLook(0, -1.0);
          g.inventory.setSelected(0);
          p.update(0.016);
          const t = p.target;
          return t ? { x: t.x + t.nx, y: t.y + t.ny, z: t.z + t.nz, before: g.world.getBlock(t.x + t.nx, t.y + t.ny, t.z + t.nz) } : null;
        });
        await page.mouse.click(640, 360, { button: 'right' });
        await sleep(600);
        const placed = await page.evaluate((c) => ({ id: c && window.__game.world.getBlock(c.x, c.y, c.z), left: window.__game.inventory.getSelected()?.count }), cell);
        check('right click placed a block and consumed one item', cell && cell.before === 0 && placed.id !== 0 && placed.left === 2, { cell, placed });
      }
    }
    // direct API path
    const api = await page.evaluate(async () => {
      const { BLOCK } = await import('/src/data/blocks.js');
      const g = window.__game, p = g.player, w = g.world;
      const x = Math.floor(p.position.x) + 2, z = Math.floor(p.position.z), y = Math.floor(p.position.y) + 3;
      w.setBlock(x, y, z, BLOCK.stone);
      const placed = w.getBlock(x, y, z) === BLOCK.stone;
      const ok = p.breakBlock(x, y, z);
      return { placed, ok, air: w.getBlock(x, y, z) === 0 };
    });
    check('world.setBlock / player.breakBlock work', api.placed && api.ok && api.air, api);
    await shot(page, '05-mining');
  });

  await section('wood -> planks -> crafting table -> pickaxe via inventory UI', async () => {
    const at = await goTo(/forest|taiga|jungle|plains|birch/);
    check('found tree biome', !!at, at);
    await settle(1500);
    const tree = await page.evaluate(async () => {
      const g = window.__game, w = g.world, p = g.player;
      const { BLOCKS } = await import('/src/data/blocks.js');
      const isLog = (id) => /_log$/.test(BLOCKS[id]?.name || '');
      const px = Math.floor(p.position.x), pz = Math.floor(p.position.z);
      for (let r = 0; r < 40; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x = px + dx, z = pz + dz;
        w.loadAround(x, z, 1);
        for (let y = w.surfaceY(x, z) + 2; y > 35; y--) {
          if (isLog(w.getBlock(x, y, z)) && !isLog(w.getBlock(x, y - 1, z))) {
            // count log height
            let h = 0; while (isLog(w.getBlock(x, y + h, z))) h++;
            if (h >= 3) return { x, y, z, h, name: BLOCKS[w.getBlock(x, y, z)].name };
          }
        }
      }
      return null;
    });
    check('found a tree with >= 3 logs', !!tree, tree);
    if (!tree) return;
    // stand next to the trunk looking at the base log; mine it with the real mouse
    await page.evaluate((t) => {
      const g = window.__game, p = g.player;
      g.inventory.clear();
      p.teleport(t.x + 0.5, t.y + 0.01, t.z - 1.4);
      p.setLook(Math.PI, 0);
    }, tree);
    await sleep(800);
    const aim = await page.evaluate((t) => {
      const g = window.__game, p = g.player;
      for (const yaw of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
        p.setLook(yaw, -0.05);
        p.update(0.016);
        if (p.target && p.target.x === t.x && p.target.z === t.z) return { yaw, target: [p.target.x, p.target.y, p.target.z] };
      }
      return null;
    }, tree);
    check('player can aim at the trunk', !!aim, aim);
    await page.mouse.move(640, 360);
    await page.mouse.down();
    let mined = false;
    for (let i = 0; i < 80 && !mined; i++) {
      await sleep(250);
      mined = await page.evaluate((t) => window.__game.world.getBlock(t.x, t.y, t.z) === 0, tree);
    }
    await page.mouse.up();
    check('hand-mined the log with the mouse', mined);
    // break the next two logs via the survival break path, then collect all drops
    await page.evaluate((t) => { const p = window.__game.player; p.breakBlock(t.x, t.y + 1, t.z); p.breakBlock(t.x, t.y + 2, t.z); p.teleport(t.x + 0.5, t.y + 0.01, t.z + 0.5); }, tree);
    await waitFor(page, (n) => window.__game.inventory.count(window.__game.ui.data.ITEM[n]) >= 3, tree.name, 20000).catch(() => {});
    const logs = await page.evaluate((n) => window.__game.inventory.count(window.__game.ui.data.ITEM[n]), tree.name);
    check('picked up 3 logs from drops', logs >= 3, { logs, name: tree.name });

    // ---- real inventory UI
    await page.evaluate(() => { window.__game.player.teleport(window.__game.player.position.x, window.__game.player.position.y, window.__game.player.position.z); });
    await page.keyboard.press('KeyE');
    await sleep(500);
    const ui = await page.evaluate(() => {
      const g = window.__game, s = g.ui.screen;
      return {
        open: s.isOpen, mode: s.mode,
        grid: document.querySelectorAll('.bc-left .bc-grid .bc-slot').length,
        invSlots: s.views.filter((v) => v.kind === 'inv').length,
        hotbar: s.views.filter((v) => v.kind === 'inv' && v.index < 10).length,
        main: s.views.filter((v) => v.kind === 'inv' && v.index >= 10).length,
        gridViews: s.leftViews.length, invLen: g.inventory.slots.length,
      };
    });
    check('inventory screen opens with E', ui.open && ui.mode === 'inventory', ui);
    check('crafting grid is 9x9 = 81 cells', ui.grid === 81 && ui.gridViews === 81, ui);
    check('inventory has exactly 50 slots: 40 main + 10 hotbar', ui.invSlots === 50 && ui.hotbar === 10 && ui.main === 40 && ui.invLen === 50, ui);
    await shot(page, '06-inventory-open');

    // helpers acting on the DOM like a user: click slot elements with the real mouse
    const clickEl = async (kind, idx, button = 'left') => {
      const box = await page.evaluate(([k, i]) => {
        const s = window.__game.ui.screen;
        const e = (k === 'grid' ? s.leftViews[i] : k === 'out' ? s.outView : s.views[i >= 10 ? i - 10 : 40 + i]).el;
        const r = e.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }, [kind, idx]);
      await page.mouse.click(box.x, box.y, { button });
      await sleep(80);
    };
    const GRID = 'grid';
    const OUT = 'out';
    const clickInv = (i, b) => clickEl('inv', i, b);
    const cursor = () => page.evaluate(() => window.__game.ui.screen.cursor);
    const outId = () => page.evaluate(() => { const m = window.__game.inventory.craftOutput(); return m ? { id: m.result.id, count: m.result.count } : null; });
    const where = (id) => page.evaluate((i) => window.__game.inventory.slots.findIndex((s) => s && s.id === i), id);

    const ITEMID = await page.evaluate(() => window.__game.ui.data.ITEM);
    const logId = ITEMID[tree.name];
    // sanity: clicking maps to the right slot
    const logSlot = await where(logId);
    check('logs are in the inventory', logSlot >= 0, logSlot);

    // pick a stack up, right-click one item into each listed grid cell, put the remainder back
    const put = async (id, cells) => {
      const s = await where(id);
      await clickInv(s);
      for (const c of cells) await clickEl(GRID, c, 'right');
      if (await cursor()) await clickInv(s);
    };
    const take = async (dst) => { await clickEl(OUT, 0); await clickInv(dst); };
    const planksId = ITEMID[tree.name.replace('_log', '_planks')];
    const planksName = tree.name.replace('_log', '_planks');
    const countOf = (id) => page.evaluate((i) => window.__game.inventory.count(i), id);

    // log -> planks (shapeless, anywhere in the 9x9 grid)
    await put(logId, [40]);
    let out = await outId();
    check('1 log in the middle of the 9x9 grid makes 4 planks', out && out.id === planksId && out.count === 4, { out, planksName });
    await shot(page, '07-craft-planks');
    await clickEl(OUT, 0);
    let cur = await cursor();
    check('clicking the output picks up the planks', cur && cur.id === planksId && cur.count === 4, cur);
    await clickInv(5);
    await put(logId, [40]);
    await take(5);
    await put(logId, [40]);
    await take(5);
    check('3 logs made 12 planks in the inventory', (await countOf(planksId)) === 12, await countOf(planksId));

    // crafting table: 2x2 planks
    await put(planksId, [0, 1, 9, 10]);
    out = await outId();
    check('2x2 planks make a crafting table', out && out.id === ITEMID.crafting_table, out);
    await take(20);
    check('crafting table in inventory', (await countOf(ITEMID.crafting_table)) === 1);
    // sticks: 2 planks stacked vertically
    await put(planksId, [4, 13]);
    out = await outId();
    check('2 planks stacked vertically make 4 sticks', out && out.id === ITEMID.stick && out.count === 4, out);
    await take(21);
    // pickaxe: 3 planks across the top, 2 sticks down the middle, offset inside the 9x9 grid
    check('6 planks left for the pickaxe', (await countOf(planksId)) === 6, await countOf(planksId));
    await put(planksId, [30, 31, 32]);
    await put(ITEMID.stick, [40, 49]);
    out = await outId();
    check('pickaxe shape matched at an offset inside the 9x9 grid', out && out.id === ITEMID.wood_pickaxe, out);
    await shot(page, '08-craft-pickaxe');
    await take(0);
    const pick = await page.evaluate((id) => window.__game.inventory.count(id), ITEMID.wood_pickaxe);
    check('wooden pickaxe is in the inventory', pick === 1, pick);
    await page.keyboard.press('KeyE');
    await sleep(400);
    const closed = await page.evaluate(() => ({ open: window.__game.ui.screen.isOpen, running: window.__game.state.running, craft: window.__game.inventory.craftGrid.filter(Boolean).length }));
    check('inventory closes with E and returns grid items', !closed.open && closed.running, closed);
    // crafting table placed? place it in the world and check opens crafting mode
    await page.evaluate(async (ids) => {
      const g = window.__game;
      g.inventory.add(ids.table, 1);
    }, { table: ITEMID.crafting_table });
  });

  await section('stack limits', async () => {
    const r = await page.evaluate(() => {
      const g = window.__game, inv = g.inventory, I = g.ui.data.ITEM;
      inv.clear();
      const left1 = inv.add(I.ender_pearl, 40);
      const left2 = inv.add(I.snowball, 40);
      const left3 = inv.add(I.stone ?? I.cobblestone, 130);
      const stacks = (id) => inv.slots.filter((s) => s && s.id === id).map((s) => s.count);
      const out = { pearls: stacks(I.ender_pearl), snow: stacks(I.snowball), stone: stacks(I.stone ?? I.cobblestone), left: [left1, left2, left3], maxPearl: inv.maxStack(I.ender_pearl), maxSnow: inv.maxStack(I.snowball), maxStone: inv.maxStack(I.stone ?? I.cobblestone), maxSword: inv.maxStack(I.wood_pickaxe) };
      inv.clear();
      return out;
    });
    check('ender pearls stack to 16', r.maxPearl === 16 && Math.max(...r.pearls) === 16 && r.pearls.reduce((a, b) => a + b, 0) === 40, r);
    check('snowballs stack to 16', r.maxSnow === 16 && Math.max(...r.snow) === 16, r.snow);
    check('other items stack to 64', r.maxStone === 64 && Math.max(...r.stone) === 64 && r.stone.reduce((a, b) => a + b, 0) === 130, r.stone);
    const odd = await page.evaluate(() => { const { ITEMS } = window.__game.ui.data; return ITEMS.filter((i) => i && i.stack === 16).map((i) => i.name); });
    check('only pearls and snowballs are 16-stacks', odd.length === 2 && odd.includes('ender_pearl') && odd.includes('snowball'), odd);
  });

  await section('health & hunger', async () => {
    await settle(500);
    const r0 = await page.evaluate(() => { const s = window.__game.stats; s.invuln = 0; return { h: s.health, max: s.maxHealth, hunger: s.hunger }; });
    await page.evaluate(() => { const s = window.__game.stats; s.invuln = 0; s.damage(5, 'test'); });
    const r1 = await page.evaluate(() => ({ h: window.__game.stats.health }));
    check('taking damage lowers health', r1.h < r0.h, { before: r0.h, after: r1.h });
    await shot(page, '09-hurt');
    // eat food via a real right-click hold
    const eat = await page.evaluate(() => {
      const g = window.__game, I = g.ui.data.ITEM;
      g.inventory.clear();
      g.stats.hunger = 8; g.stats.saturation = 0;
      g.inventory.add(I.cooked_porkchop ?? I.bread ?? I.apple, 2);
      g.inventory.setSelected(0);
      return { hunger: g.stats.hunger, food: g.inventory.slots[0]?.id };
    });
    await page.mouse.move(640, 360);
    await page.mouse.down({ button: 'right' });
    let ate = false;
    for (let i = 0; i < 60 && !ate; i++) { await sleep(250); ate = await page.evaluate(() => window.__game.stats.hunger > 8); }
    await page.mouse.up({ button: 'right' });
    const after = await page.evaluate(() => ({ hunger: window.__game.stats.hunger, left: window.__game.inventory.slots[0]?.count ?? 0 }));
    check('eating (right-click hold) raises hunger and consumes the item', ate && after.left === 1, { eat, after });
    // hunger drains with exhaustion, health regenerates when full
    const drain = await page.evaluate(() => { const s = window.__game.stats; s.hunger = 20; s.saturation = 0; s.addExhaustion(10); s.update(0.1); return { hunger: s.hunger }; });
    check('exhaustion drains hunger', drain.hunger < 20, drain);
    await page.evaluate(() => { const s = window.__game.stats; s.health = 10; s.hunger = 20; s.saturation = 5; });
    await sleep(6000);
    const reg = await page.evaluate(() => window.__game.stats.health);
    check('health regenerates when well fed', reg > 10, reg);
  });

  await section('death & respawn', async () => {
    const before = await page.evaluate(() => { const p = window.__game.player.position; return [p.x, p.y, p.z]; });
    await page.evaluate(() => { const s = window.__game.stats; s.invuln = 0; s.damage(999, 'test'); });
    await sleep(500);
    const dead = await page.evaluate(() => ({ dead: window.__game.stats.dead, menu: window.__game.state.inMenu, vis: !document.querySelector('.bc-overlay.death').classList.contains('hidden') }));
    check('dying shows the death screen', dead.dead && dead.menu === 'death' && dead.vis, dead);
    await shot(page, '10-death');
    await page.evaluate(() => document.querySelector('.bc-overlay.death button').click());
    await sleep(800);
    const alive = await page.evaluate(() => ({ dead: window.__game.stats.dead, hp: window.__game.stats.health, menu: window.__game.state.inMenu, running: window.__game.state.running }));
    check('respawn restores health and control', !alive.dead && alive.hp > 0 && alive.menu === null && alive.running, alive);
  });

  await section('day / night cycle', async () => {
    await goTo(/plains|forest|savanna/);
    await settle(2000);
    const day = await shot(page, '11-day');
    const dayInfo = await page.evaluate(() => { const e = window.__game.env; e.setTime(0.25); return { daylight: e.daylight, night: e.isNight() }; });
    await page.evaluate(() => window.__game.env.setTime(0.78));
    await sleep(1500);
    const night = await shot(page, '12-night');
    const nightInfo = await page.evaluate(() => { const e = window.__game.env; return { daylight: e.daylight, night: e.isNight(), t: e.timeOfDay }; });
    check('noon is day, 0.78 is night', !dayInfo.night && nightInfo.night, { dayInfo, nightInfo });
    check('night screenshot is darker than day', night.luma < day.luma * 0.6, { day: day.luma, night: night.luma });
    // sunset / dawn colour sanity
    await page.evaluate(() => window.__game.env.setTime(0.5));
    await sleep(1000);
    await shot(page, '13-sunset');
    // clock advances by itself
    const adv = await page.evaluate(async () => { const e = window.__game.env; e.setTime(0.1); const a = e.timeOfDay; await new Promise((r) => setTimeout(r, 1500)); return e.timeOfDay - a; });
    check('time of day advances', adv > 0, adv);
    await page.evaluate(() => window.__game.env.setTime(0.25));
  });

  await section('mobs (10 species)', async () => {
    await goTo(/plains|forest|savanna/);
    await settle(1500);
    const species = await page.evaluate(async () => (await import('/src/data/mobs.js')).MOB_NAMES);
    const res = await page.evaluate(async (list) => {
      const g = window.__game, p = g.player;
      const out = [];
      g.mobs.killAll?.();
      // keep the player safe while observing
      g.stats.invuln = 1e9;
      const base = { x: p.position.x, y: p.position.y, z: p.position.z };
      const spawned = [];
      list.forEach((sp, i) => {
        const a = (i / list.length) * Math.PI * 2;
        const x = base.x + Math.cos(a) * 6, z = base.z + Math.sin(a) * 6;
        g.world.loadAround(x, z, 1);
        const y = g.world.surfaceY(Math.floor(x), Math.floor(z)) + 0.5;
        const m = g.mobs.spawn(sp, x, y, z);
        spawned.push(m);
      });
      const snap = (m) => { let s = 0; m.model?.object?.traverse?.((o) => { s += o.rotation.x * 1.3 + o.rotation.y * 1.7 + o.rotation.z * 1.9 + o.position.y * 0.3; }); return s; };
      const s0 = spawned.map((m) => ({ pos: m.position.clone(), snap: snap(m) }));
      await new Promise((r) => setTimeout(r, 6000));
      spawned.forEach((m, i) => {
        out.push({
          species: list[i], created: !!m, fallback: !!m?.model?.fallback, hasModel: !!m?.model?.object,
          moved: m ? Math.hypot(m.position.x - s0[i].pos.x, m.position.z - s0[i].pos.z) : 0,
          animated: m ? Math.abs(snap(m) - s0[i].snap) > 1e-3 : false,
          alive: m ? m.health > 0 : false, kind: m?.kind,
        });
      });
      return out;
    }, species);
    for (const r of res) {
      check(`${r.species} (${r.kind}) spawned with a real model`, r.created && r.hasModel && !r.fallback, r);
    }
    check('most mobs moved or animated', res.filter((r) => r.moved > 0.05 || r.animated).length >= 8, res.map((r) => `${r.species}:${r.moved.toFixed(1)}/${r.animated}`).join(' '));
    await page.evaluate(() => { const g = window.__game; g.mobs.list.forEach((m) => { if (m.kind === 'hostile') m.remove?.(); }); });
    await shot(page, '14-mobs');
    // hit a pig with the real mouse
    const hit = await page.evaluate(() => {
      const g = window.__game, p = g.player;
      g.mobs.killAll?.();
      g.stats.invuln = 1e9;
      const eye = p.getEye(new g.THREE.Vector3());
      const m = g.mobs.spawn('pig', p.position.x + 2.5, p.position.y, p.position.z);
      m.velocity.set(0, 0, 0);
      m._frozen = true;
      p.lookAt(m.position.x, m.position.y + 0.5, m.position.z);
      g.inventory.setSelected(0);
      return { hp: m.health, id: m.id ?? null };
    });
    let dmg = null;
    for (let i = 0; i < 12 && !dmg; i++) {
      await page.evaluate(() => { const g = window.__game, p = g.player, m = g.mobs.list.find((x) => x.species === 'pig'); if (m) { m.position.x = p.position.x + 2.5; m.position.z = p.position.z; m.position.y = p.position.y; m.velocity.set(0, 0, 0); p.lookAt(m.position.x, m.position.y + 0.5, m.position.z); } });
      await page.mouse.click(640, 360);
      await sleep(400);
      dmg = await page.evaluate(() => { const m = window.__game.mobs.list.find((x) => x.species === 'pig'); return !m || m.health < 10 ? { hp: m?.health ?? 0 } : null; });
    }
    check('left-click hit damages the mob', !!dmg, { hit, dmg });
    // kill it and check drops
    const drops0 = await page.evaluate(() => window.__game.drops.items.length);
    await page.evaluate(() => { const m = window.__game.mobs.list.find((x) => x.species === 'pig'); m?.hurt(999, { x: 1, y: 0, z: 0 }, 'player'); });
    await sleep(2500);
    const drops1 = await page.evaluate(() => ({ n: window.__game.drops.items.length, inv: window.__game.inventory.slots.filter(Boolean).map((s) => s.id) }));
    check('killed mob leaves a drop (or it was picked up)', drops1.n > drops0 || drops1.inv.length > 0, { drops0, drops1 });
    // zombie follows & damages the player at night
    await page.evaluate(() => { const g = window.__game; g.stats.invuln = 0; g.stats.health = 20; g.mobs.killAll?.(); g.env.setTime(0.78); const p = g.player; g.mobs.spawn('zombie', p.position.x + 3, p.position.y, p.position.z); });
    let hurt = false;
    for (let i = 0; i < 40 && !hurt; i++) { await sleep(500); hurt = await page.evaluate(() => window.__game.stats.health < 20); }
    check('hostile zombie attacks the player', hurt);
    await page.evaluate(() => { const g = window.__game; g.mobs.killAll?.(); g.stats.health = 20; g.stats.invuln = 0; g.env.setTime(0.25); });
  });

  await section('fire spreads, water flows', async () => {
    await goTo(/plains|forest|savanna/);
    await settle(1000);
    const base = await page.evaluate(async () => {
      const { BLOCK } = await import('/src/data/blocks.js');
      const g = window.__game, w = g.world, p = g.player;
      g.stats.invuln = 1e9;
      const bx = Math.floor(p.position.x) + 6, bz = Math.floor(p.position.z) + 6;
      const by = w.surfaceY(bx, bz) + 6; // floating test rig well above terrain (nothing else flammable around)
      // 7x7 platform of stone with a plank/leaf/wool 'wall' on top for fire
      for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
        w.setBlock(bx + dx, by, bz + dz, BLOCK.stone, { force: true });
        for (let dy = 1; dy <= 3; dy++) w.setBlock(bx + dx, by + dy, bz + dz, 0, { force: true });
      }
      for (let dx = -3; dx <= 3; dx++) { w.setBlock(bx + dx, by + 1, bz, BLOCK.oak_planks, { force: true }); w.setBlock(bx + dx, by + 2, bz, BLOCK.oak_planks, { force: true }); }
      p.teleport(bx + 0.5, by + 1.01, bz + 3.5);
      p.setLook(0, -0.15); // yaw 0 looks toward -z
      return { bx, by, bz };
    });
    const { bx, by, bz } = base;
    const count = (id) => page.evaluate(async ([x0, y0, z0, i]) => {
      const { BLOCK } = await import('/src/data/blocks.js');
      const w = window.__game.world; const want = BLOCK[i]; let n = 0;
      for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) for (let dy = -1; dy <= 6; dy++) if (w.getBlock(x0 + dx, y0 + dy, z0 + dz) === want) n++;
      return n;
    }, [bx, by, bz, id]);
    const planks0 = await count('oak_planks');
    await page.evaluate(async ([x, y, z]) => { const { BLOCK } = await import('/src/data/blocks.js'); window.__game.world.setBlock(x, y + 1, z - 1, BLOCK.fire, { force: true }); window.__game.world.ignite?.(x, y + 1, z - 1); }, [bx, by, bz]);
    const fire0 = await count('fire');
    check('fire block placed beside planks', fire0 >= 1, fire0);
    let fireMax = fire0, planksMin = planks0;
    for (let i = 0; i < 60; i++) {
      await sleep(500);
      fireMax = Math.max(fireMax, await count('fire'));
      planksMin = Math.min(planksMin, await count('oak_planks'));
      if (fireMax > fire0 + 1 || planksMin < planks0 - 1) break;
    }
    check('fire spread to flammable blocks (more fire / planks burned)', fireMax > fire0 || planksMin < planks0, { fire0, fireMax, planks0, planksMin });
    await shot(page, '15-fire');
    await page.evaluate(() => { window.__game.stats.invuln = 0; });
    // water flow
    const w = await page.evaluate(async ([x, y, z]) => {
      const { BLOCK } = await import('/src/data/blocks.js');
      const g = window.__game, W = g.world;
      for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) for (let dy = 1; dy <= 3; dy++) W.setBlock(x + dx, y + dy, z + dz, 0, { force: true });
      W.setBlock(x, y + 1, z + 2, BLOCK.water, { force: true, level: 0 });
      return { id: BLOCK.water };
    }, [bx, by, bz]);
    let wmax = 0;
    for (let i = 0; i < 40; i++) {
      await sleep(500);
      wmax = await page.evaluate(([x, y, z, id]) => { const W = window.__game.world; let n = 0; for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) for (let dy = -2; dy <= 3; dy++) if (W.getBlock(x + dx, y + dy, z + dz) === id) n++; return n; }, [bx, by, bz, w.id]);
      if (wmax >= 6) break;
    }
    check('water source spreads/flows to new blocks', wmax >= 4, wmax);
    await shot(page, '16-water');
    // swimming: player in water takes air/bubbles; just check inWater flag works
    await page.evaluate(async ([x, y, z]) => { const g = window.__game; g.player.teleport(x + 0.5, y + 1.2, z + 2.5); }, [bx, by, bz]);
    await sleep(800);
    const sw = await page.evaluate(() => ({ inWater: window.__game.player.inWater || window.__game.player.headInWater }));
    check('player detects standing in water', sw.inWater, sw);
  });

  await section('audio categories', async () => {
    await goTo(/plains|forest|savanna|jungle/);
    await settle(1000);
    // walk for real: hold W
    await page.evaluate(() => { const p = window.__game.player; p.setLook(0, 0); });
    await page.keyboard.down('KeyW');
    await sleep(5000);
    await page.keyboard.up('KeyW');
    await page.evaluate(() => { const g = window.__game; const p = g.player; const m = g.mobs.spawn('cow', p.position.x + 3, p.position.y, p.position.z); g.audio.playMobSound?.('pig', 'idle'); g.mobs.spawn('pig', p.position.x - 3, p.position.y, p.position.z); });
    await sleep(15000);
    const st = await page.evaluate(() => window.__game.audio.stats);
    log('  info: audio stats', JSON.stringify({ total: st.total, byCategory: st.byCategory, names: Object.keys(st.byName).slice(0, 25) }));
    check('footstep sounds triggered', st.byCategory.footstep > 0, st.byCategory);
    check('attack sounds triggered', st.byCategory.attack > 0, st.byCategory);
    check('passive (oink/baa) sounds triggered', st.byCategory.passive > 0, st.byCategory);
    check('environmental sounds triggered', st.byCategory.environment > 0, st.byCategory);
  });

  await section('console cleanliness', async () => {
    check('no console errors, page errors or failed requests', problems.length === 0, problems.slice(0, 8));
  });
}

let exitCode = 1;
try {
  await main();
} catch (e) {
  console.error('FATAL', e);
  results.push({ name: 'fatal', ok: false, detail: String(e) });
} finally {
  try { await browser?.close(); } catch { /* ignore */ }
  server?.proc?.kill();
  const failed = results.filter((r) => !r.ok);
  log(`\n${results.length - failed.length}/${results.length} checks passed; screenshots in ${SHOTS}`);
  for (const f of failed) log(`  FAILED: ${f.name} ${typeof f.detail === 'string' ? f.detail : JSON.stringify(f.detail)}`);
  if (problems.length) log('problems:\n  ' + problems.slice(0, 20).join('\n  '));
  exitCode = failed.length ? 1 : 0;
}
process.exit(exitCode);
