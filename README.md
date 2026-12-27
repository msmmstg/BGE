# BlockCraft

A Minecraft-style voxel survival game that runs in the browser (Vite + three.js, no other runtime dependencies). One block is 1 m × 1 m × 1 m. The world is infinite and procedurally generated; all textures and sounds are generated in code (16×16 nearest-neighbour pixel art, WebAudio synthesis), so there are no asset files.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
```

## Website

`site/` holds the landing page; `npm run build:site` builds it to `dist-site/` with the playable game at `/play/`. `.github/workflows/pages.yml` deploys it to GitHub Pages on pushes to `main` (enable it under Settings → Pages → Source: GitHub Actions).

Other scripts: `npm run build` / `npm run preview` (production build), `npm run check:data` (registry sanity checks), `npm run test:smoke` (end-to-end test, see below).

Query parameters: `?seed=123`, `?time=0.25`, `?rd=6` (render distance in chunks), `?debug` (F3 overlay), `?fly`, `?nostart` (skip the start screen). `window.__game` exposes the game object for debugging.

## Controls

| Input | Action |
| --- | --- |
| Click | Start / capture the mouse |
| W A S D, Space, Shift | Move, jump / swim up, sneak |
| Ctrl or double-tap W | Sprint |
| Left mouse (hold) | Mine blocks / attack |
| Right mouse | Place block / use item / eat (hold) |
| 1–9, 0 or wheel | Select hotbar slot |
| E | Inventory + 9×9 crafting (Esc or E closes) |
| Q (Shift/Ctrl+Q) | Drop item (stack) |
| F | Toggle flight |
| F3 | Debug overlay |
| Esc | Pause menu (render distance, volume) |

## Features

- **Infinite procedural world** streamed in 16×16 chunks (128 high, sea level 40) with worker-thread generation, ambient-occlusion lighting, sky/block light and fog.
- **16 biomes** (plains, forest, birch forest, taiga, snowy tundra, desert, savanna, jungle, swamp, mountains, oceans, …), **trees**, **flowers**, **caves** and ore veins, **water** and lava that flow, **fire** that spreads over flammable blocks.
- **99 blocks**, 175 items, 155 recipes.
- **Day/night cycle** (10-minute day) with sun, moon, stars, clouds and optional rain.
- **Mobs** – passive: pig, sheep, cow, chicken; neutral: wolf, enderman; hostile: zombie, skeleton, creeper, spider. Pathing, knockback, ranged attacks, explosions, drops.
- **Health and hunger**: hearts, drumsticks, exhaustion, regeneration, starvation, drowning, fall/fire/lava damage, death screen and respawn.
- **Inventory**: 50 slots (40 main + 10 hotbar); stacks of 64, except ender pearls and snowballs (16) and tools (1). Drag, split, shift-click, tooltips.
- **Crafting**: a 9×9 (81-cell) grid with shaped recipes that match anywhere on the grid, plus shapeless recipes; crafting table, furnace and chest screens.
- **Sound** (all synthesized): footsteps per material, attack/hurt sounds, passive animal voices (oinks, baas, moos, clucks), and environmental ambience (wind, water, cave drones, birds, crickets, fire, rain).
- Software-rendering safeguard: on SwiftShader/llvmpipe the default render distance is capped at 3 chunks.

## Project layout

```
index.html, src/main.js, src/game.js   boot, system order, main loop
src/data/        block / item / mob registries
src/world/       noise, biomes, generator, lighting, mesher, simulation (fluids/fire), environment (sky)
src/player/      physics, controls, mining, placing, combat
src/inventory/   inventory, recipes, crafting, smelting
src/stats/       health / hunger
src/items/       dropped item entities
src/mobs/        mob AI, spawner, projectiles, explosions
src/models/      mob / held-item / particle models
src/textures/    procedural 16×16 texture atlas and icons
src/audio/       WebAudio synthesizer and ambience
src/ui/          HUD, menus, inventory / crafting screens
tests/smoke.mjs  end-to-end test (puppeteer-core + headless Chrome)
scripts/         data / recipe validators
ARCHITECTURE.md  system contracts
```

## Tests

```bash
npm run test:smoke
```

Starts its own Vite dev server on a free port and drives headless Chrome (`/usr/local/bin/google-chrome`, override with `CHROME_PATH`) with software GL. It checks: a clean console, the start screen / pause / inventory flow, chunk streaming, ≥10 biomes across 12+ teleport locations, caves, mining and placing with real mouse events, wood → planks → crafting table → pickaxe through the real 9×9 inventory UI, 50-slot inventory and stack limits, eating, damage, death and respawn, day/night, all 10 mob species (movement, combat, drops), fire spread, water flow and the four audio categories. Screenshots go to `/tmp/debugger-shots/` (`SHOTS=dir` to change). Takes about 4–5 minutes under software rendering.
