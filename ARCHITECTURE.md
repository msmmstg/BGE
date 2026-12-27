# BlockCraft — architecture & contracts

A Minecraft-like voxel survival game that runs in the browser (Vite + three.js, no other runtime deps).
`npm run dev` → http://localhost:5173. 1 block = 1 m × 1 m × 1 m. Y is up.

## Team (sub-agents) and file ownership
Only edit files you own. Anything outside your area: ask the Conductor (or add a clearly-named method on *your* module and document it here under "Contracts").

| Role | Owns | Delivers |
|---|---|---|
| **Conductor** | `src/data/*`, `src/main.js`, `src/game.js`, `index.html`, `src/style.css`, `ARCHITECTURE.md`, `scripts/` | contracts, integration, release |
| **Major coder** | `src/world/**`, `src/player/**` | infinite procedural world, biomes, caves, trees, flowers, water, fire, lighting, day/night, player physics + mining/placing/attacking |
| **Minor coder 1** | `src/inventory/**`, `src/items/**`, `src/stats/**`, `src/ui/**` | inventory (50 slots), 9×9 crafting + recipes, dropped items, health/hunger, all HUD/menus |
| **Minor coder 2** | `src/mobs/**`, `src/audio/**` | mob AI + spawning (passive/neutral/hostile), procedural WebAudio sound |
| **Texturer** | `src/textures/**` | 16×16 procedural pixel-art textures for every block + item, atlas, item icons |
| **Modeler** | `src/models/**` | mob models + their 16×16 skins + animation, dropped-item meshes, held item, break-crack overlay |
| **Debugger** | `tests/**`, `scripts/*smoke*` (+ fixes anywhere, coordinated) | headless-Chrome smoke tests, bug triage and fixes |

## Hard requirements (from the brief)
- Infinite procedural world of blocks; trees, caves, **60+ blocks** (we ship ~100, see `src/data/blocks.js`), flowers, fire, water, day/night cycle, **10+ biomes**, mobs (passive/neutral/hostile), health + hunger.
- Inventory: **50 slots = 40 main + 10 hotbar**. Stacks of **64**, except **ender pearls and snowballs = 16** (tools/buckets etc. = 1). Already encoded in `src/data/items.js`.
- Crafting is a **9×9 grid** (81 cells) + output slot. Shaped recipes may be any size up to 9×9 and match anywhere in the grid (trim to bounding box); also shapeless recipes.
- Sounds: footsteps, attack, passive (oink/baa/moo/cluck…), environmental (wind, water, fire crackle, cave drips, birds by day, crickets by night, thunder/rain optional). All synthesized with WebAudio — no audio files.
- Textures: **16×16 pixels, nearest-neighbour, no blur/mipmaps** anywhere (`NearestFilter`, `generateMipmaps=false`, canvas `imageSmoothingEnabled=false`, CSS `image-rendering: pixelated`).
- Mob textures are also 16×16 (one 16×16 texture per body part face-set).

## Game object (`src/game.js`)
`game = { THREE, renderer, scene, camera, events, textures, models, inventory, stats, env, world, player, drops, mobs, audio, ui, dom, state }`.
- `game.state`: `{ running (pointer locked & not in a menu), paused, inMenu: null|'inventory'|'crafting'|'pause'|'death', time (s since start) }`.
- Each system is a class `new X(game)` created in this order: **Textures, Models, Inventory, Stats, Environment, World, Player, Drops, Mobs, AudioSystem, UI**. Constructors must not touch systems created later; use `init()` (called for all after construction, may be async) for cross-system wiring. `update(dt)` is called every frame in the same order while not paused (UI.update always runs). `dispose()` optional.
- `game.events` is a bus (`on/off/emit`). Standard events (payload):
  - `blockBroken {x,y,z,id,byPlayer}`, `blockPlaced {x,y,z,id}`, `blockChanged {x,y,z,id,old}` (any change, incl. fire/water)
  - `footstep {material, pos:{x,y,z}, sprint}` (emitted by Player; audio listens)
  - `playerHurt {amount, source}`, `playerHeal {amount}`, `playerDeath {source}`, `playerRespawn {}`
  - `attack {attacker:'player'|species, target:'player'|mob, damage}`, `mobHurt {mob,amount}`, `mobDeath {mob}`, `mobSound {species, type}`
  - `itemPickup {itemId,count}`, `eat {itemId}`, `inventoryChanged {}`, `selectedSlotChanged {slot}`
  - `explosion {x,y,z,radius}`, `fireStarted {x,y,z}`, `splash {pos}`

## Contracts

### Textures (`src/textures/index.js`, `class Textures`)
- `atlas: THREE.Texture` (NearestFilter, no mipmaps, sRGB) containing **every** key in `BLOCK_TEXTURE_KEYS` and `ITEM_TEXTURE_KEYS` plus extra keys (`crack_0..9`, `particle_*`, `sun`, `moon`, `cloud`, `water`, `lava`, `fire`).
- `uv(key) → {u0,v0,u1,v1}` (inset by a tiny epsilon to avoid bleeding), `blockFaceUV(blockId, face) → uv` where face ∈ `'top'|'side'|'bottom'`.
- `atlasSize`, `tile = 16`.
- `keyCanvas(key) → HTMLCanvasElement(16×16)`.
- `itemIcon(itemId) → HTMLCanvasElement` (pixelated 16×16; block items are a tiny isometric cube, flat items are the sprite). `itemIconURL(itemId) → dataURL` (cached).
- Animated water/lava/fire frames may be exposed as `animatedKeys` + `update(dt)` (optional).
- Textures must be handcrafted-looking pixel art generated procedurally with a seeded RNG (stable across reloads). Distinct, recognisable per block (ores = stone + coloured specks, logs have rings/bark, leaves transparent holes, flowers on transparent bg, etc.).

### Models (`src/models/index.js`, `class Models`)
- `createMob(species) → MobModel`: `{ object: THREE.Group (origin at feet, +Z forward), height, setState({speed, attacking, hurt, dying, sleeping, charge /*creeper fuse 0..1*/, aim}), update(dt), dispose() }`. All 10 species in `src/data/mobs.js`, built from boxes, 16×16 nearest textures per part, simple walk/idle/attack animations (legs/arms swing, head look via `lookAt(yawOffset, pitch)`), hurt-flash tint.
- `createDropMesh(itemId) → THREE.Object3D` (small spinning-ready 3D item: extruded 16×16 sprite or mini cube for block items; ~0.25 m).
- `createHeldItem(itemId) → THREE.Object3D` for first-person hand view (positioned relative to camera; Player attaches to `camera`) plus `swing()` animation helper: `heldItem.userData.swing()`.
- `createCrackMesh() → { mesh, setStage(0..9|-1), setBlock(x,y,z) }` break overlay (cube slightly bigger than a block).
- `createParticleBurst(blockId or itemId, pos) → { object, update(dt) → alive }` block-break particles (small textured quads/cubes sampled from the block texture).

### World (`src/world/index.js`, `class World`) — **Major**
Constants exported from `src/world/constants.js`: `CHUNK_SIZE=16`, `WORLD_HEIGHT=128`, `SEA_LEVEL=40`, `RENDER_DISTANCE` (chunks, default 6, adjustable `world.setRenderDistance(n)`).
- `getBlock(x,y,z) → id` (0 = air; out-of-range y → 0 above / bedrock below; unloaded chunk → generate-on-demand or 0).
- `setBlock(x,y,z,id, {silent})` → remeshes affected chunks, emits `blockChanged`.
- `isSolid(x,y,z)`, `isLiquid`, `getBiomeAt(x,z) → biome name`, `getBiome(x,z) → biome object`, `surfaceY(x,z)`, `isLoaded(x,z)`.
- `raycast(origin:Vector3, dir:Vector3, maxDist) → null | {x,y,z,id,nx,ny,nz,dist}` (voxel DDA; ignores air; `opts.liquids` to hit fluids).
- `getLight(x,y,z) → 0..15` (combined, with sky light scaled by `game.env`), `skyLightAt`, used by mobs for spawning (hostile spawn needs light ≤ 7 or night + dark).
- `collideAABB(min, max) → boolean` helper; `inWater(pos)`, `inLava(pos)`, `onFire` helpers for entities.
- `update(dt)` streams chunks around `game.player.position` (generate/mesh with a per-frame time budget, optionally in workers), ticks fluids, fire spread/burnout, falling sand/gravel, saplings/crops not required.
- Fluid: water flows (source + decay 7), lava flows slower; water + lava → obsidian/cobblestone. Water renders translucent with animated texture; underwater tint.
- Fire: placed with flint and steel (`world.ignite(x,y,z)`), spreads to flammable blocks (see `flammable`), burns out, lava ignites neighbours, rain optional. Fire emits light + damages entities inside (`fireDamage`).
- Biomes (≥ 12): `plains, forest, birch_forest, taiga, snowy_tundra, desert, savanna, jungle, swamp, mountains, badlands, mushroom_fields, ocean, beach, river(optional)`. Each biome has surface/filler blocks, tree set, flower set, grass tint (via baked vertex colour), temperature/humidity, mob-friendly flag.
- Terrain: seeded value/simplex noise with continentalness + erosion + temperature + humidity → biome map; 3D noise "cheese" + spaghetti caves (some cave mouths open to the surface), lava lakes at low Y, ores by depth (coal common, iron mid, gold/redstone/lapis/diamond deep, emerald in mountains, copper), bedrock at y=0, gravel/clay patches, stone variants (andesite/granite/diorite blobs).
- Decoration: trees per biome (oak, birch, spruce, jungle tall, acacia, dark oak in forest), cacti, sugar cane near water, mushrooms, flowers (all 10 flower blocks + sunflower), tall grass, ferns, dead bushes, pumpkins/melons, mushroom-field mushrooms, snow layers on tundra (use snow_block surface).
- Meshing: per-chunk, culled faces, greedy not required, vertex colours for ambient occlusion + light + biome tint, separate transparent (leaves/glass/water) mesh. Texture from `game.textures`.
- Light: sky light + block light (torch, lava, fire, glowstone) flood fill; caves must be dark, torches must light them.
- Persistence is optional (not required).

### Environment (`src/world/environment.js`, `class Environment`) — **Major**
- `timeOfDay` in [0,1): 0 = sunrise, 0.25 = noon, 0.5 = sunset, 0.75 = midnight. Full day = `DAY_LENGTH` seconds (default 600). `setTime(t)`, `isNight()`, `daylight` (0..1 smooth), `skyColor`, fog tinted by it. Sun & moon sprites (textures `sun`, `moon`), stars at night, clouds, optional rain/weather. Starts at morning.

### Player (`src/player/index.js`, `class Player`) — **Major**
- `position` (feet, Vector3), `velocity`, `yaw`, `pitch`, `eyeHeight=1.62`, body AABB 0.6×1.8, `onGround`, `inWater`, `sprinting`, `sneaking`, `flying` (debug fly toggle on `F`, off by default → survival).
- Controls: pointer lock; WASD, Space jump, Shift sneak, Ctrl/double-W sprint, mouse look; LMB hold = mine (with crack stages; time = hardness / tool speed, tier rules; drops via `game.drops`) or attack mob in reach; RMB = place block / use item (eat food, flint & steel, buckets, throw snowball/ender pearl, open crafting table); MMB pick block optional; 1–9,0 / wheel select hotbar slot (10 hotbar slots → keys `1..9,0`); `E` inventory, `Esc` pause, `Q` drop item. Reach 5 m. Tool durability decreases (`slot.damage`).
- Physics: gravity, fall damage (`game.stats.damage`), swimming, ladder-free; step-up not required. Pushed by `knockback(vec3)`. `teleport(x,y,z)`. `respawn()` (spawn point = first safe surface near origin).
- Emits `footstep`, `blockBroken/Placed`, `attack`; calls `game.mobs.raycast(origin, dir, range)` for hits and `mob.hurt(dmg, dir, 'player')`.
- Camera: PerspectiveCamera FOV 75 (sprint widens), bobbing optional, held item in view.

### Inventory (`src/inventory/index.js`, `class Inventory`) — **Minor 1**
- `slots`: array of **50** `{id,count,damage?}|null`. Index 0–9 hotbar, 10–49 main (40). `selected` (0–9), `getSelected()`, `setSelected(i)`.
- `add(itemId,count)` → leftover (fills partial stacks then empty, hotbar first), `remove(itemId,count)→bool`, `count(itemId)`, `has`, `takeFromSlot(i,n)`, `damageSelected(n)` (tool wear / break), `consumeSelected(1)`.
- `maxStack(id)` from `ITEMS[id].stack` (64, or 16 for ender_pearl/snowball, 1 for tools).
- Emits `inventoryChanged`, `selectedSlotChanged`. Starting inventory: empty (survival).
- `src/inventory/crafting.js`: `RECIPES`, `matchRecipe(grid /* 81 slot array row-major 9x9 */) → {recipe, result:{id,count}} | null`, `consumeIngredients(grid)`. ≥ 150 recipes: planks/sticks/crafting table, all tools ×5 tiers, torches, furnace, chest, doors-not-needed, wool, blocks ↔ ingots, bricks, glass via smelting alternative (see below), food (bread, cookie, stew…), bucket, shears, flint&steel, bow/arrow, TNT, bookshelf, hay bale, etc.
- Smelting: since there's no furnace GUI requirement, crafting grid recipes tagged `needs: 'furnace'` may be provided by adjacent… **simplified**: a furnace block opens the same 9×9 UI in "smelting" mode where a single input + any fuel (coal/planks/stick/log) yields results instantly-ish (progress bar). Recipes in `SMELTING`. (Cook meat, smelt ores, sand→glass, clay→brick, logs→charcoal, cobble→stone).

### Drops (`src/items/drops.js`, `class Drops`) — **Minor 1**
- `spawn(itemId, count, pos:{x,y,z}, vel?)`, `update(dt)` physics (gravity, world collisions via `game.world`), spin/bob via `game.models.createDropMesh`, magnet to player within 1.5 m, pickup into inventory (`itemPickup`), despawn after 5 min, merge nearby stacks. `dropFromBlock(blockId, x,y,z, toolItem)` implements block drop rules from `blocks.js` (incl. leaves → sticks/apples random, tool tier requirements, gravel→flint chance, etc.).

### Stats (`src/stats/index.js`, `class Stats`) — **Minor 1**
- `health` (0–20, 10 hearts), `hunger` (0–20), `saturation`, `exhaustion`. `damage(amount, source)` (invulnerability frames 0.5 s, emits `playerHurt`, death → `playerDeath`), `heal(n)`, `eat(itemId)`, `update(dt)` (hunger drains with exhaustion from sprint/jump/mining/regeneration rules like Minecraft: regen when hunger ≥ 18, starvation damage at 0, no sprint when hunger ≤ 6), fire/lava/drowning/cactus/fall handled by Player/World calling `damage`. Air supply for drowning (`air` 0–10).
- Death screen → respawn (inventory dropped at death location or kept; choose "drop").

### UI (`src/ui/index.js`, `class UI`) — **Minor 1**
- Crosshair, hotbar (10 slots, selected highlight, item icons from `game.textures.itemIcon`, counts, durability bar), hearts + hunger drumsticks (pixel-art, flash on damage), air bubbles when underwater, XP not needed, debug overlay (F3: xyz, biome, fps, chunk count, time), damage vignette, underwater tint, pause menu (resume, render distance slider, volume slider, seed display), start screen ("Click to play" + controls help), death screen, inventory screen (E): 40 main + 10 hotbar grid with click/shift-click/drag/split (right-click)/hover tooltip, **crafting screen with 9×9 grid + output** (opens with `E` as a combined view or via crafting table right-click; the 9×9 grid is always available in the inventory screen), furnace screen. Mouse-pointer released while any menu open; re-lock on close. Block-name tooltip on hotbar switch. All icons `image-rendering: pixelated`.

### Mobs (`src/mobs/index.js`, `class Mobs`) — **Minor 2**
- `list`, `spawn(species, x,y,z) → Mob`, `raycast(origin, dir, range) → {mob, dist}|null`, `update(dt)` (spawn/despawn rings around the player: passive by day on grass in daylight, hostile at night or in dark caves (light ≤ 7), neutral by biome; caps per kind; despawn beyond ~80 m), `damageInRadius`, `killAll()` (debug).
- `Mob`: `{species, kind, position, velocity, yaw, health, hurt(dmg, dir, attacker), model}`; AI: passive wander/idle/flee when hurt; neutral (wolf, enderman, spider-by-day) idle until provoked (enderman: when looked at; teleports), then chase+attack; hostile (zombie, skeleton ranged arrows, creeper fuse→`explosion` destroying blocks within radius 3 and damaging player/mobs, spider climbs/lunges) chase when player within ~20 m with line-of-sight tolerance, melee cooldown, `burnsInSun`; simple voxel pathing: steer toward target, jump 1-block obstacles, avoid cliffs (passive), swim, take fall/fire/lava damage; knockback; death animation then drops via `game.drops.spawn`.
- Uses `game.models.createMob`, emits `mobSound`/`attack`, calls `game.stats.damage` and `game.player.knockback`.

### Audio (`src/audio/index.js`, `class AudioSystem`) — **Minor 2**
- WebAudio, all synthesized. Starts on first user gesture. `master volume`, categories (`footstep`, `attack`, `passive`, `environment`, `ui`, `block`).
- `play(name, {pos, volume, pitch})` with simple distance attenuation + stereo pan relative to `game.camera`.
- Footsteps per material from `SOUND_MATERIALS` (stone, grass, dirt, sand, gravel, wood, leaves, glass, cloth, water, snow, metal), 3–4 variations each via filtered noise bursts with random pitch.
- Attack: player swing whoosh, hit thud, hurt grunt (`playerHurt`), mob-specific attack/death.
- Passive & mob voices: oink, baa, moo, cluck, growl (wolf), zombie groan, skeleton rattle, creeper hiss + explosion, spider hiss, enderman vwoop. Triggered by `mobSound`/`mobHurt`/`mobDeath` events (mobs fire idle sounds at random intervals).
- Block: dig/break/place sounds per material. Eat/drink, pickup pop, UI click, splash, fire crackle (positional), explosion.
- Environmental ambience: wind (stronger on mountains/high Y), water lapping near water, cave drones & drips when underground (light/sky exposure low), birds by day in grass/forest biomes, crickets at night, owl optional, fire crackle near fire, rain if weather exists, thunder.

## Conventions
- ES modules, no TypeScript, 2-space indent, single quotes, semicolons. Code comments brief.
- No per-frame allocation in hot paths (reuse Vector3s).
- Never import from another role's internals; only use the contract above via `game.*` and `src/data/*`.
- Every module must run (no throw) even if another system is still a stub; guard optional cross-system calls with `?.` during development.
- Debug hook: `window.__game = game`. Query params: `?seed=123`, `?time=0.25`, `?debug`, `?fly`.

## Tests (Debugger)
`npm run dev` + headless Chrome via puppeteer-core (`/usr/local/bin/google-chrome`, flags `--no-sandbox --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`). Smoke script must: load page, no console errors, world has chunks, pointer-lock bypass via `game.state.running = true`, screenshot daytime & night, mine/place a block, craft a recipe in the 9×9 grid, hit a mob, check inventory stack limits (pearl/snowball = 16), count blocks ≥ 60 & biomes ≥ 10 via data scripts.
