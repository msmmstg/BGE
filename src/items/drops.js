// Dropped item entities: physics, magnet pickup, merging, despawn, plus block/mob drop rules.
import { BLOCKS, BLOCK } from '../data/blocks.js';
import { ITEMS, ITEM } from '../data/items.js';
import { MOBS } from '../data/mobs.js';

const GRAVITY = 20;
const RADIUS = 0.125;
const DESPAWN = 300;
const MAX_ITEMS = 300;
const MAGNET_RANGE = 1.5;
const PICKUP_RANGE = 0.55;
const MERGE_RANGE2 = 0.8 * 0.8;

const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

export class Drops {
  constructor(game) {
    const { THREE } = game;
    this.game = game;
    this.items = [];
    this.group = new THREE.Group();
    this.group.name = 'drops';
    game.scene.add(this.group);
    this.mergeTimer = 0;
    this._fallbackMats = new Map();
    this._fallbackBox = null;
    this._dir = new THREE.Vector3();
    this._warned = new Set();
  }

  init() {
    this.game.events.on('playerDeath', () => this.dropEverything());
  }

  // ---- spawning
  /** spawn(itemId, count, {x,y,z}, vel?, {delay, damage}?) → entity */
  spawn(itemId, count, pos, vel, opts = {}) {
    if (!ITEMS[itemId] || count <= 0) return null;
    const max = ITEMS[itemId].stack;
    while (count > max) { this.spawn(itemId, max, pos, vel, opts); count -= max; }
    if (this.items.length >= MAX_ITEMS) this._remove(0);
    const e = {
      id: itemId, count, damage: opts.damage || 0,
      x: pos.x, y: pos.y, z: pos.z,
      vx: vel?.x ?? (Math.random() - 0.5) * 2, vy: vel?.y ?? 2.5, vz: vel?.z ?? (Math.random() - 0.5) * 2,
      age: 0, delay: opts.delay ?? 0.5, spin: Math.random() * 6.28, onGround: false, mesh: null,
    };
    e.mesh = this._makeMesh(itemId);
    if (e.mesh) { e.mesh.position.set(e.x, e.y, e.z); this.group.add(e.mesh); }
    this.items.push(e);
    return e;
  }

  _makeMesh(itemId) {
    const m = this.game.models?.createDropMesh?.(itemId);
    return m || this._fallbackMesh(itemId);
  }

  _fallbackMesh(itemId) {
    const { THREE } = this.game;
    let mat = this._fallbackMats.get(itemId);
    if (!mat) {
      const icon = this.game.textures?.itemIcon?.(itemId);
      if (icon) {
        const tex = new THREE.CanvasTexture(icon);
        tex.magFilter = tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.1, side: THREE.DoubleSide });
      } else {
        const h = (itemId * 2654435761) >>> 0;
        mat = new THREE.MeshBasicMaterial({ color: new THREE.Color((h & 0xff) / 400 + 0.3, ((h >> 8) & 0xff) / 400 + 0.3, ((h >> 16) & 0xff) / 400 + 0.3) });
      }
      this._fallbackMats.set(itemId, mat);
    }
    if (!this._fallbackBox) {
      this._fallbackBox = new THREE.BoxGeometry(0.25, 0.25, 0.25);
      this._fallbackPlane = new THREE.PlaneGeometry(0.3, 0.3);
    }
    return new THREE.Mesh(mat.map ? this._fallbackPlane : this._fallbackBox, mat);
  }

  /** Throw the player's stack in the look direction (Q key). */
  dropStack(stack) {
    if (!stack) return;
    const { camera } = this.game;
    camera.getWorldDirection(this._dir);
    const d = this._dir;
    const pos = { x: camera.position.x + d.x * 0.4, y: camera.position.y - 0.2, z: camera.position.z + d.z * 0.4 };
    const p = this.game.player?.position;
    if (p && camera.position.lengthSq() < 1e-6) { pos.x = p.x + d.x * 0.4; pos.y = p.y + 1.3; pos.z = p.z + d.z * 0.4; }
    this.spawn(stack.id, stack.count, pos, { x: d.x * 4, y: d.y * 4 + 1.5, z: d.z * 4 }, { delay: 1.5, damage: stack.damage });
  }

  /** Drop from the selected hotbar slot: one item, or the whole stack. */
  dropSelected(all = false) {
    const inv = this.game.inventory;
    const s = inv.getSelected();
    if (!s) return false;
    this.dropStack(inv.takeFromSlot(inv.selected, all ? s.count : 1));
    return true;
  }

  dropEverything() {
    const p = this.game.player?.position;
    if (!p) return;
    for (const s of this.game.inventory.clear()) {
      this.spawn(s.id, s.count, { x: p.x, y: p.y + 0.8, z: p.z },
        { x: (Math.random() - 0.5) * 6, y: 3 + Math.random() * 2, z: (Math.random() - 0.5) * 6 }, { delay: 2, damage: s.damage });
    }
  }

  // ---- drop rules
  /** Rolls the drops for a broken block and spawns them. Returns [{id,count}]. */
  dropFromBlock(blockId, x, y, z, toolItemId = 0) {
    const stacks = this.rollBlockDrops(blockId, toolItemId);
    for (const s of stacks) this.spawn(s.id, s.count, { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
    return stacks;
  }

  rollBlockDrops(blockId, toolItemId = 0) {
    const b = BLOCKS[blockId];
    const out = [];
    if (!b || blockId === 0 || b.hardness < 0) return out;
    const tool = ITEMS[toolItemId]?.tool ?? null;
    const shears = tool?.type === 'shears';
    const self = () => {
      const id = ITEMS[blockId] ? blockId : 0;
      if (id) out.push({ id, count: 1 });
    };
    const give = (name, min = 1, max = min) => {
      const id = ITEM[name];
      if (id === undefined || !ITEMS[id]) {
        if (!this._warned.has(name)) { this._warned.add(name); console.warn('[drops] unknown drop item', name); }
        return;
      }
      const n = rand(min, max);
      if (n > 0) out.push({ id, count: n });
    };

    // harvest requirements (tool type + tier)
    if (b.tool && b.minTier > 0 && !(tool && tool.type === b.tool && tool.tier >= b.minTier)) return out;

    const name = b.name;
    if (name.endsWith('_leaves')) {
      if (shears) self();
      else {
        if (Math.random() < 0.1) give('stick', 1, 2);
        if ((name === 'oak_leaves' || name === 'dark_oak_leaves') && Math.random() < 0.05) give('apple');
      }
    } else if (name === 'tall_grass') {
      if (Math.random() < 0.125) give('wheat_seeds');
    } else if (name === 'fern') {
      if (shears) self();
      else if (Math.random() < 0.1) give('wheat_seeds');
    } else if (name === 'dead_bush') {
      if (shears) self();
      else give('stick', 0, 2);
    } else if (name === 'gravel') {
      if (Math.random() < 0.1) give('flint');
      else self();
    } else if (b.hasDrops) {
      if (typeof b.drops === 'string') give(b.drops, b.dropCount[0], b.dropCount[1]);
    } else self();
    return out;
  }

  /** Spawn the configured drops of a mob species at pos. */
  dropFromMob(species, pos) {
    for (const [name, min, max] of MOBS[species]?.drops ?? []) {
      const id = ITEM[name];
      const n = rand(min, max);
      if (id !== undefined && n > 0) this.spawn(id, n, { x: pos.x, y: pos.y + 0.4, z: pos.z });
    }
  }

  // ---- simulation
  _solid(x, y, z) {
    return this.game.world?.isSolid?.(Math.floor(x), Math.floor(y), Math.floor(z)) ?? false;
  }

  _remove(i) {
    const e = this.items[i];
    if (e.mesh) this.group.remove(e.mesh);
    const last = this.items.length - 1;
    this.items[i] = this.items[last];
    this.items.pop();
  }

  clear() { while (this.items.length) this._remove(this.items.length - 1); }

  update(dt) {
    const { world, inventory, player, stats } = this.game;
    const px = player?.position;
    const canPickup = px && !stats?.dead && this.game.state.inMenu !== 'death';
    for (let i = this.items.length - 1; i >= 0; i--) {
      const e = this.items[i];
      e.age += dt;
      if (e.delay > 0) e.delay -= dt;
      if (e.age > DESPAWN) { this._remove(i); continue; }
      if (world?.isLoaded && !world.isLoaded(e.x, e.z)) continue;

      const bid = world?.getBlock ? world.getBlock(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)) : 0;
      if (bid === BLOCK.lava || bid === BLOCK.fire) { this._remove(i); continue; }
      const inWater = bid === BLOCK.water;

      if (inWater) {
        e.vy += (1.5 - e.vy) * Math.min(1, dt * 3);
        const drag = Math.max(0, 1 - 3 * dt);
        e.vx *= drag; e.vz *= drag;
      } else e.vy = Math.max(-30, e.vy - GRAVITY * dt);

      if (this._solid(e.x, e.y, e.z)) { // embedded: pop upwards
        e.y += dt * 3;
        e.vy = 0;
      } else {
        const nx = e.x + e.vx * dt;
        if (this._solid(nx + Math.sign(e.vx) * RADIUS, e.y, e.z)) e.vx *= -0.2; else e.x = nx;
        const nz = e.z + e.vz * dt;
        if (this._solid(e.x, e.y, nz + Math.sign(e.vz) * RADIUS)) e.vz *= -0.2; else e.z = nz;
        const ny = e.y + e.vy * dt;
        e.onGround = false;
        if (e.vy < 0 && this._solid(e.x, ny - RADIUS, e.z)) {
          e.y = Math.floor(ny - RADIUS) + 1 + RADIUS;
          e.vy = e.vy < -4 ? -e.vy * 0.25 : 0;
          e.onGround = true;
        } else if (e.vy > 0 && this._solid(e.x, ny + RADIUS, e.z)) e.vy = 0;
        else e.y = ny;
      }
      if (e.onGround) {
        const f = Math.max(0, 1 - 10 * dt);
        e.vx *= f; e.vz *= f;
      }

      if (canPickup && e.delay <= 0) {
        const dx = px.x - e.x, dy = px.y + 0.9 - e.y, dz = px.z - e.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < MAGNET_RANGE * MAGNET_RANGE && inventory.canAdd(e.id, 1)) {
          if (d2 < PICKUP_RANGE * PICKUP_RANGE) {
            const left = inventory.add(e.id, e.count, e.damage);
            const got = e.count - left;
            if (got > 0) this.game.events.emit('itemPickup', { itemId: e.id, count: got });
            if (left <= 0) { this._remove(i); continue; }
            e.count = left;
          } else {
            const inv = 9 / Math.sqrt(d2);
            e.vx = dx * inv; e.vy = dy * inv; e.vz = dz * inv;
            e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
          }
        }
      }

      if (e.mesh) {
        e.spin += dt * 1.6;
        e.mesh.position.set(e.x, e.y + 0.12 + Math.sin(e.age * 2.5) * 0.04, e.z);
        e.mesh.rotation.y = e.spin;
      }
    }

    this.mergeTimer += dt;
    if (this.mergeTimer > 0.4) {
      this.mergeTimer = 0;
      this._merge();
    }
  }

  _merge() {
    const list = this.items;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.damage || a.count >= ITEMS[a.id].stack) continue;
      for (let j = list.length - 1; j > i; j--) {
        const b = list[j];
        if (b.id !== a.id || b.damage || a.count + b.count > ITEMS[a.id].stack) continue;
        const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
        if (dx * dx + dy * dy + dz * dz > MERGE_RANGE2) continue;
        a.count += b.count;
        a.age = Math.min(a.age, b.age);
        this._remove(j);
      }
    }
  }
}
